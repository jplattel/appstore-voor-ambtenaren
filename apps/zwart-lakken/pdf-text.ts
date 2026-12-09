import { PDFArray, PDFDict, PDFName, PDFNumber, type PDFDocument, type PDFObject } from 'pdf-lib'
import { contentBytes, contentFailed, operators, streamBytes, tokenize, type Operation, type Token } from './pdf-content.ts'

/**
 * A small PDF text engine: font widths, character maps and the text state
 * machine, enough to know where every glyph of a page sits in user space.
 *
 * It is deliberately independent of PDF.js. Stage 3 compares the two; when they
 * disagree the page is painted instead of rewritten.
 */

export type Matrix = [number, number, number, number, number, number]

const identity: Matrix = [1, 0, 0, 1, 0, 0]

/** Apply `n` first and then `m`, as PDF.js' Util.transform does. */
function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

function apply(matrix: Matrix, x: number, y: number) {
  return { x: matrix[0] * x + matrix[2] * y + matrix[4], y: matrix[1] * x + matrix[3] * y + matrix[5] }
}

export type LoadedFont = {
  name: string
  /** Bytes per character code: 1 for simple fonts, 2 for Identity-H. */
  codes: 1 | 2
  vertical: boolean
  /** False when the font has no width table; the page cannot be rewritten. */
  complete: boolean
  widthOf(code: number): number
  textOf(code: number): string
}

export type PlacedGlyph = {
  index: number
  font: string
  code: number
  text: string
  /** Baseline origin in user space, rise included. */
  x: number
  y: number
  /** Visual advance of the glyph in user space, without character or word spacing. */
  width: number
  /** Distance to the next glyph along the baseline, spacing included. */
  advance: number
  size: number
  hScale: number
  /** The text matrix as it applies to the page, before the font size. */
  matrix: Matrix
  /** Index of the string token this code came from. */
  token: number
  /** Byte offset of the code inside that token. */
  byte: number
  /** Bytes per code of the font this glyph was drawn with. */
  codes: 1 | 2
}

export type PageText = {
  glyphs: PlacedGlyph[]
  text: string
  /** The joined content stream, its tokens and its operators. */
  bytes: Uint8Array
  tokens: Token[]
  operations: Operation[]
  /** Reasons this page may not be rewritten; painting it is still safe. */
  blockers: string[]
}

