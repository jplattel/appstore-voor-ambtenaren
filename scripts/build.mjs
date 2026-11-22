import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { build } from 'vite'
import { discoverApps, readSite } from './discover.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configFile = path.join(root, 'vite.config.ts')

readSite(root)
const apps = discoverApps(root)
process.env.BUILT_ON = new Date().toISOString()

await rm(path.join(root, 'dist'), { recursive: true, force: true })
await rm(path.join(root, 'build'), { recursive: true, force: true })
await mkdir(path.join(root, 'dist/apps'), { recursive: true })

const integrity = {}
const sizes = {}

for (const app of apps) {
  process.env.BUILD_TARGET = app.slug
  await build({ configFile })
  const htmlPath = await findHtml(path.join(root, 'build/tmp', app.slug))
  const destination = path.join(root, 'dist/apps', `${app.slug}.html`)
  const bytes = await readFile(htmlPath)
  await writeFile(destination, bytes)
  const digest = createHash('sha256').update(bytes).digest('hex')
  await writeFile(path.join(root, 'dist/apps', `${app.slug}.html.sha256`), `${digest}  ${app.slug}.html\n`)
  integrity[app.slug] = digest
  sizes[app.slug] = bytes.byteLength
}

await mkdir(path.join(root, 'build'), { recursive: true })
await writeFile(path.join(root, 'build/integrity.json'), `${JSON.stringify(integrity, null, 2)}\n`)
await writeFile(path.join(root, 'build/sizes.json'), `${JSON.stringify(sizes, null, 2)}\n`)

process.env.BUILD_TARGET = 'store'
await build({ configFile })
await hoistStoreIndex()

process.env.BUILD_TARGET = 'style'
await build({ configFile })
const styleHtml = await findHtml(path.join(root, 'build/tmp/style'))
await writeFile(path.join(root, 'dist/style.html'), await readFile(styleHtml))
await writeStoreZip()

const { checkDist } = await import('./check-dist.mjs')
await checkDist(root)

async function findHtml(directory) {
  const entries = await readdir(directory, { recursive: true })
  const html = entries.filter((entry) => entry.endsWith('.html'))
  if (html.length !== 1) {
    throw new Error(`Expected one HTML file in ${directory}, found ${html.length}`)
  }
  return path.join(directory, html[0])
}

async function writeStoreZip() {
  const zip = new JSZip()
  const dist = path.join(root, 'dist')
  zip.file('index.html', await readFile(path.join(dist, 'index.html')))
  const names = (await readdir(path.join(dist, 'apps')))
    .filter((name) => name.endsWith('.html') || name.endsWith('.html.sha256'))
    .sort()
  for (const name of names) {
    zip.file(`apps/${name}`, await readFile(path.join(dist, 'apps', name)))
  }
  const bytes = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  })
  await writeFile(path.join(dist, 'store.zip'), bytes)
}

async function hoistStoreIndex() {
  const nested = path.join(root, 'dist/store/index.html')
  const target = path.join(root, 'dist/index.html')
  const bytes = await readFile(nested)
  await writeFile(target, bytes)
  await rm(path.join(root, 'dist/store'), { recursive: true, force: true })
}
