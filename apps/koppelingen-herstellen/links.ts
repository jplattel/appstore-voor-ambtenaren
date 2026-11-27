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
  /** Alleen bij tekst: de alinea waarin het adres staat, en de plek erin. */
  paragraph?: number
  offset?: number
}

/**
 * De tekst van één onderdeel, in alinea's. `paragraphs` is dezelfde indeling die
 * het herschrijven gebruikt, zodat een gevonden plek later op precies dezelfde
 * plaats terug te vinden is: alinea plus tekenpositie.
 */
export type TextPart = {
  part: string
  location: string
  unit: 'alinea' | 'cel'
  paragraphs: string[]
}

export type LoadedFile = {
  file: File
  kind: OfficeKind
  links: FoundLink[]
  texts: TextPart[]
}

export type Change =
  | { kind: 'hyperlink'; part: string; raw: string; nextUrl: string }
  | { kind: 'text'; part: string; paragraph: number; offset: number; raw: string; nextUrl: string }
  | { kind: 'plain'; part: string; paragraph: number; offset: number; raw: string; nextUrl: string }

type TextChange = Extract<Change, { kind: 'text' | 'plain' }>

export type RewriteResult = {
  blob: Blob
  replaced: number
  missed: number
}

/** Eén plek waar een gezochte tekst staat. */
export type TextHit = {
  id: string
  part: string
  paragraph: number
  offset: number
  raw: string
  location: string
  unit: 'alinea' | 'cel'
  /** Een stukje tekst vóór en na de vondst, voor het voorbeeld. */
  before: string
  after: string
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

export async function readDocument(file: File): Promise<LoadedFile> {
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
  const texts: TextPart[] = []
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
    const location = locationOf(part, kind, sheetNames)
    // Voor Excel is een stuk tekst geen alinea maar een cel.
    const unit: TextPart['unit'] = kind === 'xlsx' && !/comments/i.test(part) ? 'cel' : 'alinea'
    const groups = textGroupsOf(xml)
    texts.push({ part, location, unit, paragraphs: groups.map((group) => group.text) })
    links.push(...textUrlsIn(part, location, groups))
  }

  return { file, kind, links: dedupeLinks(links), texts }
}

/**
 * Alle plekken waar `needle` in de tekst staat. De zoektocht gaat over de
 * alineatekst zoals de lezer hem ziet, dus ook over een woord dat het bestand
 * in twee stukjes opmaak heeft geknipt.
 */
export function textHits(file: LoadedFile, needle: string, ignoreCase = false): TextHit[] {
  if (!needle) return []
  const hits: TextHit[] = []
  const wanted = ignoreCase ? needle.toLowerCase() : needle
  for (const part of file.texts) {
    part.paragraphs.forEach((text, paragraph) => {
      const haystack = ignoreCase ? text.toLowerCase() : text
      let from = 0
      while (from <= haystack.length) {
        const index = haystack.indexOf(wanted, from)
        if (index === -1) break
        const raw = text.slice(index, index + needle.length)
        const before = text.slice(Math.max(0, index - 28), index)
        const after = text.slice(index + needle.length, index + needle.length + 28)
        hits.push({
          id: `${part.part}::${paragraph}::${index}::${raw}`,
          part: part.part,
          paragraph,
          offset: index,
          raw,
          location: part.location,
          unit: part.unit,
          before: (index > 28 ? '…' : '') + before,
          after: after + (index + needle.length + 28 < text.length ? '…' : ''),
        })
        from = index + Math.max(1, needle.length)
      }
    })
  }
  return hits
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
      if (change.kind !== 'hyperlink') continue
      const result = replaceTarget(xml, change.raw, change.nextUrl)
      xml = result.xml
      replaced += result.count
      if (result.count === 0) missed += 1
    }

    const textChanges = list.filter((change): change is TextChange => change.kind !== 'hyperlink')
    if (textChanges.length > 0) {
      const result = applyTextChanges(xml, textChanges)
      xml = result.xml
      replaced += result.replaced
      missed += result.missed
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

function textUrlsIn(part: string, location: string, groups: readonly TextGroup[]): FoundLink[] {
  const found: FoundLink[] = []
  groups.forEach((group, paragraph) => {
    if (!group.text) return
    const pattern = new RegExp(urlPattern.source, 'gi')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(group.text)) !== null) {
      const raw = match[0].replace(/[.,;:)\]]+$/, '')
      if (!raw) continue
      found.push({
        id: `${part}::${paragraph}::${match.index}::${raw}`,
        kind: 'text',
        url: raw,
        raw,
        location,
        part,
        paragraph,
        offset: match.index,
      })
    }
  })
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

// ─── Tekstgroepen ────────────────────────────────────────────────────────────

/** Eén `<t>`-knoop in het xml, met de plek van zijn opening en sluiting. */
type TextNode = {
  openStart: number
  openEnd: number
  closeStart: number
  closeEnd: number
  text: string
}

/** Een alinea (of cel) met de knopen waaruit zijn tekst bestaat. */
type TextGroup = {
  text: string
  nodes: TextNode[]
}

