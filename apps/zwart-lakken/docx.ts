import JSZip from 'jszip'
import { cover, paint, type Range } from './paint'

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships'
const xmlNS = 'http://www.w3.org/XML/1998/namespace'
const xmlns = 'http://www.w3.org/2000/xmlns/'

type ZipWithComment = JSZip & { comment?: string | null }

type Piece = {
  node: Text
  start: number
  end: number
}

type Part = {
  path: string
  xml: string
  doc: Document
  pieces: Piece[]
}

export type DocxSource = {
  bytes: ArrayBuffer
  text: string
}

export async function loadDocx(buffer: ArrayBuffer): Promise<DocxSource> {
  const bytes = buffer.slice(0)
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch {
    throw fail('Kon dit Word-bestand niet openen.')
  }
  if (!zip.file('word/document.xml')) throw fail('Dit is geen Word-bestand.')
  const { text } = await assemble(zip)
  if (text.trim() === '') throw fail('Dit Word-bestand heeft geen tekst.')
  return { bytes, text }
}

export async function redactDocx(source: DocxSource, ranges: readonly Range[]) {
  const zip = await JSZip.loadAsync(source.bytes.slice(0), { checkCRC32: true })
  checkPackage(zip)
  const { text, parts } = await assemble(zip)
  if (text !== source.text) throw fail('Kon dit Word-bestand niet gelakt opslaan.')
  if (ranges.some(({ start, end }) => !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end)) throw fail('De selectie komt niet overeen met het Word-bestand.')
  const merged = cover(ranges)
  if (!merged.some(({ start, end }) => /\S/u.test(text.slice(start, end)))) throw fail('Selecteer eerst tekst in het Word-bestand.')
  const secrets = secretStrings(text, merged)
  let expected = ''
  let cursor = 0
  let changed = false
  for (const part of parts) {
    checkComplexFields(part, merged)
    checkBindings(part, merged)
    prepareSimpleFields(part, merged)
    await prepareLinks(zip, part, merged)
    for (const piece of part.pieces) {
      const raw = piece.node.data
      const local = localRanges(piece, merged)
      expected += text.slice(cursor, piece.start) + paint(raw, local).text
      cursor = piece.end
      if (!local.length) continue
      changed = true
      paintPiece(piece, local)
    }
    zip.file(part.path, serialize(part.doc, part.xml))
  }
  expected += text.slice(cursor)
  if (!changed) throw fail('De geselecteerde tekst kon niet worden teruggevonden in het Word-bestand.')
  // Do not change arbitrary custom XML: it can feed unrelated fields.
  // Remove matching ZIP comments instead of copying them to the new package.
  const archive = zip as ZipWithComment
  if (archive.comment && hasSecret(archive.comment, secrets)) archive.comment = ''
  for (const entry of Object.values(zip.files)) {
    if (entry.comment && hasSecret(entry.comment, secrets)) entry.comment = ''
  }
  await scrubProperties(zip, secrets)
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  // Re-open the exact bytes that will be downloaded.
  const reopened = await JSZip.loadAsync(bytes, { checkCRC32: true })
  const result = await assemble(reopened)
  if (result.text !== expected) throw fail('De controle van de gelakte tekst is mislukt. Er is geen Word-bestand opgeslagen.')
  await auditPackage(reopened, result.parts, secrets)
  return bytes
}

function checkPackage(zip: JSZip) {
  // Binary parts cannot be inspected as XML. Do not silently publish an
  // unaudited embedded object, image, macro or other binary payload.
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue
    if (!/\.(?:xml|rels)$/i.test(entry.name) || /(?:^|\/)(?:embeddings|activeX|vbaProject|media)(?:\/|\.|$)/i.test(entry.name)) {
      throw fail('Dit Word-bestand bevat afbeeldingen, macro’s of andere ingesloten gegevens die de app niet kan controleren. Verwijder deze onderdelen in een kopie voordat je lakt.')
    }
    if (entry.name.split('/').includes('..') || ('unsafeOriginalName' in entry && entry.unsafeOriginalName !== entry.name)) throw fail('Dit Word-bestand bevat een ongeldige bestandsnaam.')
  }
}