export function readPageText(pdf: PDFDocument, pageIndex: number): PageText {
  const page = pdf.getPage(pageIndex)
  const resources = page.node.Resources()
  const fontResources = dictOf(pdf, resources, 'Font')
  const fonts = new Map<string, LoadedFont>()
  const glyphs: PlacedGlyph[] = []
  const blockers = new Set<string>()
  let text = ''

  let ctm: Matrix = identity
  const stack: Matrix[] = []
  let tm: Matrix = identity
  let tlm: Matrix = identity
  let font: LoadedFont | null = null
  let size = 0
  let charSpacing = 0
  let wordSpacing = 0
  let hScale = 1
  let leading = 0
  let rise = 0

  const bytes = contentBytes(pdf, pageIndex)
  const tokens = tokenize(bytes)
  const operations = operators(tokens)
  const tokenIndex = new Map<Token, number>()
  for (const [index, token] of tokens.entries()) tokenIndex.set(token, index)

  for (const operation of operations) {
    switch (operation.name) {
      case 'q':
        stack.push(ctm)
        break
      case 'Q':
        ctm = stack.pop() ?? identity
        break
      case 'cm':
        ctm = multiply(ctm, matrixOf(operation))
        break
      case 'BT':
        tm = identity
        tlm = identity
        break
      case 'Tf': {
        const name = nameOf(operation, 0)
        font = fonts.get(name) ?? loadFont(pdf, name, fontDictionary(pdf, fontResources, name))
        fonts.set(name, font)
        if (!font.complete) blockers.add('font-without-widths')
        size = number(operation, 1)
        break
      }
      case 'Td':
      case 'TD': {
        const x = number(operation, 0)
        const y = number(operation, 1)
        if (operation.name === 'TD') leading = -y
        tlm = multiply(tlm, [1, 0, 0, 1, x, y])
        tm = tlm
        break
      }
      case 'Tm':
        tm = matrixOf(operation)
        tlm = tm
        break
      case 'T*':
        tlm = multiply(tlm, [1, 0, 0, 1, 0, -leading])
        tm = tlm
        break
      case 'TL':
        leading = number(operation, 0)
        break
      case 'Tc':
        charSpacing = number(operation, 0)
        break
      case 'Tw':
        wordSpacing = number(operation, 0)
        break
      case 'Tz':
        hScale = number(operation, 0) / 100
        break
      case 'Ts':
        rise = number(operation, 0)
        break
      case 'Tj':
        showToken(operation.operands[0])
        break
      case 'TJ':
        showArray(operation)
        break
      case "'":
        nextLine()
        showToken(operation.operands[0])
        break
      case '"':
        wordSpacing = number(operation, 0)
        charSpacing = number(operation, 1)
        nextLine()
        showToken(operation.operands[2])
        break
      case 'Do':
        if (formXObject(pdf, resources, nameOf(operation, 0))) blockers.add('form-xobject')
        break
      case 'BDC':
      case 'BMC':
        if (operation.operands.some((operand) => dictionaryHas(operand, 'ActualText'))) blockers.add('actual-text')
        break
      default:
        break
    }
  }

  return { glyphs, text, bytes, tokens, operations, blockers: [...blockers] }

  function nextLine() {
    tlm = multiply(tlm, [1, 0, 0, 1, 0, -leading])
    tm = tlm
  }

  function showArray(operation: Operation) {
    const items = operation.operands[0]?.items ?? []
    for (const item of items) {
      if (item.kind === 'number') {
        const adjust = -(Number(item.value) / 1000) * size * hScale
        if (!Number.isFinite(adjust)) contentFailed('Onleesbare TJ-aanpassing in de paginastroom.')
        tm = [tm[0], tm[1], tm[2], tm[3], tm[4] + tm[0] * adjust, tm[5] + tm[1] * adjust]
        continue
      }
      if (item.kind === 'string' || item.kind === 'hex') showToken(item)
    }
  }

  function showToken(token: Token | undefined) {
    if (!token || (token.kind !== 'string' && token.kind !== 'hex')) contentFailed('Onleesbare tekst in de paginastroom.')
    const index = tokenIndex.get(token)
    if (index === undefined) contentFailed('Onbekende tekst in de paginastroom.')
    show(token.bytes ?? new Uint8Array(), index)
  }

  function show(data: Uint8Array, token: number) {
    if (!font) contentFailed('Tekst zonder lettertype in de paginastroom.')
    for (let offset = 0; offset < data.length; offset += font.codes) {
      if (offset + font.codes > data.length) contentFailed('Een tekencode in de paginastroom is onvolledig.')
      const code = font.codes === 2 ? (data[offset] << 8) | data[offset + 1] : data[offset]
      const width = font.widthOf(code)
      const spacing = charSpacing + (font.codes === 1 && code === 0x20 ? wordSpacing : 0)
      const advance = (width / 1000) * size * hScale + spacing * hScale
      const matrix = multiply(ctm, tm)
      const origin = apply(matrix, 0, rise)
      const value = font.textOf(code)
      glyphs.push({
        index: glyphs.length,
        font: font.name,
        code,
        text: value,
        x: origin.x,
        y: origin.y,
        width: (width / 1000) * size * hScale * Math.hypot(matrix[0], matrix[1]),
        advance,
        size,
        hScale,
        matrix,
        token,
        byte: offset,
        codes: font.codes,
      })
      text += value
      tm = [tm[0], tm[1], tm[2], tm[3], tm[4] + tm[0] * advance, tm[5] + tm[1] * advance]
    }
  }
}

