import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const slugPattern = /^[a-z0-9-]+$/
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const options = parseArgs(process.argv.slice(2))
if (!options.slug) {
  console.error('Usage: npm run create-app -- <slug> [--title Title] [--description Text]')
  process.exit(1)
}
if (!slugPattern.test(options.slug)) {
  console.error(`Slug "${options.slug}" must match ${slugPattern}`)
  process.exit(1)
}

const title = options.title?.trim() || titleFromSlug(options.slug)
const description = options.description?.trim() || 'Beschrijf wat deze app doet.'
const directory = path.join(root, 'apps', options.slug)
const mainTsx = `import { bootstrap } from '@shared/bootstrap'
import meta from './app.json'
import { App } from './App'

bootstrap(<App />, meta)
`
const appTsx = `export function App() {
  return (
    <section class="panel">
      <p>Begin hier.</p>
    </section>
  )
}
`

try {
  await mkdir(directory)
} catch (error) {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
    console.error(`apps/${options.slug}/ already exists`)
    process.exit(1)
  }
  throw error
}
await writeFile(path.join(directory, 'app.json'), appJson(title, description))
await writeFile(path.join(directory, 'index.html'), indexHtml(title))
await writeFile(path.join(directory, 'main.tsx'), mainTsx)
await writeFile(path.join(directory, 'App.tsx'), appTsx)
console.log(`Created apps/${options.slug}/`)

function parseArgs(args) {
  const options = { slug: '', title: '', description: '' }
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--title') {
      options.title = args[index + 1] ?? ''
      index += 1
    } else if (arg === '--description') {
      options.description = args[index + 1] ?? ''
      index += 1
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option ${arg}`)
      process.exit(1)
    } else if (!options.slug) {
      options.slug = arg
    } else {
      console.error(`Unexpected argument ${arg}`)
      process.exit(1)
    }
  }
  return options
}

function titleFromSlug(slug) {
  const words = slug.split('-').filter(Boolean)
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

function appJson(title, description) {
  return `${JSON.stringify({ title, description, version: '1.0.0', tags: [] }, null, 2)}\n`
}

function indexHtml(title) {
  const escaped = title
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escaped}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>
`
}
