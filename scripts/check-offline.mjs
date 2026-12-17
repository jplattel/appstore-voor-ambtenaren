/* De proef na de build: opent elke gebouwde pagina in een echte browser en
   kijkt of er ook maar iets het netwerk op gaat. Vier lagen kijken mee:

   1. DevTools (CDP) meldt elke aanvraag, WebSocket, navigatie en window.open.
   2. Een lokaal nepproxy-serverslot (`sinkhole`) op 127.0.0.1 vangt elke
      verbinding die de browser toch probeert te maken; de browser krijgt ook
      `--host-resolver-rules=MAP * ~NOTFOUND`, dus geen enkele naam wordt echt
      opgezocht.
   3. Een klein script in de pagina houdt de web-API's (fetch, XHR, WebSocket,
      Worker, RTCPeerConnection, ...) en CSP-schendingen bij, en controleert na
      het laden de DOM op externe bronnen.
   4. Als laatste probeert de pagina zelf een aanvraag naar een onbestaand adres
      te doen. De CSP moet die tegenhouden; anders werkt de afscherming niet en
      faalt de proef.

   Een testpagina die expres belt en foto's van buiten laadt, draait eerst mee:
   als de proef die niet ziet, is de hele controle waardeloos. */

import { spawn } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const loadTimeoutMs = 90_000
const idleMs = 600

/* Een klein TCP-vat dat doet alsof het de proxy is. Elke verbinding die de
   browser hierheen maakt, is een poging om het netwerk op te gaan. */