/** A character code outside every mapped range means a broken font. */
export function loadFont(pdf: PDFDocument, name: string, dict: PDFDict): LoadedFont {
  const subtype = nameOf2(dict, 'Subtype')
  if (subtype === 'Type0') return cidFont(pdf, name, dict)
  if (subtype === 'Type1' || subtype === 'TrueType' || subtype === 'MMType1') return simpleFont(pdf, name, dict)
  return contentFailed(`Lettertype ${name} (${subtype ?? 'onbekend'}) wordt niet ondersteund.`)
}

function cidFont(pdf: PDFDocument, name: string, dict: PDFDict): LoadedFont {
  const encoding = nameOf2(dict, 'Encoding')
  if (encoding !== 'Identity-H' && encoding !== 'Identity-V') contentFailed(`Lettertype ${name} gebruikt een CMap die niet wordt ondersteund.`)
  const descendants = arrayOf(pdf, dict, 'DescendantFonts')
  const descendant = descendants ? dictAt(pdf, descendants, 0) : null
  if (!descendant) contentFailed(`Lettertype ${name} heeft geen CID-omschrijving.`)
  const defaultWidth = numberOf2(pdf, descendant, 'DW') ?? 1000
  const widths = cidWidths(pdf, arrayOf(pdf, descendant, 'W'))
  const map = toUnicode(pdf, dict)
  if (!map) contentFailed(`Lettertype ${name} heeft geen teken-mapping (/ToUnicode).`)
  return {
    name,
    codes: 2,
    vertical: encoding === 'Identity-V',
    complete: widths.size > 0,
    widthOf: (code) => widths.get(code) ?? defaultWidth,
    textOf: (code) => map.get(code) ?? '',
  }
}

function simpleFont(pdf: PDFDocument, name: string, dict: PDFDict): LoadedFont {
  const first = numberOf2(pdf, dict, 'FirstChar') ?? 0
  const widths = arrayOf(pdf, dict, 'Widths')
  const descriptor = dictOf(pdf, dict, 'FontDescriptor')
  const missing = descriptor ? numberOf2(pdf, descriptor, 'MissingWidth') ?? 0 : 0
  const map = toUnicode(pdf, dict)
  const encoding = map ? null : winAnsi(pdf, dict)
  if (!map && !encoding) contentFailed(`Lettertype ${name} heeft geen teken-mapping die wordt ondersteund.`)
  return {
    name,
    codes: 1,
    vertical: false,
    // The standard 14 fonts may rely on the viewer's built-in widths, which we
    // do not carry; such a page is painted instead of rewritten.
    complete: widths !== null && widths.size() > 0,
    widthOf: (code) => (widths ? numberOfAt(pdf, widths, code - first) ?? missing : missing),
    textOf: (code) => map?.get(code) ?? encoding?.(code) ?? '',
  }
}