async function assemble(zip: JSZip) {
  let text = ''
  const parts: Part[] = []
  for (const path of listParts(zip)) {
    const xml = await zip.file(path)!.async('string')
    const doc = parseXml(xml)
    const collected = collect(doc)
    if (collected.text.replace(/\n+$/, '').trim() === '') continue
    if (text.length > 0) text += '\n'
    const base = text.length
    text += collected.text
    for (const piece of collected.pieces) {
      piece.start += base
      piece.end += base
    }
    parts.push({ path, xml, doc, pieces: collected.pieces })
  }
  const limit = parts.reduce((max, part) => {
    for (const piece of part.pieces) max = Math.max(max, piece.end)
    return max
  }, 0)
  let end = text.length
  while (end > limit && text[end - 1] === '\n') end -= 1
  return { text: text.slice(0, end), parts }
}

function listParts(zip: JSZip) {
  return Object.keys(zip.files)
    .filter((path) => !zip.files[path].dir && rank(path) >= 0)
    .sort((left, right) => rank(left) - rank(right) || left.localeCompare(right, 'en'))
}

function rank(path: string) {
  if (path === 'word/document.xml') return 0
  const header = /^word\/header(\d+)\.xml$/.exec(path)
  if (header) return 100 + Number(header[1])
  const footer = /^word\/footer(\d+)\.xml$/.exec(path)
  if (footer) return 200 + Number(footer[1])
  if (path === 'word/footnotes.xml') return 300
  if (path === 'word/endnotes.xml') return 400
  if (path === 'word/comments.xml') return 500
  if (path === 'word/glossary/document.xml') return 600
  return -1
}

function collect(doc: Document) {
  let text = ''
  const pieces: Piece[] = []
  walk(doc.documentElement)
  return { text, pieces }

  function walk(element: Element) {
    const local = element.localName
    const inWord = element.namespaceURI === word
    if (inWord && local === 'p') {
      for (const child of element.children) walk(child)
      text += '\n'
      return
    }
    if (inWord && local === 'tab' && element.parentElement?.localName === 'r') {
      text += '\t'
      return
    }
    if (inWord && (local === 'br' || local === 'cr') && element.parentElement?.localName === 'r') {
      text += '\n'
      return
    }
    if (inWord && (local === 't' || local === 'delText')) {
      const node = textNode(element)
      const start = text.length
      text += node.data
      pieces.push({ node, start, end: text.length })
      return
    }
    for (const child of element.children) walk(child)
  }
}

function textNode(element: Element) {
  const value = element.textContent ?? ''
  if ([...element.childNodes].some((child) => child.nodeType !== Node.TEXT_NODE && child.nodeType !== Node.CDATA_SECTION_NODE)) throw fail('Dit Word-bestand bevat een onverwachte tekststructuur.')
  element.textContent = value
  if (!element.firstChild) element.appendChild(element.ownerDocument.createTextNode(''))
  return element.firstChild as Text
}

function localRanges(piece: Piece, ranges: readonly Range[]) {
  return ranges.filter((range) => range.start < piece.end && range.end > piece.start)
    .map((range) => ({ start: Math.max(0, range.start - piece.start), end: Math.min(piece.end - piece.start, range.end - piece.start) }))
}

function hasSelection(pieces: readonly Piece[], ranges: readonly Range[]) {
  return pieces.some((piece) => localRanges(piece, ranges).length)
}

function fullySelected(pieces: readonly Piece[], ranges: readonly Range[]) {
  return pieces.every((piece) => {
    const raw = piece.node.data
    let cursor = 0
    for (const range of localRanges(piece, ranges)) {
      if (/\S/u.test(raw.slice(cursor, range.start))) return false
      cursor = range.end
    }
    return !/\S/u.test(raw.slice(cursor))
  })
}

function elements(doc: Document, local: string) {
  return [...doc.getElementsByTagNameNS(word, local)]
}

function unwrap(element: Element) {
  const parent = element.parentNode
  if (!parent) throw fail('Dit Word-bestand bevat een onverwachte structuur.')
  while (element.firstChild) parent.insertBefore(element.firstChild, element)
  element.remove()
}

