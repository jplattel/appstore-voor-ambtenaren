import JSZip from 'jszip'

export type OfficeKind = 'docx' | 'pptx' | 'xlsx'

export type LinkKind = 'hyperlink' | 'text'

export type FoundLink = {
  id: string
  kind: LinkKind
  /** Het adres zoals het in het bestand staat, voor de regels en het scherm. */
  url: string
  /** Exacte tekst in het bestand, voor het herschrijven. */
  raw: string
  /** Waar de link staat, in gewone taal. */
  location: string
  /** Het zip-onderdeel dat herschreven wordt. */
  part: string
  /** Alleen bij een hyperlink: de relatie in het .rels-bestand. */
  relId?: string
}

export type LoadedFile = {
  file: File
  kind: OfficeKind
  links: FoundLink[]
}

export type Change = {
  kind: LinkKind
  part: string
  raw: string
  nextUrl: string
}

export type RewriteResult = {
  blob: Blob
  replaced: number
  missed: number
}

export const maxBytes = 40 * 1024 * 1024
export const maxFiles = 20

const mimeTypes: Record<OfficeKind, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

const label: Record<OfficeKind, string> = { docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel' }

export function kindLabel(kind: OfficeKind) {
  return label[kind]
}

export function kindOf(file: File): OfficeKind | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'docx' || extension === 'docm' || extension === 'dotx') return 'docx'
  if (extension === 'pptx' || extension === 'pptm' || extension === 'potx') return 'pptx'
  if (extension === 'xlsx' || extension === 'xlsm' || extension === 'xltx') return 'xlsx'
  if (file.type.includes('wordprocessingml')) return 'docx'
  if (file.type.includes('presentationml')) return 'pptx'
  if (file.type.includes('spreadsheetml')) return 'xlsx'
  return null
}

export async function readLinks(file: File): Promise<LoadedFile> {
  const kind = kindOf(file)
  if (!kind) throw new Error(`${file.name} is geen Word-, PowerPoint- of Excel-bestand.`)
  if (file.size > maxBytes) throw new Error(`${file.name} is groter dan 40 MB.`)

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer())
  } catch {
    throw new Error(`Kon ${file.name} niet openen. Is het bestand niet beschadigd?`)
  }

  const links: FoundLink[] = []
  const sheetNames = await readSheetNames(zip, kind)

  for (const part of Object.keys(zip.files).sort()) {
    if (!/\.rels$/i.test(part)) continue
    const xml = await zip.files[part].async('string')
    const found = hyperlinksIn(part, xml, kind, sheetNames)
    links.push(...found)
  }

  for (const part of Object.keys(zip.files).sort()) {
    if (!isTextPart(part, kind)) continue
    const xml = await zip.files[part].async('string')
    const found = textUrlsIn(part, xml, kind, sheetNames)
    links.push(...found)
  }

  return { file, kind, links: dedupe(links) }
}

export async function rewrite(file: File, changes: readonly Change[]): Promise<RewriteResult> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const byPart = new Map<string, Change[]>()
  for (const change of changes) {
    const list = byPart.get(change.part) ?? []
    list.push(change)
    byPart.set(change.part, list)
  }

  let replaced = 0
  let missed = 0

  for (const [part, list] of byPart) {
    const entry = zip.files[part]
    if (!entry) {
      missed += list.length
      continue
    }
    let xml = await entry.async('string')
    for (const change of list) {
      if (change.kind === 'hyperlink') {
        const result = replaceTarget(xml, change.raw, change.nextUrl)
        xml = result.xml
        replaced += result.count
        if (result.count === 0) missed += 1
        continue
      }
      const result = replaceTextInPart(xml, change.raw, change.nextUrl)
      xml = result.xml
      replaced += result.count
      if (result.count === 0) missed += 1
    }
    zip.file(part, xml)
  }

  const kind = kindOf(file)
  const buffer = await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })
  const blob = new Blob([buffer], { type: kind ? mimeTypes[kind] : file.type })
  return { blob, replaced, missed }
}

// ─── Lezen ───────────────────────────────────────────────────────────────────

const urlPattern = /https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+/gi

function hyperlinksIn(part: string, xml: string, kind: OfficeKind, sheetNames: Map<string, string>): FoundLink[] {
  const rels = part.match(/^(.*)\/_rels\/([^/]+)\.rels$/i)
  if (!rels) return []
  const base = `${rels[1]}/${rels[2]}`
  const location = locationOf(base, kind, sheetNames)
  const found: FoundLink[] = []
  const relation = /<Relationship\b([^>]*?)\/?>/gi
  let match: RegExpExecArray | null
  while ((match = relation.exec(xml)) !== null) {
    const attrs = match[1]
    const type = attribute(attrs, 'Type') ?? ''
    if (!/\/hyperlink$/i.test(type)) continue
    const target = attribute(attrs, 'Target')
    if (!target) continue
    const url = decodeXml(target)
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) continue
    found.push({
      id: `${part}::${attribute(attrs, 'Id') ?? ''}::${target}`,
      kind: 'hyperlink',
      url,
      raw: target,
      location,
      part,
      relId: attribute(attrs, 'Id') ?? undefined,
    })
  }
  return found
}