/** Only WinAnsi is supported: other encodings need glyph name tables. */
function winAnsi(pdf: PDFDocument, dict: PDFDict) {
  let encoding = nameOf2(dict, 'Encoding')
  if (encoding === null) return null
  if (encoding === null && dict.get(PDFName.of('Encoding'))) return null
  const value = dict.get(PDFName.of('Encoding'))
  const resolved = value ? pdf.context.lookup(value) : undefined
  if (resolved instanceof PDFDict) {
    if (resolved.get(PDFName.of('Differences'))) return null
    const base = resolved.get(PDFName.of('BaseEncoding'))
    encoding = base ? base.toString().replace(/^\//, '') : null
  }
  if (encoding !== 'WinAnsiEncoding') return null
  return (code: number) => winAnsiTable.get(code) ?? String.fromCodePoint(code)
}

const winAnsiTable = new Map<number, string>([
  [0x80, '\u20ac'], [0x82, '\u201a'], [0x83, '\u0192'], [0x84, '\u201e'], [0x85, '\u2026'],
  [0x86, '\u2020'], [0x87, '\u2021'], [0x88, '\u02c6'], [0x89, '\u2030'], [0x8a, '\u0160'],
  [0x8b, '\u2039'], [0x8c, '\u0152'], [0x8e, '\u017d'], [0x91, '\u2018'], [0x92, '\u2019'],
  [0x93, '\u201c'], [0x94, '\u201d'], [0x95, '\u2022'], [0x96, '\u2013'], [0x97, '\u2014'],
  [0x98, '\u02dc'], [0x99, '\u2122'], [0x9a, '\u0161'], [0x9b, '\u203a'], [0x9c, '\u0153'],
  [0x9e, '\u017e'], [0x9f, '\u0178'],
])

/** `/W [ c [w…] cFirst cLast w ]` */
function cidWidths(pdf: PDFDocument, array: PDFArray | null) {
  const widths = new Map<number, number>()
  if (!array) return widths
  let index = 0
  while (index < array.size()) {
    const first = numberOfAt(pdf, array, index)
    if (first === null) contentFailed('Onleesbare /W in een CID-lettertype.')
    const next = resolve(pdf, array.get(index + 1))
    if (next instanceof PDFArray) {
      for (let offset = 0; offset < next.size(); offset += 1) {
        const width = numberOfAt(pdf, next, offset)
        if (width === null) contentFailed('Onleesbare /W in een CID-lettertype.')
        widths.set(first + offset, width)
      }
      index += 2
      continue
    }
    const last = numberOfAt(pdf, array, index + 1)
    const width = numberOfAt(pdf, array, index + 2)
    if (last === null || width === null) contentFailed('Onleesbare /W in een CID-lettertype.')
    for (let code = first; code <= last && code - first < 65536; code += 1) widths.set(code, width)
    index += 3
  }
  return widths
}

/** `/ToUnicode` with beginbfchar/beginbfrange, read through our own tokenizer. */
function toUnicode(pdf: PDFDocument, dict: PDFDict) {
  const value = dict.get(PDFName.of('ToUnicode'))
  if (!value) return null
  const bytes = streamBytes(pdf, value)
  const tokens = tokenize(bytes).filter((token) => token.kind !== 'space' && token.kind !== 'comment')
  const map = new Map<number, string>()
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token.kind !== 'keyword') {
      index += 1
      continue
    }
    if (token.value === 'beginbfchar') {
      index += 1
      while (index < tokens.length && !isKeyword(tokens[index], 'endbfchar')) {
        const source = code(tokens[index])
        const target = text(tokens[index + 1])
        if (source === null || target === null) contentFailed('Onleesbare /ToUnicode-tabel.')
        map.set(source, target)
        index += 2
      }
      index += 1
      continue
    }
    if (token.value === 'beginbfrange') {
      index += 1
      while (index < tokens.length && !isKeyword(tokens[index], 'endbfrange')) {
        const low = code(tokens[index])
        const high = code(tokens[index + 1])
        const destination = tokens[index + 2]
        if (low === null || high === null || !destination) contentFailed('Onleesbare /ToUnicode-tabel.')
        if (destination.kind === 'arrayOpen') {
          const values = destination.items ?? []
          for (let offset = 0; offset <= high - low; offset += 1) {
            const value = text(values[offset])
            if (value !== null) map.set(low + offset, value)
          }
          index += 3
          continue
        }
        const base = text(destination)
        if (base === null) contentFailed('Onleesbare /ToUnicode-tabel.')
        for (let offset = 0; low + offset <= high; offset += 1) map.set(low + offset, shift(base, offset))
        index += 3
      }
      index += 1
      continue
    }
    index += 1
  }
  return map
}

function shift(value: string, offset: number) {
  if (!value) return value
  const units = [...value].map((character) => character.codePointAt(0) ?? 0)
  units[units.length - 1] += offset
  return units.map((unit) => String.fromCodePoint(unit)).join('')
}