async function startSinkhole() {
  const hits = []
  const server = net.createServer((socket) => {
    socket.on('error', () => {})
    socket.setTimeout(2000, () => socket.destroy())
    const at = hits.push('(connection without a request)') - 1
    socket.once('data', (chunk) => {
      const line = chunk.toString('latin1').split('\r\n')[0] ?? ''
      hits[at] = line.replace(/[^\x20-\x7e]/g, '?').slice(0, 200)
      socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return {
    hits,
    port: server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function chromeArgs(profile, proxyPort) {
  return [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-domain-reliability',
    '--disable-extensions',
    '--disable-sync',
    '--disable-client-side-phishing-detection',
    '--safebrowsing-disable-auto-update',
    '--metrics-recording-only',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--password-store=basic',
    '--use-mock-keychain',
    '--disable-breakpad',
    '--disable-crash-reporter',
    '--disable-features=Translate,OptimizationHints,MediaRouter,InterestFeedContentSuggestions,AutofillServerCommunication,CertificateTransparencyComponentUpdater,NetworkPrediction,NetworkTimeServiceQuerying',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    `--proxy-server=http://127.0.0.1:${proxyPort}`,
    '--proxy-bypass-list=<-loopback>',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ]
}

async function launchChrome(temp, proxyPort) {
  const candidates = process.env.CHROME_BIN
    ? [process.env.CHROME_BIN]
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  let lastError
  let profileIndex = 0
  for (const binary of candidates) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const profile = path.join(temp, `profile-${profileIndex}`)
      profileIndex += 1
      let child
      try {
        child = spawn(binary, chromeArgs(profile, proxyPort), { stdio: ['ignore', 'ignore', 'pipe'] })
      } catch (error) {
        lastError = error
        continue
      }
      let diagnostics = ''
      let spawnError = null
      let detectedPort = null
      child.on('error', (error) => {
        spawnError = error
      })
      child.stderr.on('data', (data) => {
        diagnostics = (diagnostics + String(data)).slice(-4000)
        const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(diagnostics)
        if (match) detectedPort = match[1]
      })

      let port = null
      const timeoutMs = 45_000
      const started = Date.now()
      const deadline = started + timeoutMs
      while (Date.now() < deadline && !spawnError && child.exitCode === null) {
        try {
          const text = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')
          const line = text.split('\n')[0].trim()
          if (line) {
            port = line
            break
          }
        } catch {
          /* de browser schrijft het bestand pas als hij luistert */
        }
        if (detectedPort) {
          port = detectedPort
          break
        }
        await sleep(100)
      }

      if (port) return { child, port, diagnostics: () => diagnostics }
      const reason = spawnError
        ? spawnError.message
        : child.exitCode !== null
          ? `proces stopte met code ${child.exitCode}`
          : `geen DevTools-poort binnen ${Math.round(timeoutMs / 1000)} seconden (${Date.now() - started} ms)`
      lastError = new Error(
        `${binary} wilde niet starten: ${reason}` +
          (diagnostics.trim() ? ` — ${diagnostics.trim().slice(-800)}` : '') +
          ' Zet CHROME_BIN naar een Chrome of Chromium als het pad anders is.',
      )
      try {
        child.kill('SIGKILL')
      } catch {
        /* al weg */
      }
      await sleep(200)
    }
  }
  throw lastError ?? new Error('Geen Chrome gevonden')
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const listeners = new Map()
    const pending = new Map()
    let nextId = 0

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== undefined) {
        const entry = pending.get(message.id)
        if (!entry) return
        pending.delete(message.id)
        if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`))
        else entry.resolve(message.result)
        return
      }
      for (const handler of listeners.get(message.method) ?? []) handler(message.params)
    })

    const timer = setTimeout(() => reject(new Error('DevTools-verbinding duurde te lang')), 10_000)
    socket.addEventListener('open', () => {
      clearTimeout(timer)
      resolve({
        send(method, params = {}) {
          return new Promise((resolveSend, rejectSend) => {
            const id = ++nextId
            pending.set(id, { resolve: resolveSend, reject: rejectSend, method })
            socket.send(JSON.stringify({ id, method, params }))
          })
        },
        on(method, handler) {
          const set = listeners.get(method) ?? new Set()
          set.add(handler)
          listeners.set(method, set)
        },
        close() {
          socket.close()
        },
      })
    })
    socket.addEventListener('error', (event) => {
      clearTimeout(timer)
      reject(new Error(`DevTools-verbinding mislukt: ${event.type}`))
    })
  })
}

/* In de pagina zelf: houdt bij welke netwerk-API's worden aangeroepen en welke
   CSP-schendingen optreden. De wrapper roept het origineel altijd aan, zodat de
   app zich normaal gedraagt en de browser het echte netwerkverkeer (of de blokkade)
   nog steeds laat zien. */
function installProbe() {
  const probe = { api: [], csp: [] }
  try {
    Object.defineProperty(window, '__offlineProbe', { value: probe, enumerable: false })
  } catch {
    window.__offlineProbe = probe
  }
  const record = (kind, detail) => {
    try {
      probe.api.push({ kind, detail: String(detail ?? '').slice(0, 400) })
    } catch {
      /* opslag mag nooit de pagina breken */
    }
  }
  const wrap = (owner, key, kind, describe) => {
    try {
      if (!owner) return
      const original = owner[key]
      if (typeof original !== 'function') return
      const replacement = function (...args) {
        try {
          record(kind, describe ? describe(args) : '')
        } catch {
          /* niets */
        }
        return original.apply(this, args)
      }
      replacement.toString = () => original.toString()
      owner[key] = replacement
    } catch {
      /* sommige eigenschappen zijn niet overschrijfbaar */
    }
  }
  wrap(window, 'fetch', 'fetch', (args) => String(args[0]))
  wrap(window.XMLHttpRequest && XMLHttpRequest.prototype, 'open', 'XMLHttpRequest', (args) => String(args[1]))
  wrap(window, 'WebSocket', 'WebSocket', (args) => String(args[0]))
  wrap(window, 'EventSource', 'EventSource', (args) => String(args[0]))
  wrap(navigator, 'sendBeacon', 'sendBeacon', (args) => String(args[0]))
  wrap(window, 'Worker', 'Worker', (args) => String(args[0]))
  wrap(window, 'SharedWorker', 'SharedWorker', (args) => String(args[0]))
  wrap(window, 'RTCPeerConnection', 'RTCPeerConnection')
  wrap(window, 'WebTransport', 'WebTransport', (args) => String(args[0]))
  wrap(navigator.serviceWorker, 'register', 'serviceWorker.register', (args) => String(args[0]))
  wrap(window, 'open', 'window.open', (args) => String(args[0]))
  document.addEventListener('securitypolicyviolation', (event) => {
    try {
      probe.csp.push({
        directive: event.effectiveDirective || event.violatedDirective || '',
        blocked: event.blockedURI || '',
      })
    } catch {
      /* niets */
    }
  })
}

function readPageState() {
  const probe = window.__offlineProbe || { api: [], csp: [] }
  const domUrls = []
  const selector = [
    'script[src]',
    'link[href]',
    'img[src]',
    'img[srcset]',
    'iframe[src]',
    'frame[src]',
    'object[data]',
    'embed[src]',
    'video[src]',
    'video[poster]',
    'audio[src]',
    'source[src]',
    'source[srcset]',
    'track[src]',
    'input[src]',
    'image[href]',
    'use[href]',
  ].join(',')
  for (const element of document.querySelectorAll(selector)) {
    const srcset = element.getAttribute('srcset')
    const values = srcset
      ? srcset.split(',').map((part) => part.trim().split(/\s+/)[0] || '')
      : [
          element.getAttribute('href') ??
            element.getAttribute('src') ??
            element.getAttribute('data') ??
            element.getAttribute('poster') ??
            '',
        ]
    for (const value of values) {
      if (value) domUrls.push({ tag: element.tagName.toLowerCase(), url: value })
    }
  }
  return (async () => {
    let serviceWorkers = []
    try {
      serviceWorkers = navigator.serviceWorker
        ? (await navigator.serviceWorker.getRegistrations()).map((registration) => registration.scope || 'registered')
        : []
    } catch {
      /* geen service worker API op file:// */
    }
    return {
      api: probe.api,
      csp: probe.csp,
      resources: performance.getEntriesByType('resource').map((entry) => entry.name),
      domUrls,
      serviceWorkers,
      title: document.title,
      textLength: (document.body?.innerText ?? '').trim().length,
      elements: document.querySelectorAll('*').length,
      href: location.href,
    }
  })()
}

function attemptCanary() {
  return (async () => {
    const before = (window.__offlineProbe?.csp ?? []).length
    try {
      await fetch('https://offline-canary.invalid/fetch')
    } catch {
      /* verwacht: de CSP houdt hem tegen */
    }
    try {
      const socket = new WebSocket('wss://offline-canary.invalid/socket')
      socket.onerror = () => {}
      socket.close()
    } catch {
      /* verwacht */
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
    return { csp: (window.__offlineProbe?.csp ?? []).slice(before) }
  })()
}

const isLocalUrl = (url) => url === '' || url.startsWith('#') || /^(?:data|blob|about):/i.test(url)

const canaryHost = 'offline-canary.invalid'

function hostOfUrl(value) {
  const raw = String(value ?? '').trim()
  if (raw === '') return ''
  try {
    return new URL(raw).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/* Het nepproxy-serverslot ziet de eerste regel van elk verzoek: bij https is
   dat `CONNECT host:443 HTTP/1.1`, bij http `GET http://host/... HTTP/1.1`. */
function hostOfProxyLine(line) {
  const connect = /^CONNECT\s+(\S+)/i.exec(line)
  if (connect) {
    const target = connect[1]
    if (target.startsWith('[')) return target.slice(1, target.indexOf(']')).toLowerCase()
    return target.split(':')[0].toLowerCase()
  }
  const request = /^[A-Z]+\s+(\S+)/i.exec(line)
  if (request) return hostOfUrl(request[1])
  return ''
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
  }
  return result.result?.value
}

async function inspectPage(cdp, url, label, sinkhole) {
  const state = {
    url,
    requests: [],
    websockets: [],
    navigations: [],
    windowOpens: [],
    loadResolve: null,
  }
  let resolveLoad
  state.loadPromise = new Promise((resolve) => {
    resolveLoad = resolve
  })
  state.loadResolve = resolveLoad
  current = state

  const sinkholeBefore = sinkhole.hits.length

  const navigation = await cdp.send('Page.navigate', { url })
  if (navigation.errorText) throw new Error(`kon ${label} niet openen: ${navigation.errorText}`)
  await Promise.race([
    state.loadPromise,
    sleep(loadTimeoutMs).then(() => {
      throw new Error(`tijd verstreken bij het laden van ${label}`)
    }),
  ])
  await sleep(idleMs)

  let snapshot
  let canary
  try {
    snapshot = await evaluate(cdp, `(${readPageState.toString()})()`)
    canary = await evaluate(cdp, `(${attemptCanary.toString()})()`)
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : error}`)
  }
  await sleep(200)

  const failures = []
  for (const request of state.requests) {
    if (request.url === url || isLocalUrl(request.url)) continue
    failures.push(`requested ${request.url}`)
  }
  for (const websocket of state.websockets) failures.push(`opened a WebSocket to ${websocket}`)
  for (const navigationUrl of state.navigations) {
    if (navigationUrl === url || isLocalUrl(navigationUrl) || navigationUrl === 'about:blank') continue
    failures.push(`navigated to ${navigationUrl}`)
  }
  for (const popup of state.windowOpens) failures.push(`opened a window to ${popup}`)

  for (const call of snapshot.api ?? []) failures.push(`called ${call.kind}(${call.detail})`)
  for (const violation of snapshot.csp ?? []) {
    failures.push(`content policy blocked ${violation.directive} ${violation.blocked}`)
  }
  for (const resource of snapshot.resources ?? []) {
    if (!isLocalUrl(resource) && resource !== url) failures.push(`loaded resource ${resource}`)
  }
  for (const entry of snapshot.domUrls ?? []) {
    if (!isLocalUrl(entry.url)) failures.push(`DOM has external ${entry.tag} ${entry.url}`)
  }
  if ((snapshot.serviceWorkers ?? []).length > 0) failures.push('registered a service worker')
  if (!snapshot.elements || !snapshot.textLength) failures.push('rendered no content')

  /* Een volle Chrome belt tijdens het draaien uit zichzelf naar diensten als
     Network Time, de zoekmachine-preconnect en de componentenupdater. Die
     verzoeken horen bij de browser, niet bij de pagina: DevTools ziet ze niet
     in het netwerk van de pagina en de probe in de pagina ook niet. Een
     serverslot-treffer telt daarom alleen als de pagina zelf iets met die host
     deed (of als het onze canary is, die door de CSP tegengehouden hoort te
     worden). De rest wordt als browserruis gemeld en niet als fout. */
  const pageHosts = new Set([canaryHost])
  const addHost = (value) => {
    const host = hostOfUrl(value)
    if (host) pageHosts.add(host)
  }
  for (const request of state.requests) addHost(request.url)
  for (const websocket of state.websockets) addHost(websocket)
  for (const navigationUrl of state.navigations) addHost(navigationUrl)
  for (const popup of state.windowOpens) addHost(popup)
  for (const call of snapshot.api ?? []) addHost(call.detail)
  for (const resource of snapshot.resources ?? []) addHost(resource)
  for (const entry of snapshot.domUrls ?? []) addHost(entry.url)

  const background = []
  for (const hit of sinkhole.hits.slice(sinkholeBefore)) {
    const host = hostOfProxyLine(hit)
    if (host && pageHosts.has(host)) {
      failures.push(`sent traffic to the network: ${hit}`)
    } else {
      background.push(hit)
    }
  }

  const blockedCanary = (canary.csp ?? []).some((violation) =>
    String(violation.blocked).includes(canaryHost),
  )
  if (!blockedCanary) failures.push('the content policy did not block the canary request')

  return { failures, snapshot, canary, state, background }
}

async function selfTest(cdp, temp, sinkhole) {
  const file = path.join(temp, 'canary.html')
  await writeFile(
    file,
    `<!doctype html><html><head><title>canary</title></head><body><h1>canary</h1>
<img src="https://offline-canary.invalid/pixel.png">
<script>
fetch('https://offline-canary.invalid/fetch').catch(() => {});
new WebSocket('wss://offline-canary.invalid/socket').onerror = () => {};
</script></body></html>`,
  )
  const url = pathToFileURL(file).href
  const hitsBefore = sinkhole.hits.length
  const result = await inspectPage(cdp, url, 'self-test', sinkhole)
  const sawFetch = (result.snapshot.api ?? []).some((call) => call.kind === 'fetch')
  const sawRequest = result.failures.some((failure) => failure.includes(canaryHost))
  const sawSinkhole = sinkhole.hits.slice(hitsBefore).some((hit) => hit.includes(canaryHost))
  if (!sawFetch || !sawRequest || !sawSinkhole) {
    throw new Error(
      `De netwerkcontrole ziet een testpagina die expres belt niet: fetch=${sawFetch} request=${sawRequest} sinkhole=${sawSinkhole}`,
    )
  }
}

let current = null

async function main() {
  let entries
  try {
    entries = await readdir(path.join(root, 'dist/apps'))
  } catch {
    throw new Error('dist/apps ontbreekt. Draai eerst npm run build.')
  }
  const pages = [
    ...entries
      .filter((name) => name.endsWith('.html'))
      .sort()
      .map((name) => ({ label: `apps/${name}`, file: path.join(root, 'dist/apps', name) })),
    { label: 'index.html', file: path.join(root, 'dist/index.html') },
    { label: 'style.html', file: path.join(root, 'dist/style.html') },
  ]

  const temp = await mkdtemp(path.join(os.tmpdir(), 'offline-check-'))
  const sinkhole = await startSinkhole()
  let chrome = null
  let cdp = null
  const failures = []
  const background = []
  try {
    chrome = await launchChrome(temp, sinkhole.port)
    const targets = await (await fetch(`http://127.0.0.1:${chrome.port}/json/list`)).json()
    const target = targets.find((entry) => entry.type === 'page')
    if (!target) throw new Error('Geen browsertabblad gevonden')
    cdp = await connect(target.webSocketDebuggerUrl)

    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${installProbe.toString()})()`,
    })

    cdp.on('Page.loadEventFired', () => {
      if (current?.loadResolve) {
        const resolve = current.loadResolve
        current.loadResolve = null
        resolve()
      }
    })
    cdp.on('Network.requestWillBeSent', (params) => {
      if (current) current.requests.push({ url: params.request?.url ?? '', initiator: params.initiator?.type ?? '' })
    })
    cdp.on('Network.webSocketCreated', (params) => {
      if (current) current.websockets.push(params.url ?? '')
    })
    cdp.on('Page.frameScheduledNavigation', (params) => {
      if (current && params.url) current.navigations.push(params.url)
    })
    cdp.on('Page.frameRequestedNavigation', (params) => {
      if (current && params.url) current.navigations.push(params.url)
    })
    cdp.on('Page.windowOpen', (params) => {
      if (current) current.windowOpens.push(params.url ?? '')
    })

    await selfTest(cdp, temp, sinkhole)
    await cdp.send('Page.navigate', { url: 'about:blank' })
    await sleep(100)
    current = null

    for (const page of pages) {
      const url = pathToFileURL(page.file).href
      const { failures: pageFailures, background: pageBackground } = await inspectPage(cdp, url, page.label, sinkhole)
      for (const failure of pageFailures) failures.push(`${page.label}: ${failure}`)
      for (const hit of pageBackground) background.push(`${page.label}: ${hit}`)
      console.log(`${pageFailures.length === 0 ? 'ok  ' : 'FAIL'} ${page.label}`)

      current = null
      await cdp.send('Page.navigate', { url: 'about:blank' })
      await sleep(80)
    }
  } finally {
    cdp?.close()
    if (chrome?.child && chrome.child.exitCode === null) {
      const exited = new Promise((resolve) => chrome.child.once('exit', resolve))
      chrome.child.kill('SIGTERM')
      await Promise.race([exited, sleep(2000)])
      if (chrome.child.exitCode === null) chrome.child.kill('SIGKILL')
    }
    await sinkhole.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }

  if (failures.length > 0) {
    throw new Error(failures.join('\n'))
  }
  if (background.length > 0) {
    console.log('Browser background traffic ignored (not from the pages):')
    for (const hit of [...new Set(background)]) console.log(`  ${hit}`)
  }
  console.log(`offline browser check: ${pages.length} pages, no inbound or outbound traffic`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