function textUrlsIn(part: string, xml: string, kind: OfficeKind, sheetNames: Map<string, string>): FoundLink[] {
  const location = locationOf(part, kind, sheetNames)
  const found: FoundLink[] = []
  const seen = new Set<string>()
  const nodes = /<(w:t|a:t|t)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi
  let match: RegExpExecArray | null
  while ((match = nodes.exec(xml)) !== null) {
    const text = decodeXml(match[2])
    const urls = text.match(urlPattern)
    if (!urls) continue
    for (const raw of urls) {
      const url = raw.replace(/[.,;:)\]]+$/, '')
      if (seen.has(url)) continue
      seen.add(url)
      found.push({
        id: `${part}::text::${url}`,
        kind: 'text',
        url,
        raw: url,
        location,
        part,
      })
    }
  }
  return found
}

function isTextPart(part: string, kind: OfficeKind) {
  if (kind === 'docx') {
    return /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/i.test(part)
  }
  if (kind === 'pptx') {
    return /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(part)
  }
  return /^xl\/(sharedStrings|worksheets\/sheet\d+|comments\d*)\.xml$/i.test(part)
}

async function readSheetNames(zip: JSZip, kind: OfficeKind) {
  const names = new Map<string, string>()
  if (kind !== 'xlsx') return names
  const workbook = zip.files['xl/workbook.xml']
  const rels = zip.files['xl/_rels/workbook.xml.rels']
  if (!workbook || !rels) return names
  const relTargets = new Map<string, string>()
  const relXml = await rels.async('string')
  const relation = /<Relationship\b([^>]*?)\/?>/gi
  let match: RegExpExecArray | null
  while ((match = relation.exec(relXml)) !== null) {
    const id = attribute(match[1], 'Id')
    const target = attribute(match[1], 'Target')
    if (id && target) relTargets.set(id, target.replace(/^\/?xl\//, '').replace(/^\//, ''))
  }
  const bookXml = await workbook.async('string')
  const sheet = /<sheet\b([^>]*?)\/?>/gi
  while ((match = sheet.exec(bookXml)) !== null) {
    const name = attribute(match[1], 'name')
    const id = attribute(match[1], 'r:id')
    const target = id ? relTargets.get(id) : undefined
    if (name && target) names.set(`xl/${target}`, name)
  }
  return names
}

function locationOf(part: string, kind: OfficeKind, sheetNames: Map<string, string>) {
  const file = part.split('/').pop() ?? part
  if (kind === 'xlsx') {
    const sheet = sheetNames.get(part)
    if (sheet) return `Werkblad ${sheet}`
    if (/^sharedStrings/i.test(file)) return 'Celtekst'
    if (/^comments/i.test(file)) return 'Opmerking'
  }
  if (kind === 'pptx') {
    const slide = part.match(/slides\/slide(\d+)\.xml$/i)
    if (slide) return `Dia ${slide[1]}`
    const notes = part.match(/notesSlides\/notesSlide(\d+)\.xml$/i)
    if (notes) return `Notities bij dia ${notes[1]}`
    const layout = part.match(/slideLayouts\/slideLayout(\d+)\.xml$/i)
    if (layout) return `Dia-opmaak ${layout[1]}`
    const master = part.match(/slideMasters\/slideMaster(\d+)\.xml$/i)
    if (master) return `Dia-master ${master[1]}`
  }
  if (kind === 'docx') {
    if (/^document\.xml$/i.test(file)) return 'Hoofdtekst'
    const header = file.match(/^header(\d*)\.xml$/i)
    if (header) return `Koptekst ${header[1] || 1}`
    const footer = file.match(/^footer(\d*)\.xml$/i)
    if (footer) return `Voettekst ${footer[1] || 1}`
    if (/^footnotes/i.test(file)) return 'Voetnoten'
    if (/^endnotes/i.test(file)) return 'Eindnoten'
    if (/^comments/i.test(file)) return 'Opmerking'
  }
  return file.replace(/\.xml$/i, '')
}

// ─── Herschrijven ────────────────────────────────────────────────────────────

function replaceTarget(xml: string, target: string, nextUrl: string) {
  let count = 0
  const relation = /<Relationship\b([^>]*?)\/?>/gi
  const updated = xml.replace(relation, (full, attrs: string) => {
    const type = attribute(attrs, 'Type') ?? ''
    if (!/\/hyperlink$/i.test(type)) return full
    if (attribute(attrs, 'Target') !== target) return full
    count += 1
    return full.replace(/\bTarget="[^"]*"/i, `Target="${escapeXmlAttr(nextUrl)}"`)
  })
  return { xml: updated, count }
}

function replaceTextInPart(xml: string, raw: string, nextUrl: string) {
  const lookup = [escapeXmlText(raw), escapeXmlAttr(raw)]
  const replacement = escapeXmlText(nextUrl)
  let count = 0
  let next = xml
  for (const needle of lookup) {
    if (!needle || !next.includes(needle)) continue
    count += next.split(needle).length - 1
    next = next.split(needle).join(replacement)
  }
  return { xml: next, count }
}

// ─── Hulpjes ─────────────────────────────────────────────────────────────────

function attribute(attrs: string, name: string) {
  const match = attrs.match(new RegExp(`\\b${name.replace(':', '\\:')}="([^"]*)"`, 'i'))
  return match ? match[1] : null
}

function decodeXml(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function escapeXmlAttr(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeXmlText(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function dedupe(links: FoundLink[]) {
  const seen = new Set<string>()
  return links.filter((link) => {
    const key = `${link.kind}::${link.part}::${link.raw}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
