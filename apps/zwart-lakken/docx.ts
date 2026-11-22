import JSZip from 'jszip'
import { cover, type Range } from './paint'

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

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
  const zip = await JSZip.loadAsync(source.bytes.slice(0))
  const { text, parts } = await assemble(zip)
  if (text !== source.text) throw fail('Kon dit Word-bestand niet gelakt opslaan.')
  for (const part of parts) {
    paintPieces(part.pieces, ranges)
    zip.file(part.path, serialize(part.doc, part.xml))
  }
  await scrubLoose(zip, secretStrings(text, ranges))
  return zip.generateAsync({ type: 'uint8array' })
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
  let node: Text | null = null
  for (const child of [...element.childNodes]) {
    if (child.nodeType !== Node.TEXT_NODE) continue
    if (!node) node = child as Text
    else child.remove()
  }
  if (!node) {
    node = element.ownerDocument.createTextNode(value)
    element.appendChild(node)
    return node
  }
  node.data = value
  return node
}

function paintPieces(pieces: readonly Piece[], ranges: readonly Range[]) {
  const merged = cover(ranges)
  for (const piece of pieces) {
    const raw = piece.node.data
    let next = ''
    let cursor = 0
    let changed = false
    for (const range of merged) {
      if (range.end <= piece.start || range.start >= piece.end) continue
      const start = Math.max(range.start, piece.start) - piece.start
      const end = Math.min(range.end, piece.end) - piece.start
      if (end <= start) continue
      next += raw.slice(cursor, start)
      next += '█'.repeat(end - start)
      cursor = end
      changed = true
    }
    if (!changed) continue
    piece.node.data = `${next}${raw.slice(cursor)}`
    forceBlack(piece.node)
  }
}

function forceBlack(node: Text) {
  const holder = node.parentElement
  const run = holder?.parentElement
  if (!holder || !run || run.namespaceURI !== word || run.localName !== 'r') return
  let props = direct(run, 'rPr')
  if (!props) {
    props = run.ownerDocument.createElementNS(word, 'w:rPr')
    run.insertBefore(props, run.firstChild)
  }
  for (const name of ['vanish', 'webHidden', 'highlight']) {
    for (const child of [...props.children]) {
      if (child.namespaceURI === word && child.localName === name) child.remove()
    }
  }
  let color = direct(props, 'color')
  if (!color) {
    color = props.ownerDocument.createElementNS(word, 'w:color')
    props.appendChild(color)
  }
  for (const attr of [...color.attributes]) color.removeAttribute(attr.name)
  color.setAttribute('w:val', '000000')
}

function direct(parent: Element, local: string) {
  for (const child of parent.children) {
    if (child.namespaceURI === word && child.localName === local) return child
  }
  return null
}

function secretStrings(text: string, ranges: readonly Range[]) {
  const found: string[] = []
  for (const range of cover(ranges)) {
    const value = text.slice(Math.max(0, range.start), Math.min(text.length, range.end))
    if (value.includes('\n') || value.includes('\t') || value.trim().length < 3) continue
    found.push(value)
  }
  found.sort((left, right) => right.length - left.length)
  return [...new Set(found)]
}

async function scrubLoose(zip: JSZip, secrets: readonly string[]) {
  if (secrets.length === 0) return
  const paths = Object.keys(zip.files).filter((path) => !zip.files[path].dir && loose(path))
  for (const path of paths) {
    const xml = await zip.file(path)!.async('string')
    const next = secrets.reduce((current, secret) => {
      const whole = secret.length < 8 && !/[@\d]/.test(secret)
      return whole ? current.replaceAll(`>${escapeXml(secret)}<`, `>${'█'.repeat(secret.length)}<`) : replaceInText(current, secret)
    }, xml)
    if (next !== xml) zip.file(path, next)
  }
}

function loose(path: string) {
  return /^customXml\/item\d+\.xml$/.test(path) || /^word\/charts\/chart\d+\.xml$/.test(path) || /^word\/diagrams\/data\d+\.xml$/.test(path)
}

function replaceInText(xml: string, secret: string) {
  const needle = escapeXml(secret)
  if (!xml.includes(needle)) return xml
  const blocks = '█'.repeat(secret.length)
  let result = ''
  let from = 0
  while (from < xml.length) {
    const at = xml.indexOf(needle, from)
    if (at < 0) return result + xml.slice(from)
    const open = xml.lastIndexOf('<', at)
    const close = xml.lastIndexOf('>', at)
    result += xml.slice(from, at)
    result += close > open ? blocks : needle
    from = at + needle.length
  }
  return result
}

function escapeXml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function parseXml(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName === 'parsererror') throw fail('Kon dit Word-bestand niet lezen.')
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