function isKeyword(token: Token | undefined, value: string) {
  return token?.kind === 'keyword' && token.value === value
}

function code(token: Token | undefined) {
  if (!token || (token.kind !== 'hex' && token.kind !== 'string') || !token.bytes?.length) return null
  return token.bytes.reduce((total, byte) => total * 256 + byte, 0)
}

/** A bfchar/bfrange target is UTF-16BE, so it can hold more than one character. */
function text(token: Token | undefined) {
  if (!token || (token.kind !== 'hex' && token.kind !== 'string') || !token.bytes) return null
  let value = ''
  for (let index = 0; index + 1 < token.bytes.length; index += 2) {
    value += String.fromCharCode((token.bytes[index] << 8) | token.bytes[index + 1])
  }
  if (token.bytes.length % 2) value += String.fromCharCode(token.bytes[token.bytes.length - 1])
  return value
}

function resolve(pdf: PDFDocument, value: PDFObject | undefined) {
  return value ? pdf.context.lookup(value) : undefined
}

function dictOf(pdf: PDFDocument, dict: PDFDict | undefined, key: string) {
  const value = dict?.get(PDFName.of(key))
  const resolved = resolve(pdf, value)
  return resolved instanceof PDFDict ? resolved : null
}

function arrayOf(pdf: PDFDocument, dict: PDFDict | undefined, key: string) {
  const value = dict?.get(PDFName.of(key))
  const resolved = resolve(pdf, value)
  return resolved instanceof PDFArray ? resolved : null
}

function dictAt(pdf: PDFDocument, array: PDFArray, index: number) {
  const resolved = resolve(pdf, array.get(index))
  return resolved instanceof PDFDict ? resolved : null
}

function nameOf2(dict: PDFDict, key: string) {
  const value = dict.get(PDFName.of(key))
  return value ? value.toString().replace(/^\//, '') : null
}

function numberOf2(pdf: PDFDocument, dict: PDFDict, key: string) {
  const resolved = resolve(pdf, dict.get(PDFName.of(key)))
  return resolved instanceof PDFNumber ? resolved.asNumber() : null
}

function numberOfAt(pdf: PDFDocument, array: PDFArray, index: number) {
  if (index < 0 || index >= array.size()) return null
  const resolved = resolve(pdf, array.get(index))
  return resolved instanceof PDFNumber ? resolved.asNumber() : null
}

function matrixOf(operation: Operation): Matrix {
  return [number(operation, 0), number(operation, 1), number(operation, 2), number(operation, 3), number(operation, 4), number(operation, 5)]
}

function number(operation: Operation, index: number) {
  const operand = operation.operands[index]
  const value = operand?.kind === 'number' ? Number(operand.value) : Number.NaN
  if (!Number.isFinite(value)) contentFailed(`Onleesbare operand voor ${operation.name} in de paginastroom.`)
  return value
}

function nameOf(operation: Operation, index: number) {
  const operand = operation.operands[index]
  if (operand?.kind !== 'name' || !operand.value) contentFailed(`Onleesbare naam voor ${operation.name} in de paginastroom.`)
  return operand.value
}

function fontDictionary(pdf: PDFDocument, fonts: PDFDict | null, name: string) {
  const dict = fonts ? dictOf(pdf, fonts, name) : null
  if (!dict) contentFailed(`Lettertype ${name} staat niet in de bronnen van deze pagina.`)
  return dict
}

function formXObject(pdf: PDFDocument, resources: PDFDict | undefined, name: string) {
  const dict = dictOf(pdf, resources, 'XObject')
  const entry = dict ? dictOf(pdf, dict, name) : null
  return entry !== null && nameOf2(entry, 'Subtype') === 'Form'
}

function dictionaryHas(operand: Token, key: string) {
  if (operand.kind !== 'dictOpen') return false
  return (operand.items ?? []).some((token) => token.kind === 'name' && token.value === key)
}