/* De tekst van Word, PowerPoint en Excel zit in `<w:t>`, `<a:t>` of `<t>`.
   Een alinea is de grens: tekst uit twee alinea's mag nooit aan elkaar geplakt
   worden, want dan zou een zoekterm over de grens heen kunnen vallen. */
const nodePattern = /<(w:t|a:t|t)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi
const boundaryPattern = /<(?:\/?)(?:w:p|a:p|si|is|text)(?=[\s>/])/i

function textGroupsOf(xml: string): TextGroup[] {
  const groups: TextGroup[] = []
  let nodes: TextNode[] = []
  let lastEnd = -1

  const flush = () => {
    if (nodes.length === 0) return
    groups.push({ text: nodes.map((node) => node.text).join(''), nodes })
    nodes = []
  }

  const pattern = new RegExp(nodePattern.source, 'gi')
  let match: RegExpExecArray | null
  while ((match = pattern.exec(xml)) !== null) {
    if (lastEnd >= 0 && boundaryPattern.test(xml.slice(lastEnd, match.index))) flush()
    const openEnd = match.index + match[0].indexOf('>') + 1
    const closeEnd = match.index + match[0].length
    nodes.push({
      openStart: match.index,
      openEnd,
      closeStart: closeEnd - `</${match[1]}>`.length,
      closeEnd,
      text: decodeXml(match[2]),
    })
    lastEnd = closeEnd
  }
  flush()
  return groups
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

/**
 * Past de wijzigingen per alinea toe. Het xml wordt van achteren naar voren
 * herschreven: een wijziging achterin verandert de posities vóór hem niet, dus
 * de tekenposities uit het lezen blijven kloppen. Een gezochte tekst die over
 * twee stukjes opmaak verdeeld is, wordt in het eerste stukje vervangen en uit
 * de volgende stukjes weggehaald.
 */
function applyTextChanges(xml: string, changes: readonly TextChange[]) {
  const groups = textGroupsOf(xml)
  const byParagraph = new Map<number, TextChange[]>()
  let missed = 0
  for (const change of changes) {
    const list = byParagraph.get(change.paragraph) ?? []
    list.push(change)
    byParagraph.set(change.paragraph, list)
  }

  let next = xml
  let replaced = 0
  const paragraphs = [...byParagraph.keys()].sort((left, right) => right - left)
  for (const index of paragraphs) {
    const group = groups[index]
    const list = byParagraph.get(index) ?? []
    if (!group) {
      missed += list.length
      continue
    }
    const result = applyInGroup(next, group, list)
    next = result.xml
    replaced += result.replaced
    missed += result.missed
  }
  return { xml: next, replaced, missed }
}

function applyInGroup(xml: string, group: TextGroup, changes: readonly TextChange[]) {
  const texts = group.nodes.map((node) => node.text)
  const starts: number[] = []
  let total = 0
  for (const text of texts) {
    starts.push(total)
    total += text.length
  }

  let replaced = 0
  let missed = 0
  const ordered = [...changes].sort((left, right) => right.offset - left.offset)
  for (const change of ordered) {
    const current = texts.join('')
    if (current.slice(change.offset, change.offset + change.raw.length) !== change.raw) {
      missed += 1
      continue
    }
    const start = change.offset
    const end = start + change.raw.length
    let placed = false
    for (let index = 0; index < texts.length; index++) {
      const nodeStart = starts[index]
      const nodeEnd = nodeStart + texts[index].length
      if (nodeEnd <= start || nodeStart >= end) continue
      const from = Math.max(start, nodeStart) - nodeStart
      const to = Math.min(end, nodeEnd) - nodeStart
      texts[index] = texts[index].slice(0, from) + (placed ? '' : change.nextUrl) + texts[index].slice(to)
      placed = true
    }
    if (placed) replaced += 1
    else missed += 1
  }

  if (replaced === 0) return { xml, replaced, missed }

  let next = xml
  for (let index = group.nodes.length - 1; index >= 0; index--) {
    const node = group.nodes[index]
    if (texts[index] === node.text) continue
    let open = next.slice(node.openStart, node.openEnd)
    // Een spatie aan de rand valt weg als het bestand hem niet wil bewaren.
    if ((/^\s/.test(texts[index]) || /\s$/.test(texts[index])) && !/xml:space=/.test(open)) {
      open = open.replace(/>$/, ' xml:space="preserve">')
    }
    next = next.slice(0, node.openStart) + open + escapeXmlText(texts[index]) + next.slice(node.closeStart)
  }
  return { xml: next, replaced, missed }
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

/* Een koppeling staat één keer in het relatiebestand, ook als meerdere stukken
   tekst naar hetzelfde adres wijzen. Tekstvondsten blijven allemaal staan: die
   zijn per plek verschillend. */
function dedupeLinks(links: FoundLink[]) {
  const seen = new Set<string>()
  return links.filter((link) => {
    const key = link.kind === 'hyperlink' ? `hyperlink::${link.part}::${link.raw}` : link.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
