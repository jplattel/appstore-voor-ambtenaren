import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { githubRepo } from './githubRepo.mjs'

const slugPattern = /^[a-z0-9-]+$/

export function readSite(root) {
  const file = path.join(root, 'site.json')
  let parsed
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`Cannot read site.json: ${error instanceof Error ? error.message : error}`)
  }
  if (typeof parsed?.name !== 'string' || parsed.name.trim() === '') {
    throw new Error('site.json name is required')
  }
  if (typeof parsed.url !== 'string' || !/^https?:\/\//.test(parsed.url)) {
    throw new Error('site.json url must start with http:// or https://')
  }
  readPages(parsed.pages)
  return { name: parsed.name, url: parsed.url, github: githubRepo(parsed.github), email: readEmail(parsed.email) }
}

/* Het ideeformulier kan een bericht ook per e-mail laten versturen. Dat adres
   staat naast `github` in hetzelfde bestand; een typefout zou pas blijken als
   iemand op de knop klikt, dus de build weigert hem meteen. */
function readEmail(value) {
  if (value === undefined || value === '') return ''
  if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw new Error('site.json email must be an e-mail address or an empty string')
  }
  return value.trim()
}

/* De tabbladen en hun tekst staan in `pages`. Een typefout daarin zou anders
   pas in de browser blijken als een leeg tabblad, dus de build weigert het
   meteen. De apps-pagina staat vooraan: dat paneel hoort bij de state van de
   winkel en staat in de code, de rest wordt uit dit bestand gerenderd. */
function readPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('site.json pages must be a non-empty array')
  }
  const seen = new Set()
  for (const [index, page] of pages.entries()) {
    const where = `site.json pages[${index}]`
    if (typeof page?.id !== 'string' || !slugPattern.test(page.id)) {
      throw new Error(`${where} needs an id of lowercase letters, digits and dashes`)
    }
    if (seen.has(page.id)) throw new Error(`${where} repeats the id ${page.id}`)
    seen.add(page.id)
    if (typeof page.label !== 'string' || page.label.trim() === '') {
      throw new Error(`${where} needs a label`)
    }
    const kinds = ['apps', 'idea', 'graph', 'contributors']
    if (page.kind !== undefined && !kinds.includes(page.kind)) {
      throw new Error(`${where} kind must be one of ${kinds.map((kind) => `"${kind}"`).join(', ')}`)
    }
    if (page.digests !== undefined && typeof page.digests !== 'boolean') {
      throw new Error(`${where} digests must be true or false`)
    }
    if (page.kind === undefined || page.kind === 'graph' || page.kind === 'contributors') {
      if (typeof page.heading !== 'string' || page.heading.trim() === '') {
        throw new Error(`${where} needs a heading`)
      }
      if (!Array.isArray(page.paragraphs) || page.paragraphs.length === 0) {
        throw new Error(`${where} needs a paragraphs array`)
      }
      for (const [at, text] of page.paragraphs.entries()) {
        if (typeof text !== 'string' || text.trim() === '') {
          throw new Error(`${where} paragraphs[${at}] must be a non-empty string`)
        }
      }
    }
  }
  const appsPages = pages.filter((page) => page.kind === 'apps')
  if (appsPages.length !== 1) throw new Error('site.json pages needs exactly one page with kind "apps"')
  if (pages[0].kind !== 'apps') throw new Error('site.json pages must start with the page of kind "apps"')
}

export function discoverApps(root) {
  const appsDir = path.join(root, 'apps')
  let entries
  try {
    entries = readdirSync(appsDir, { withFileTypes: true })
  } catch {
    throw new Error('apps/ directory is missing')
  }

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const slug = entry.name
      if (!slugPattern.test(slug)) {
        throw new Error(`App folder "${slug}" must match ${slugPattern}`)
      }
      const metaPath = path.join(appsDir, slug, 'app.json')
      let meta
      try {
        meta = JSON.parse(readFileSync(metaPath, 'utf8'))
      } catch (error) {
        throw new Error(`Cannot read apps/${slug}/app.json: ${error instanceof Error ? error.message : error}`)
      }
      if (typeof meta.title !== 'string' || meta.title.trim() === '') {
        throw new Error(`apps/${slug}/app.json needs a title`)
      }
      if (typeof meta.description !== 'string' || meta.description.trim() === '') {
        throw new Error(`apps/${slug}/app.json needs a description`)
      }
      if (meta.version !== undefined && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(meta.version)) {
        throw new Error(`apps/${slug}/app.json version must be semver (MAJOR.MINOR.PATCH)`)
      }
      if (meta.stage !== undefined && meta.stage !== 'alpha' && meta.stage !== 'beta') {
        throw new Error(`apps/${slug}/app.json stage must be alpha or beta`)
      }
      const contributors = readContributors(slug, meta.contributors)
      if (!Array.isArray(meta.tags)) {
        throw new Error(`apps/${slug}/app.json needs a tags array`)
      }
      const tags = []
      for (const tag of meta.tags) {
        if (typeof tag !== 'string' || tag.trim() === '') {
          throw new Error(`apps/${slug}/app.json tags must be non-empty strings`)
        }
        const value = tag.trim()
        if (tags.includes(value)) throw new Error(`apps/${slug}/app.json repeats the tag ${value}`)
        tags.push(value)
      }
      return {
        slug,
        title: meta.title,
        description: meta.description,
        version: meta.version,
        stage: meta.stage,
        contributors,
        tags,
      }
    })
}

function readContributors(slug, value) {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    throw new Error(`apps/${slug}/app.json contributors must be an array of names`)
  }
  const names = []
  for (const name of value) {
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(`apps/${slug}/app.json contributors must be non-empty strings`)
    }
    names.push(name.trim())
  }
  return names
}
