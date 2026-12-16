/* Plant de statische controles die na de build en op de broncode kijken of een
   app iets van buiten zou kunnen halen of versturen. De browsercontrole in
   `check-offline.mjs` is de echte proef; deze scanner vangt het snelst wat er
   in de HTML of in onze eigen code staat, nog voordat er een browser opengaat. */

/* De inhoudsregels die een app of de winkel moet hebben. Een losser beleid is
   geen detail: `connect-src` is wat de browser tegenhoudt, dus deze lijst
   controleert de gebouwde pagina rechtstreeks en niet alleen tegen de constante
   in `policy.mjs`, zodat een aanpassing daar niet stil passeert. */
const requiredDirectives = [
  ['default-src', ["'none'"]],
  ['script-src', ["'unsafe-inline'", "'wasm-unsafe-eval'"]],
  ['style-src', ["'unsafe-inline'"]],
  ['img-src', ['data:', 'blob:']],
  ['font-src', ['data:']],
  ['connect-src', ["'none'"]],
  ['worker-src', ["'none'"]],
  ['base-uri', ["'none'"]],
  ['form-action', ["'none'"]],
]

export function policyProblems(policy, { store = false } = {}) {
  const directives = new Map()
  for (const part of policy.split(';')) {
    const trimmed = part.trim()
    if (trimmed === '') continue
    const [name, ...values] = trimmed.split(/\s+/)
    directives.set(name.toLowerCase(), values.join(' '))
  }

  const failures = []
  for (const [name, values] of requiredDirectives) {
    const expected = name === 'connect-src' && store ? "'self'" : values.join(' ')
    if (!directives.has(name)) failures.push(`content policy is missing ${name}`)
    else if (directives.get(name) !== expected) {
      failures.push(`content policy has ${name} ${directives.get(name)} instead of ${expected}`)
    }
  }
  for (const name of directives.keys()) {
    if (!requiredDirectives.some(([required]) => required === name)) {
      failures.push(`content policy has unexpected directive ${name}`)
    }
  }
  return failures
}

const allowedUrl = (value) => {
  const trimmed = value.trim()
  return trimmed === '' || trimmed.startsWith('#') || /^(?:data|blob|about):/i.test(trimmed)
}

function attributes(text) {
  const found = {}
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  for (const match of text.matchAll(pattern)) {
    const name = match[1].toLowerCase()
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    if (!(name in found)) found[name] = value
  }
  return found
}

function urlAttributesFor(tag) {
  switch (tag) {
    case 'script':
      return ['src', 'href']
    case 'link':
      return ['href']
    case 'img':
    case 'source':
      return ['src', 'srcset']
    case 'video':
      return ['src', 'poster']
    case 'audio':
    case 'track':
    case 'iframe':
    case 'frame':
    case 'embed':
    case 'input':
      return ['src']
    case 'object':
      return ['data']
    case 'image':
    case 'use':
      return ['href', 'xlink:href']
    default:
      return []
  }
}

function checkCss(css, failures) {
  if (/@import\b/i.test(css)) failures.push('a stylesheet imports another stylesheet')
  for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!allowedUrl(value)) failures.push(`a stylesheet loads a resource from ${value}`)
  }
}

/* Haalt script- en stijlblokken uit de HTML voordat de tags worden gelezen.
   Een script kan zelf tekst met tags bevatten (de winkel bouwt bijvoorbeeld
   een meta-tag in een string), en die mag niet als tag van de pagina tellen.
   De bron van een script- of stijltag wordt apart bewaard en gecontroleerd. */
export function scanBuiltHtml(html, expectedPolicy) {
  const failures = []

  const scripts = []
  let markup = html.replace(/<!--[\s\S]*?-->/g, '')
  markup = markup.replace(/<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>/gi, (_, attrs) => {
    scripts.push(attrs)
    return ''
  })

  const styles = []
  markup = markup.replace(/<style\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/style\s*>/gi, (_, attrs, css) => {
    styles.push(css)
    return `<style${attrs}></style>`
  })

  const tags = []
  for (const match of markup.matchAll(/<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) {
    tags.push({ tag: match[1].toLowerCase(), attrs: attributes(match[2]) })
  }
  for (const attrs of scripts) {
    tags.push({ tag: 'script', attrs: attributes(attrs) })
  }

  const policies = tags
    .filter(({ tag, attrs }) => tag === 'meta' && (attrs['http-equiv'] ?? '').toLowerCase() === 'content-security-policy')
    .map(({ attrs }) => attrs.content ?? '')
  if (policies.length !== 1) {
    failures.push(`has no single content policy tag (found ${policies.length})`)
  } else if (policies[0] !== expectedPolicy) {
    failures.push('does not carry the expected content policy')
  }

  for (const { tag, attrs } of tags) {
    for (const name of urlAttributesFor(tag)) {
      const value = attrs[name]
      if (value === undefined) continue
      const values = name === 'srcset' ? value.split(',').map((part) => part.trim().split(/\s+/)[0] ?? '') : [value]
      for (const entry of values) {
        if (allowedUrl(entry)) continue
        if (tag === 'script' && name === 'src') {
          failures.push(`loads an external script: ${entry}`)
        } else {
          failures.push(`loads an external resource: ${tag} ${name}=${entry}`)
        }
      }
    }

    if ((tag === 'form' && attrs.action !== undefined && attrs.action.trim() !== '') || attrs.formaction !== undefined) {
      failures.push(`submits a form to ${attrs.action ?? attrs.formaction}`)
    }
    if (tag === 'base' && attrs.href !== undefined) {
      failures.push(`sets a base href: ${attrs.href}`)
    }
    if (tag === 'meta' && (attrs['http-equiv'] ?? '').toLowerCase() === 'refresh') {
      failures.push('refreshes or redirects the page with a meta tag')
    }
    if (attrs.ping !== undefined && attrs.ping.trim() !== '') {
      failures.push(`pings a server on click: ${attrs.ping}`)
    }
    if (attrs.style !== undefined) checkCss(attrs.style, failures)
  }

  for (const css of styles) checkCss(css, failures)

  return [...new Set(failures)]
}

const sourceRules = [
  [/\bfetch\s*\(/, 'fetch('],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\b/, 'sendBeacon'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\bserviceWorker\b/, 'serviceWorker'],
  [/\bRTCPeerConnection\b/, 'RTCPeerConnection'],
  [/\bWebTransport\b/, 'WebTransport'],
  [/\bSharedWorker\b/, 'SharedWorker'],
  [/\bnew\s+Worker\s*\(/, 'new Worker('],
]

/* Zoekt in onze eigen broncode naar de web-API's die contact met buiten
   mogelijk maken. In de gebouwde HTML staan deze namen ook in bibliotheken die
   ze nooit aanroepen (pdf.js heeft een fetch-functie, onnxruntime een
   importScripts voor threads), dus daar gokken we niet op tekst; daar doet de
   browsercontrole het werk. */
export function scanSource(source) {
  return sourceRules.filter(([pattern]) => pattern.test(source)).map(([, label]) => label)
}
