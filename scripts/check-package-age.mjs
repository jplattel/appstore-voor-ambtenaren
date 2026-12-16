/* Controleert of nieuwe of bijgewerkte npm-pakketten in package-lock.json
   minstens N dagen oud zijn.

   De instelling `min-release-age=30` in `.npmrc` laat npm 11 tijdens het
   kiezen van versies alleen pakketten pakken die lang genoeg bestaan. Maar
   `npm ci` installeert precies wat in package-lock.json staat, ook als iemand
   die lockfile met de hand of met een andere tool heeft aangepast. Daarom
   vergelijkt deze controle de lockfile met een basisrevisie (in CI de main van
   de pull request) en vraagt de publicatiedatum van elk nieuw of gewijzigd
   pakket op bij de npm-registry. Zonder extra afhankelijkheden. */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dayMs = 24 * 60 * 60 * 1000

export function lockPackages(lock) {
  const packages = new Map()
  for (const [key, info] of Object.entries(lock?.packages ?? {})) {
    if (key === '' || info?.link || !info?.version) continue
    const marker = key.lastIndexOf('node_modules/')
    if (marker < 0) continue
    const name = info.name ?? key.slice(marker + 'node_modules/'.length)
    packages.set(`${name}@${info.version}`, { name, version: info.version })
  }
  return packages
}

export function newPackages(baseLock, currentLock) {
  const base = lockPackages(baseLock)
  const current = lockPackages(currentLock)
  const added = []
  for (const [id, pkg] of current) {
    if (!base.has(id)) added.push(pkg)
  }
  return added.sort((left, right) =>
    `${left.name}@${left.version}`.localeCompare(`${right.name}@${right.version}`),
  )
}

export function tooYoung(packages, publishedTimes, { minAgeDays, now = Date.now() }) {
  const cutoff = now - minAgeDays * dayMs
  const violations = []
  for (const pkg of packages) {
    const published = publishedTimes.get(`${pkg.name}@${pkg.version}`)
    if (!published) {
      violations.push({ ...pkg, error: 'no publish date in the registry' })
      continue
    }
    const timestamp = Date.parse(published)
    if (!Number.isFinite(timestamp)) {
      violations.push({ ...pkg, error: `invalid publish date: ${published}` })
      continue
    }
    if (timestamp > cutoff) {
      violations.push({
        ...pkg,
        published,
        ageDays: Math.max(0, (now - timestamp) / dayMs),
      })
    }
  }
  return violations
}

export function readMinAgeDays(directory = root) {
  let text = ''
  try {
    text = readFileSync(path.join(directory, '.npmrc'), 'utf8')
  } catch {
    return 30
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const match = /^min-release-age\s*=\s*(\d+)\s*$/.exec(trimmed)
    if (match) return Number(match[1])
  }
  return 30
}

async function fetchJson(url, fetchImpl) {
  let lastError
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    } catch (error) {
      lastError = error
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)))
    }
  }
  throw new Error(`${url}: ${lastError instanceof Error ? lastError.message : lastError}`)
}

export async function publishTimes(names, registry = 'https://registry.npmjs.org', { fetchImpl = fetch } = {}) {
  const times = new Map()
  const queue = [...new Set(names)].sort()
  const base = registry.replace(/\/+$/, '')
  let index = 0
  let failure = null
  const worker = async () => {
    while (failure === null && index < queue.length) {
      const name = queue[index]
      index += 1
      try {
        const data = await fetchJson(`${base}/${encodeURIComponent(name)}`, fetchImpl)
        for (const [version, published] of Object.entries(data.time ?? {})) {
          if (version === 'created' || version === 'modified') continue
          times.set(`${name}@${version}`, published)
        }
      } catch (error) {
        failure = error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, () => worker()))
  if (failure) throw failure
  return times
}

function parseArgs(argv) {
  const args = { base: 'HEAD', minAge: null, registry: 'https://registry.npmjs.org', all: false, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--base') args.base = argv[++index] ?? ''
    else if (arg === '--min-age') args.minAge = Number(argv[++index])
    else if (arg === '--registry') args.registry = argv[++index] ?? args.registry
    else if (arg === '--all') args.all = true
    else if (arg === '--help' || arg === '-h') args.help = true
    else throw new Error(`Unknown option: ${arg}`)
  }
  if (args.minAge !== null && (!Number.isFinite(args.minAge) || args.minAge <= 0)) {
    throw new Error('--min-age must be a positive number of days')
  }
  if (!args.all && args.base.trim() === '') throw new Error('--base needs a git revision')
  return args
}

function baseLockfile(directory, revision) {
  try {
    const text = execFileSync('git', ['show', `${revision}:package-lock.json`], {
      cwd: directory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return JSON.parse(text)
  } catch (error) {
    throw new Error(
      `Cannot read package-lock.json at ${revision}: ${error instanceof Error ? error.message : error}`,
    )
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(`Usage: node scripts/check-package-age.mjs [options]

  --base <rev>      Compare package-lock.json against this git revision (default: HEAD)
  --all             Check every package in package-lock.json instead of a diff
  --min-age <days>  Minimum age in days (default: min-release-age from .npmrc, 30)
  --registry <url>  npm registry (default: https://registry.npmjs.org)`)
    return
  }

  const minAge = args.minAge ?? readMinAgeDays(root)
  const current = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
  const base = args.all ? { packages: {} } : baseLockfile(root, args.base)
  const added = newPackages(base, current)
  const scope = args.all ? 'every package' : `${added.length} new or changed package${added.length === 1 ? '' : 's'}`

  if (added.length === 0) {
    console.log('package age check: no new or changed packages')
    return
  }

  const times = await publishTimes(
    added.map((pkg) => pkg.name),
    args.registry,
  )
  const violations = tooYoung(added, times, { minAgeDays: minAge })
  if (violations.length > 0) {
    const lines = violations.map((violation) => {
      const label = `${violation.name}@${violation.version}`
      if (violation.error) return `${label}: ${violation.error}`
      return `${label}: ${violation.ageDays.toFixed(1)} days old (published ${violation.published}), minimum is ${minAge} days`
    })
    throw new Error(
      `These packages are too new:\n${lines.map((line) => `  ${line}`).join('\n')}\n\n` +
        'Wait until they are old enough, or choose an older version.',
    )
  }
  console.log(`package age check: ${scope}, all at least ${minAge} days old`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
