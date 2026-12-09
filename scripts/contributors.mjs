import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverApps } from './discover.mjs'

/**
 * Rewrites the contributor list in README.md from the `contributors` fields in
 * apps/<slug>/app.json, so the README and the cog in every app tell the same
 * story. Run with --check to fail instead of writing, which is what CI does.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'README.md')
const start = '<!-- contributors:start -->'
const end = '<!-- contributors:end -->'

const apps = discoverApps(root)
const byName = new Map()
for (const app of apps) {
  for (const name of app.contributors) {
    const list = byName.get(name) ?? []
    list.push(app)
    byName.set(name, list)
  }
}

const lines = [start, '']
if (byName.size === 0) {
  lines.push('Nobody is listed here yet. Add `contributors` to `apps/<slug>/app.json`, for example `"contributors": ["Name"]`, and this table fills itself.')
} else {
  lines.push('| Contributor | Apps |', '| --- | --- |')
  for (const [name, list] of [...byName].sort(([left], [right]) => left.localeCompare(right, 'en'))) {
    const apps = list
      .sort((left, right) => left.title.localeCompare(right.title, 'en'))
      .map((app) => `[${cell(app.title)}](apps/${app.slug}/)`)
    lines.push(`| ${cell(name)} | ${apps.join(', ')} |`)
  }
}
lines.push('', end)
const block = lines.join('\n')

const text = readFileSync(file, 'utf8')
const from = text.indexOf(start)
const to = text.indexOf(end)
if (from < 0 || to < from) throw new Error(`README.md must contain ${start} and ${end}`)
const next = text.slice(0, from) + block + text.slice(to + end.length)

if (next === text) {
  console.log(`README.md lists ${byName.size === 0 ? 'no contributors' : `${byName.size} contributor${byName.size === 1 ? '' : 's'}`} and is up to date.`)
} else if (process.argv.includes('--check')) {
  console.error('README.md does not match apps/*/app.json. Run npm run contributors.')
  process.exit(1)
} else {
  writeFileSync(file, next)
  console.log(`README.md now lists ${byName.size} contributor${byName.size === 1 ? '' : 's'}.`)
}

function cell(value) {
  return value.replace(/[|[\]]/g, '')
}