function checkComplexFields(part: Part, ranges: readonly Range[]) {
  const byElement = new Map<Element | null, Piece>(part.pieces.map((piece) => [piece.node.parentElement, piece]))
  let depth = 0
  for (const element of [...part.doc.getElementsByTagName('*')]) {
    if (element.namespaceURI !== word) continue
    if (element.localName === 'fldChar') {
      const type = element.getAttributeNS(word, 'fldCharType')
      if (type === 'begin') depth++
      else if (type === 'end') depth--
      else if (type !== 'separate' || depth < 1) throw fail('Dit Word-bestand bevat een onvolledig veld.')
      if (depth < 0) throw fail('Dit Word-bestand bevat een onvolledig veld.')
    }
    const piece = byElement.get(element)
    if (depth && piece && localRanges(piece, ranges).length) throw fail('De selectie staat in een automatisch Word-veld. Zet dit veld eerst om naar gewone tekst en lak het opnieuw.')
  }
  if (depth !== 0) throw fail('Dit Word-bestand bevat een onvolledig veld.')
}

function checkBindings(part: Part, ranges: readonly Range[]) {
  for (const control of elements(part.doc, 'sdt')) {
    if (!control.getElementsByTagNameNS(word, 'dataBinding').length) continue
    if (hasSelection(part.pieces.filter((piece) => control.contains(piece.node)), ranges)) throw fail('De selectie staat in een gekoppeld Word-veld. Verwijder eerst de gegevenskoppeling.')
  }
}

function prepareSimpleFields(part: Part, ranges: readonly Range[]) {
  for (const field of elements(part.doc, 'fldSimple')) {
    const pieces = part.pieces.filter((piece) => field.contains(piece.node))
    if (!hasSelection(pieces, ranges)) continue
    if (!fullySelected(pieces, ranges)) throw fail('Selecteer het volledige automatische Word-veld of zet het om naar gewone tekst.')
    unwrap(field)
  }
}

function relationshipPath(path: string) {
  const slash = path.lastIndexOf('/')
  return path.slice(0, slash + 1) + '_rels/' + path.slice(slash + 1) + '.rels'
}

async function prepareLinks(zip: JSZip, part: Part, ranges: readonly Range[]) {
  const removed = new Set<string>()
  for (const link of elements(part.doc, 'hyperlink')) {
    const pieces = part.pieces.filter((piece) => link.contains(piece.node))
    if (!hasSelection(pieces, ranges)) continue
    if (!fullySelected(pieces, ranges)) throw fail('Selecteer de volledige hyperlink om ook het linkdoel te verwijderen.')
    const id = link.getAttributeNS(rel, 'id')
    if (id) removed.add(id)
    unwrap(link)
  }
  if (!removed.size) return
  const path = relationshipPath(part.path)
  const file = zip.file(path)
  if (!file) throw fail('De hyperlinkrelaties in dit Word-bestand zijn onvolledig.')
  const xml = await file.async('string')
  const doc = parseXml(xml)
  const relationships = [...doc.getElementsByTagNameNS(packageRel, 'Relationship')]
  const referenced = new Set<string>()
  for (const element of [...part.doc.getElementsByTagName('*')]) {
    for (const attribute of [...element.attributes]) {
      if (attribute.namespaceURI === rel) referenced.add(attribute.value)
    }
  }
  for (const id of removed) {
    const matching = relationships.filter((item) => item.getAttribute('Id') === id)
    if (matching.length !== 1 || matching[0].getAttribute('Type') !== rel + '/hyperlink') throw fail('De hyperlinkrelatie kan niet betrouwbaar worden verwijderd.')
    if (!referenced.has(id)) matching[0].remove()
    // A shared relationship must survive. If it contains selected information,
    // the audit rejects the export rather than breaking an unrelated link.
  }
  zip.file(path, serialize(doc, xml))
}

