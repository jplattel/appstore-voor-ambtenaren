// Bumps the version in apps/<slug>/app.json.
//
//   npm run bump -- --patch --all
//   npm run bump -- --minor qr-code zwart-lakken
//
// A change to shared code such as src/base.css lands in every built app, so
// those changes need every version to move. Doing that by hand in 23 files is
// how a version silently stops matching the file it describes.
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverApps } from './discover.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apps = discoverApps(root)
const known = apps.map((app) => app.slug)

const args = process.argv.slice(2)
const parts = ['major', 'minor', 'patch']
const part = args.find((arg) => parts.includes(arg.replace(/^--/, '')))?.replace(/^--/, '')
const all = args.includes('--all')
const picked = args.filter((arg) => !arg.startsWith('--'))

if (!part) {
  fail(`Kies --major, --minor of --patch.\n\n${usage()}`)
}
if (!all && picked.length === 0) {
  fail(`Noem de apps die je bijwerkt, of gebruik --all.\n\n${usage()}`)
}

const unknown = picked.filter((slug) => !known.includes(slug))
if (unknown.length > 0) {
  fail(`Onbekende app: ${unknown.join(', ')}.\n\nBekende apps: ${known.join(', ')}`)
}

const targets = all ? known : [...new Set(picked)]
const rows = []

for (const slug of targets) {
  const file = path.join(root, 'apps', slug, 'app.json')
  const source = await readFile(file, 'utf8')
  const match = source.match(/"version"\s*:\s*"(\d+)\.(\d+)\.(\d+)"/)
  if (!match) fail(`Geen versie in ${path.relative(root, file)}.`)
  const current = match.slice(1, 4).map(Number)
  const next = bump(current, part)
  const updated = source.replace(match[0], match[0].replace(match[1] + '.' + match[2] + '.' + match[3], next))
  // Alleen de versieregel verandert; de rest van de opmaak blijft staan.
  JSON.parse(updated)
  await writeFile(file, updated)
  rows.push([slug, current.join('.'), next])
}

const width = Math.max(...rows.map(([slug]) => slug.length))
for (const [slug, before, after] of rows) {
  console.log(`${slug.padEnd(width)}  ${before} -> ${after}`)
}
console.log(`\n${rows.length} ${rows.length === 1 ? 'app' : 'apps'} bijgewerkt. Draai nu npm run build.`)

function bump(values, which) {
  const [major, minor, patch] = values
  if (which === 'major') return `${major + 1}.0.0`
  if (which === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

function usage() {
  return `Gebruik:
  npm run bump -- --patch --all
  npm run bump -- --minor <slug> [<slug> ...]`
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
