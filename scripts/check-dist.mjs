import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { discoverApps, readSite } from './discover.mjs'
import { policyProblems, scanBuiltHtml, scanSource } from './offline-scan.mjs'
import { CONTENT_POLICY, STORE_CONTENT_POLICY } from './policy.mjs'

const sizeWarning = 5_000_000

/* Twee apps zetten `fetch` tijdelijk om naar een antwoord uit hun eigen
   geheugen, zodat een ingebakken wasm- of modelbestand niet van een server
   hoeft te komen. Dat is geen netwerkverkeer; de shim geeft alleen `embedded:`
   terug en geeft de echte fetch door voor al het andere. De browsercontrole
   na de build ziet of er in de praktijk niets naar buiten gaat. */
const localFetchShims = new Set(['apps/verberg-gegevens/model.ts', 'apps/remove-background/remove.ts'])

export async function checkDist(root) {
  const site = readSite(root)
  const apps = discoverApps(root)
  const htmlFiles = await walkHtml(path.join(root, 'dist'))
  const failures = []

  if (htmlFiles.length === 0) failures.push('dist/ has no HTML files')

  for (const file of htmlFiles) {
    const html = await readFile(file, 'utf8')
    const relative = path.relative(root, file)
    const policy = policyFor(root, file)
    const store = file === path.join(root, 'dist/index.html')
    for (const problem of policyProblems(policy, { store })) failures.push(`${relative} ${problem}`)
    for (const problem of scanBuiltHtml(html, policy)) failures.push(`${relative} ${problem}`)
    if (html.includes('instantiateStreaming')) failures.push(`${relative} calls instantiateStreaming`)
    if (/(?:src|href)=["'][^"']*\.wasm/i.test(html)) failures.push(`${relative} references a .wasm URL`)
    const bytes = (await stat(file)).size
    if (bytes > sizeWarning) {
      console.warn(`${relative} is ${bytes} bytes. Embedded WASM is getting large for a download.`)
    }
  }

  const index = await readFile(path.join(root, 'dist/index.html'), 'utf8').catch(() => '')
  if (index === '') failures.push('dist/index.html is missing')

  for (const app of apps) {
    const file = path.join(root, 'dist/apps', `${app.slug}.html`)
    const sidecar = path.join(root, 'dist/apps', `${app.slug}.html.sha256`)
    let html = ''
    let digestFile = ''
    try {
      html = await readFile(file)
      digestFile = await readFile(sidecar, 'utf8')
    } catch {
      failures.push(`dist/apps/${app.slug}.html or its .sha256 sidecar is missing`)
      continue
    }
    const digest = createHash('sha256').update(html).digest('hex')
    const expectedLine = `${digest}  ${app.slug}.html\n`
    if (digestFile !== expectedLine) failures.push(`dist/apps/${app.slug}.html.sha256 does not match the file`)
    if (!index.includes(digest)) failures.push(`dist/index.html does not show the SHA-256 for ${app.slug}`)
    if (!index.includes(app.title)) failures.push(`dist/index.html does not list ${app.title}`)
    if (html.includes(digest)) failures.push(`dist/apps/${app.slug}.html contains its own SHA-256`)
    const embeddedUrl = [site.url, site.url.replaceAll('/', '\\/')]
    if (!embeddedUrl.some((value) => html.includes(value))) {
      failures.push(`dist/apps/${app.slug}.html does not link to the store`)
    }
  }

  await checkStoreZip(root, apps, failures)
  await checkHandoffs(root, apps, failures)
  await checkSources(root, failures)

  if (failures.length > 0) {
    throw new Error(failures.join('\n'))
  }
}

/* De verbindingen op het tabblad Verbindingen en op de doorgeefkaart onderaan
   elke app komen uit `src/handoffRoutes.ts`. Die lijst moet kloppen met wat de
   apps doen, anders noemt de winkel of de kaart een knop die er niet is. Wat
   hier wordt gecontroleerd:

   - elke regel noemt twee apps die bestaan;
   - de ontvangende app gebruikt `acceptHandoff`, anders komt het bestand
     nergens aan;
   - de gevende app meldt zich met `useHandoff`, anders verschijnt de kaart
     niet en ontbreekt de knop;
   - een app die zich met `useHandoff` aanmeldt, staat ook echt als gever in de
     lijst;
   - een losse `openInApp('…')` met een vaste slug staat in de lijst, voor het
     geval een app die weg alsnog zelf neemt;
   - een app die een bestand ontvangt, staat ook echt als ontvanger in de
     lijst. */
async function checkHandoffs(root, apps, failures) {
  let declaredText = ''
  try {
    declaredText = await readFile(path.join(root, 'src/handoffRoutes.ts'), 'utf8')
  } catch {
    failures.push('src/handoffRoutes.ts is missing')
    return
  }

  const declared = [...declaredText.matchAll(/from:\s*'([a-z0-9-]+)',\s*to:\s*'([a-z0-9-]+)'/g)].map((match) => ({
    from: match[1],
    to: match[2],
  }))
  const known = new Set(apps.map((app) => app.slug))
  const receivers = new Set()
  const givers = new Set()
  const literalCalls = []

  for (const app of apps) {
    const directory = path.join(root, 'apps', app.slug)
    const entries = await readdir(directory, { withFileTypes: true })
    let text = ''
    for (const entry of entries) {
      if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue
      text += await readFile(path.join(directory, entry.name), 'utf8')
    }
    if (text.includes('acceptHandoff(')) receivers.add(app.slug)
    if (text.includes('useHandoff(')) givers.add(app.slug)
    for (const match of text.matchAll(/openInApp\(\s*'([a-z0-9-]+)'/g)) {
      literalCalls.push({ from: app.slug, to: match[1] })
    }
  }

  for (const call of literalCalls) {
    if (!declared.some((route) => route.from === call.from && route.to === call.to)) {
      failures.push(`apps/${call.from} gives a file to ${call.to}, but src/handoffRoutes.ts does not list it`)
    }
  }

  for (const route of declared) {
    const pair = `${route.from} -> ${route.to}`
    if (!known.has(route.from) || !known.has(route.to)) {
      failures.push(`src/handoffRoutes.ts lists ${pair}, but one of those apps does not exist`)
      continue
    }
    if (!receivers.has(route.to)) {
      failures.push(`src/handoffRoutes.ts sends a file to ${route.to}, but that app has no acceptHandoff`)
    }
    if (!givers.has(route.from)) {
      failures.push(`src/handoffRoutes.ts lists ${pair}, but apps/${route.from} does not use useHandoff`)
    }
  }

  for (const slug of givers) {
    if (!declared.some((route) => route.from === slug)) {
      failures.push(`apps/${slug} uses useHandoff, but src/handoffRoutes.ts does not give anything from it`)
    }
  }

  for (const slug of receivers) {
    if (!declared.some((route) => route.to === slug)) {
      failures.push(`apps/${slug} accepts a handoff, but src/handoffRoutes.ts does not send anything to it`)
    }
  }
}

function policyFor(root, file) {
  if (file === path.join(root, 'dist/index.html')) return STORE_CONTENT_POLICY
  return CONTENT_POLICY
}

const sourceExtensions = /\.(?:tsx?|jsx?|mjs|css|html)$/

/* Onze eigen broncode mag de web-API's niet noemen die contact met buiten
   kunnen maken. De winkel zelf mag wel `fetch` gebruiken om zijn eigen
   bestanden te pakken; die staat in `store/`. */
async function checkSources(root, failures) {
  for (const directory of ['apps', 'src', 'store']) {
    for (const relative of await walkSource(directory, root)) {
      const text = await readFile(path.join(root, relative), 'utf8')
      for (const label of scanSource(text)) {
        if (label === 'fetch(' && (relative.startsWith('store/') || localFetchShims.has(relative))) continue
        failures.push(`${relative} uses ${label}`)
      }
    }
  }
}

async function walkSource(directory, root, found = []) {
  let entries
  try {
    entries = await readdir(path.join(root, directory), { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    const relative = path.join(directory, entry.name)
    if (entry.isDirectory()) await walkSource(relative, root, found)
    else if (sourceExtensions.test(entry.name)) found.push(relative)
  }
  return found
}

async function readBytes(file) {
  try {
    return await readFile(file)
  } catch {
    return null
  }
}

async function checkStoreZip(root, apps, failures) {
  const dist = path.join(root, 'dist')
  const bytes = await readBytes(path.join(dist, 'store.zip'))
  if (!bytes) {
    failures.push('dist/store.zip is missing')
    return
  }
  const index = await readBytes(path.join(dist, 'index.html'))
  if (!index) {
    failures.push('dist/index.html is missing')
    return
  }
  const indexText = index.toString('utf8')
  if (!indexText.includes('./store.zip')) failures.push('dist/index.html does not link to store.zip')
  if (!indexText.includes('store-pick')) {
    failures.push('dist/index.html cannot limit a downloaded zip to chosen apps')
  }

  const zip = await JSZip.loadAsync(bytes)
  const expected = new Map([['index.html', index]])
  for (const app of apps) {
    for (const name of [`${app.slug}.html`, `${app.slug}.html.sha256`]) {
      const fileBytes = await readBytes(path.join(dist, 'apps', name))
      if (!fileBytes) {
        failures.push(`dist/apps/${name} is missing`)
        continue
      }
      expected.set(`apps/${name}`, fileBytes)
    }
  }

  const present = new Set(Object.keys(zip.files).filter((name) => !zip.files[name].dir))
  for (const [name, fileBytes] of expected) {
    const entry = zip.file(name)
    if (!entry) {
      failures.push(`dist/store.zip is missing ${name}`)
      continue
    }
    present.delete(name)
    const zipped = await entry.async('nodebuffer')
    if (!zipped.equals(fileBytes)) failures.push(`dist/store.zip ${name} does not match dist/`)
  }
  for (const extra of present) failures.push(`dist/store.zip has an unexpected file ${extra}`)
}

async function walkHtml(directory) {
  const found = []
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...(await walkHtml(full)))
    else if (entry.name.endsWith('.html')) found.push(full)
  }
  return found
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  try {
    await checkDist(root)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