function paintPiece(piece: Piece, local: readonly Range[]) {
  const holder = piece.node.parentElement
  const run = holder?.parentElement
  if (!holder || !run || run.namespaceURI !== word || run.localName !== 'r' || !run.parentNode) throw fail('De tekst staat in een Word-structuur die niet veilig kan worden gelakt.')
  const raw = piece.node.data
  const props = direct(run, 'rPr')
  const parent = run.parentNode
  function newRun() {
    const clone = run!.cloneNode(false) as Element
    if (props) clone.appendChild(props.cloneNode(true))
    parent!.insertBefore(clone, run!)
    return clone
  }
  function appendText(value: string, masked: boolean) {
    if (!value) return
    const clone = newRun()
    const text = holder!.cloneNode(false) as Element
    text.setAttributeNS(xmlNS, 'xml:space', 'preserve')
    text.textContent = value
    clone.appendChild(text)
    if (masked) forceBlack(clone)
  }
  for (const child of [...run.childNodes]) {
    if (child === props || (child.nodeType === Node.TEXT_NODE && !child.nodeValue?.trim())) continue
    if (child !== holder) {
      // Preserve other run children (and their identity) in their original order.
      newRun().appendChild(child)
      continue
    }
    let cursor = 0
    for (const range of local) {
      appendText(raw.slice(cursor, range.start), false)
      appendText('█'.repeat(range.end - range.start), true)
      cursor = range.end
    }
    appendText(raw.slice(cursor), false)
  }
  run.remove()
}

function forceBlack(run: Element) {
  let props = direct(run, 'rPr')
  if (!props) {
    props = run.ownerDocument.createElementNS(word, 'w:rPr')
    run.insertBefore(props, run.firstChild)
  }
  // Never unhide text, including a selected fragment in a hidden run.
  for (const child of [...props.children]) {
    if (child.namespaceURI === word && child.localName === 'highlight') child.remove()
  }
  let color = direct(props, 'color')
  if (!color) {
    color = props.ownerDocument.createElementNS(word, 'w:color')
    props.appendChild(color)
  }
  for (const attr of [...color.attributes]) color.removeAttributeNode(attr)
  color.setAttributeNS(word, 'w:val', '000000')
}

function direct(parent: Element, local: string) {
  for (const child of parent.children) {
    if (child.namespaceURI === word && child.localName === local) return child
  }
  return null
}

function secretStrings(text: string, ranges: readonly Range[]) {
  const found: string[] = []
  for (const range of ranges) {
    const value = text.slice(range.start, range.end)
    for (const piece of value.split(/[\r\n\t]+/u)) if (piece.trim()) found.push(piece, piece.trim())
    if (value.trim()) found.push(value.trim())
  }
  return [...new Set(found)].sort((left, right) => right.length - left.length)
}

function normalize(value: string) {
  return value.normalize('NFC').replace(/\s+/gu, ' ')
}

function hasSecret(value: string, secrets: readonly string[]) {
  const variants = [value]
  // Relationship targets may contain percent-encoded text.
  for (let i = 0; i < 2; i++) {
    try {
      const decoded = decodeURIComponent(variants[variants.length - 1])
      if (decoded === variants[variants.length - 1]) break
      variants.push(decoded)
    } catch { break }
  }
  return variants.some((variant) => secrets.some((secret) => normalize(variant).includes(normalize(secret))))
}

function redactValue(value: string, secrets: readonly string[]) {
  let result = value
  for (const secret of secrets) result = result.replaceAll(secret, '█'.repeat(secret.length))
  return result
}

function isTextProperty(path: string, element: Element) {
  if (path === 'docProps/core.xml') return ['title', 'subject', 'creator', 'keywords', 'description', 'lastModifiedBy', 'category', 'contentStatus', 'identifier', 'language', 'version'].includes(element.localName)
  if (path === 'docProps/app.xml') return ['Company', 'Manager', 'Template', 'HyperlinkBase', 'Application', 'lpstr', 'lpwstr', 'bstr'].includes(element.localName)
  if (path === 'docProps/custom.xml') return ['lpstr', 'lpwstr', 'bstr'].includes(element.localName)
  return false
}

async function scrubProperties(zip: JSZip, secrets: readonly string[]) {
  for (const path of Object.keys(zip.files)) {
    if (zip.files[path].dir || !/^docProps\//.test(path)) continue
    const xml = await zip.file(path)!.async('string')
    const doc = parseXml(xml)
    let changed = false
    for (const element of [...doc.getElementsByTagName('*')]) {
      if (!isTextProperty(path, element)) continue
      for (const child of [...element.childNodes]) {
        if (child.nodeType !== Node.TEXT_NODE && child.nodeType !== Node.CDATA_SECTION_NODE) continue
        const node = child as CharacterData
        const next = redactValue(node.data, secrets)
        if (next !== node.data) { node.data = next; changed = true }
      }
    }
    if (changed) zip.file(path, serialize(doc, xml))
  }
}

async function auditPackage(zip: JSZip, parts: readonly Part[], secrets: readonly string[]) {
  checkPackage(zip)
  const archiveComment = (zip as ZipWithComment).comment
  if (archiveComment && hasSecret(archiveComment, secrets)) throw fail('Geselecteerde informatie staat nog in ZIP-commentaar. Er is geen Word-bestand opgeslagen.')
  const shown = new Map(parts.map((part) => [part.path, part]))
  for (const path of Object.keys(zip.files)) {
    if (zip.files[path].dir) continue
    const comment = zip.files[path].comment
    if (comment && hasSecret(comment, secrets)) throw fail('Geselecteerde informatie staat nog in ZIP-commentaar. Er is geen Word-bestand opgeslagen.')
    const part = shown.get(path)
    const doc = part?.doc ?? parseXml(await zip.file(path)!.async('string'))
    const visible = new Set<Node>(part?.pieces.map((piece) => piece.node) ?? [])
    const hidden: string[] = []
    const fields: string[] = []
    // A repeated value deliberately left visible in the UI is not rewritten.
    // The positions of all extracted text were checked against expected text.
    for (const element of [...doc.getElementsByTagName('*')]) {
      for (const attr of [...element.attributes]) {
        if (attr.namespaceURI === xmlns || attr.name === 'xmlns') continue
        if (hasSecret(attr.value, secrets)) throw fail('Geselecteerde informatie staat nog in een linkdoel, veld of documenteigenschap. Er is geen Word-bestand opgeslagen.')
      }
      for (const child of [...element.childNodes]) {
        if (visible.has(child)) continue
        if ([3, 4, 7, 8].includes(child.nodeType)) {
          const value = child.nodeValue ?? ''
          if (hasSecret(value, secrets)) throw fail('Geselecteerde informatie staat nog in verborgen documentgegevens. Er is geen Word-bestand opgeslagen.')
          if (value.trim()) hidden.push(value)
          if (element.namespaceURI === word && ['instrText', 'delInstrText'].includes(element.localName)) fields.push(value)
        }
      }
    }
    if (hasSecret(fields.join(''), secrets) || hasSecret(hidden.join(''), secrets)) throw fail('Geselecteerde informatie is verdeeld over verborgen documentgegevens. Er is geen Word-bestand opgeslagen.')
    for (const child of [...doc.childNodes]) {
      if ((child.nodeType === Node.COMMENT_NODE || child.nodeType === Node.PROCESSING_INSTRUCTION_NODE) && hasSecret(child.nodeValue ?? '', secrets)) throw fail('Geselecteerde informatie staat nog in verborgen documentgegevens. Er is geen Word-bestand opgeslagen.')
    }
    if (hasSecret(path, secrets)) throw fail('Geselecteerde informatie staat nog in een interne bestandsnaam. Er is geen Word-bestand opgeslagen.')
  }
}

function parseXml(xml: string) {
  if (/<!DOCTYPE/i.test(xml)) throw fail('Dit Word-bestand bevat een niet-ondersteunde XML-definitie.')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName === 'parsererror' || doc.getElementsByTagName('parsererror').length) throw fail('Kon dit Word-bestand niet lezen.')
  return doc
}

function serialize(doc: Document, original: string) {
  const body = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^?]*\?>\s*/, '')
  const declaration = original.match(/^<\?xml[^?]*\?>/)
  return `${declaration ? declaration[0] : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'}\n${body}`
}

function fail(message: string): never {
  const error = new Error(message)
  error.name = 'ReadError'
  throw error
}
