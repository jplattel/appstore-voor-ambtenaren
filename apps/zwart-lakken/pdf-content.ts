import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFDocument, type PDFObject, type PDFPage } from 'pdf-lib'

/**
 * Just enough PDF content-stream syntax to find and rewrite text operators.
 *
 * This is deliberately not a PDF parser: it covers the tokens that appear in a
 * page content stream and keeps the byte offsets of every token, so a change is
 * a splice in the original bytes and never a reprint of the whole stream.
 */

export type TokenKind =
  | 'space'
  | 'comment'
  | 'number'
  | 'string'
  | 'hex'
  | 'name'
  | 'arrayOpen'
  | 'arrayClose'
  | 'dictOpen'
  | 'dictClose'
  | 'braceOpen'
  | 'braceClose'
  | 'keyword'
  | 'inlineImage'

export type Token = {
  kind: TokenKind
  start: number
  end: number
  /** Decoded text for names, keywords and numbers. */
  value?: string
  /** Decoded bytes for strings and hex strings. */
  bytes?: Uint8Array
  /** Inner tokens of a grouped operand (array, dictionary or procedure). */
  items?: readonly Token[]
}

export type Operation = { name: string; keyword: Token; operands: readonly Token[] }

const whitespace = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20])
const delimiters = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25])
const escapes = new Map<number, number>([
  [0x6e, 0x0a],
  [0x72, 0x0d],
  [0x74, 0x09],
  [0x62, 0x08],
  [0x66, 0x0c],
  [0x28, 0x28],
  [0x29, 0x29],
  [0x5c, 0x5c],
])
const keywords = new Set(['true', 'false', 'null'])
const number = /^[+-]?(\d+(\.\d*)?|\.\d+)$/

export function contentFailed(message: string): never {
  const error = new Error(message)
  error.name = 'ContentError'
  throw error
}

export function tokenize(bytes: Uint8Array): Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < bytes.length) {
    const start = index
    const byte = bytes[index]
    if (whitespace.has(byte)) {
      while (index < bytes.length && whitespace.has(bytes[index])) index += 1
      tokens.push({ kind: 'space', start, end: index })
      continue
    }
    if (byte === 0x25) {
      while (index < bytes.length && bytes[index] !== 0x0a && bytes[index] !== 0x0d) index += 1
      tokens.push({ kind: 'comment', start, end: index })
      continue
    }
    if (byte === 0x28) {
      const read = literal(bytes, index)
      index = read.end
      tokens.push({ kind: 'string', start, end: index, bytes: read.value })
      continue
    }
    if (byte === 0x3c) {
      if (bytes[index + 1] === 0x3c) {
        index += 2
        tokens.push({ kind: 'dictOpen', start, end: index })
        continue
      }
      const read = hexadecimal(bytes, index)
      index = read.end
      tokens.push({ kind: 'hex', start, end: index, bytes: read.value })
      continue
    }
    if (byte === 0x3e) {
      if (bytes[index + 1] !== 0x3e) contentFailed('Een losse > in de paginastream.')
      index += 2
      tokens.push({ kind: 'dictClose', start, end: index })
      continue
    }
    if (byte === 0x5b || byte === 0x5d || byte === 0x7b || byte === 0x7d) {
      index += 1
      const kind = byte === 0x5b ? 'arrayOpen' : byte === 0x5d ? 'arrayClose' : byte === 0x7b ? 'braceOpen' : 'braceClose'
      tokens.push({ kind, start, end: index })
      continue
    }
    if (byte === 0x2f) {
      index += 1
      while (index < bytes.length && !whitespace.has(bytes[index]) && !delimiters.has(bytes[index])) index += 1
      tokens.push({ kind: 'name', start, end: index, value: name(bytes.subarray(start + 1, index)) })
      continue
    }
    if (byte === 0x29) contentFailed('Een losse ) in de paginastream.')
    const word = startsNumber(byte)
    index += 1
    while (index < bytes.length && !whitespace.has(bytes[index]) && !delimiters.has(bytes[index])) index += 1
    const text = latin1(bytes.subarray(start, index))
    if (word) {
      if (!number.test(text)) contentFailed(`Onleesbaar getal "${text}" in de paginastream.`)
      tokens.push({ kind: 'number', start, end: index, value: text })
      continue
    }
    if (text === 'BI') {
      index = skipInlineImage(bytes, index)
      tokens.push({ kind: 'inlineImage', start, end: index, value: 'BI' })
      continue
    }
    tokens.push({ kind: 'keyword', start, end: index, value: text })
  }
  return tokens
}

/**
 * Group tokens into operator calls. An array, dictionary or procedure is a
 * single operand, with its own tokens kept in `items` for callers that need to
 * rewrite inside one, such as a `TJ` array.
 */
export function operators(tokens: readonly Token[]): Operation[] {
  const result: Operation[] = []
  let operands: Token[] = []
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token.kind === 'space' || token.kind === 'comment') {
      index += 1
      continue
    }
    const close = closing(token.kind)
    if (close) {
      const items: Token[] = []
      let depth = 1
      let end = token.end
      index += 1
      while (index < tokens.length && depth > 0) {
        const inner = tokens[index]
        if (inner.kind === token.kind) depth += 1
        else if (inner.kind === close) depth -= 1
        if (depth > 0) items.push(inner)
        end = inner.end
        index += 1
      }
      if (depth !== 0) contentFailed('Een array of woordenboek in de paginastream wordt niet gesloten.')
      operands.push({ kind: token.kind, start: token.start, end, items })
      continue
    }
    if (token.kind === 'arrayClose' || token.kind === 'dictClose' || token.kind === 'braceClose') {
      contentFailed('Een array of woordenboek in de paginastream sluit te vroeg.')
    }
    if (token.kind === 'inlineImage') {
      result.push({ name: 'BI', keyword: token, operands })
      operands = []
      index += 1
      continue
    }
    if (token.kind === 'keyword' && !keywords.has(token.value ?? '')) {
      result.push({ name: token.value ?? '', keyword: token, operands })
      operands = []
      index += 1
      continue
    }
    operands.push(token)
    index += 1
  }
  if (operands.length) contentFailed('Operanden zonder operator aan het eind van de paginastream.')
  return result
}

/**
 * Indirect objects that nothing in the document points to any more.
 *
 * pdf-lib writes every indirect object it knows when saving, so an object
 * that is left behind after a content stream is replaced stays in the file.
 * Copying the finished pages into a clean document drops those objects; this
 * check proves the output contains none of them.
 */
export function unreferencedObjects(pdf: PDFDocument): PDFRef[] {
  const reachable = new Set<string>()
  const pending: PDFObject[] = []
  const visit = (value: PDFObject | undefined) => {
    if (!value) return
    if (value instanceof PDFRef) {
      const key = value.toString()
      if (reachable.has(key)) return
      reachable.add(key)
      const target = pdf.context.lookup(value)
      if (target) pending.push(target)
      return
    }
    if (value instanceof PDFDict) {
      for (const child of value.values()) visit(child)
      return
    }
    if (value instanceof PDFArray) {
      for (const child of value.asArray()) visit(child)
      return
    }
    if (value instanceof PDFStream) visit(value.dict)
  }
  const trailer = pdf.context.trailerInfo
  visit(trailer.Root)
  visit(trailer.Info)
  visit(trailer.Encrypt)
  visit(trailer.ID)
  while (pending.length > 0) visit(pending.pop())
  return pdf.context
    .enumerateIndirectObjects()
    .filter(([reference]) => !reachable.has(reference.toString()))
    .map(([reference]) => reference)
}

/** The decoded content streams of one page, joined as the PDF spec says. */
export function contentBytes(pdf: PDFDocument, pageIndex: number): Uint8Array {
  return join(readContent(pdf, pageIndex).flatMap((part, index) => index === 0 ? [part] : [new Uint8Array([0x0a]), part]))
}

/** The decoded content streams of one page, in order. */
export function readContent(pdf: PDFDocument, pageIndex: number): Uint8Array[] {
  const contents = pdf.getPage(pageIndex).node.Contents()
  if (!contents) contentFailed('Deze pagina heeft geen inhoud.')
  const parts = contents instanceof PDFArray ? contents.asArray() : [contents]
  return parts.map((part) => streamBytes(pdf, part))
}

/** Replace the content of one page with a single (Flate) stream. */
export function writeContent(pdf: PDFDocument, pageIndex: number, parts: readonly Uint8Array[]): void {
  writePageContent(pdf, pdf.getPage(pageIndex), parts)
}

export function writePageContent(pdf: PDFDocument, page: PDFPage, parts: readonly Uint8Array[]): void {
  const stream = pdf.context.flateStream(join(parts))
  page.node.set(PDFName.of('Contents'), pdf.context.register(stream))
}

export function streamBytes(pdf: PDFDocument, value: PDFObject | undefined) {
  const stream = pdf.context.lookup(value)
  if (!(stream instanceof PDFRawStream)) contentFailed('Deze paginastream kan niet worden gelezen.')
  try {
    return decodePDFRawStream(stream).decode()
  } catch {
    return contentFailed('Deze paginastream gebruikt een filter dat niet wordt ondersteund.')
  }
}

function join(parts: readonly Uint8Array[]) {
  let length = 0
  for (const part of parts) length += part.length
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

function closing(kind: TokenKind) {
  if (kind === 'arrayOpen') return 'arrayClose' as const
  if (kind === 'dictOpen') return 'dictClose' as const
  if (kind === 'braceOpen') return 'braceClose' as const
  return null
}

function startsNumber(byte: number) {
  return (byte >= 0x30 && byte <= 0x39) || byte === 0x2b || byte === 0x2d || byte === 0x2e
}

function literal(bytes: Uint8Array, start: number) {
  const value: number[] = []
  let depth = 0
  let index = start + 1
  while (index < bytes.length) {
    const byte = bytes[index]
    if (byte === 0x5c) {
      index += 1
      if (index >= bytes.length) contentFailed('Een string in de paginastream eindigt in een escape.')
      const next = bytes[index]
      const simple = escapes.get(next)
      if (simple !== undefined) {
        value.push(simple)
        index += 1
        continue
      }
      if (next === 0x0a || next === 0x0d) {
        index += 1
        if (next === 0x0d && bytes[index] === 0x0a) index += 1
        continue
      }
      if (next >= 0x30 && next <= 0x37) {
        let code = 0
        let digits = 0
        while (digits < 3 && index < bytes.length && bytes[index] >= 0x30 && bytes[index] <= 0x37) {
          code = code * 8 + (bytes[index] - 0x30)
          index += 1
          digits += 1
        }
        value.push(code & 0xff)
        continue
      }
      value.push(next)
      index += 1
      continue
    }
    if (byte === 0x28) {
      depth += 1
      value.push(byte)
      index += 1
      continue
    }
    if (byte === 0x29) {
      index += 1
      if (depth === 0) return { value: Uint8Array.from(value), end: index }
      depth -= 1
      value.push(byte)
      continue
    }
    value.push(byte)
    index += 1
  }
  return contentFailed('Een string in de paginastream wordt niet gesloten.')
}

function hexadecimal(bytes: Uint8Array, start: number) {
  const value: number[] = []
  let index = start + 1
  let high = -1
  while (index < bytes.length) {
    const byte = bytes[index]
    if (byte === 0x3e) {
      index += 1
      if (high >= 0) value.push(high * 16)
      return { value: Uint8Array.from(value), end: index }
    }
    const digit = hexDigit(byte)
    if (digit >= 0) {
      if (high < 0) high = digit
      else {
        value.push(high * 16 + digit)
        high = -1
      }
      index += 1
      continue
    }
    if (!whitespace.has(byte)) contentFailed('Een hex-string in de paginastream bevat een ongeldig teken.')
    index += 1
  }
  return contentFailed('Een hex-string in de paginastream wordt niet gesloten.')
}

function hexDigit(byte: number) {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10
  return -1
}

function name(bytes: Uint8Array) {
  let value = ''
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] === 0x23 && index + 2 < bytes.length) {
      const high = hexDigit(bytes[index + 1])
      const low = hexDigit(bytes[index + 2])
      if (high >= 0 && low >= 0) {
        value += String.fromCharCode(high * 16 + low)
        index += 2
        continue
      }
    }
    value += String.fromCharCode(bytes[index])
  }
  return value
}

/**
 * An inline image is opaque: its binary payload may contain anything, including
 * something that looks like the closing EI. Per the specification the image data
 * starts after `ID` and ends at the first `EI` between whitespace.
 */
function skipInlineImage(bytes: Uint8Array, start: number) {
  let index = start
  let data = -1
  while (index + 1 < bytes.length) {
    if (bytes[index] === 0x49 && bytes[index + 1] === 0x44 && whitespace.has(bytes[index - 1] ?? 0x20) && whitespace.has(bytes[index + 2] ?? 0x20)) {
      data = index + 2
      break
    }
    index += 1
  }
  if (data < 0) contentFailed('Een inline afbeelding in de paginastream heeft geen ID.')
  index = data
  while (index + 1 < bytes.length) {
    if (bytes[index] === 0x45 && bytes[index + 1] === 0x49 && whitespace.has(bytes[index - 1] ?? 0x20) && whitespace.has(bytes[index + 2] ?? 0x20)) return index + 2
    index += 1
  }
  return contentFailed('Een inline afbeelding in de paginastream wordt niet gesloten.')
}

function latin1(bytes: Uint8Array) {
  let value = ''
  for (const byte of bytes) value += String.fromCharCode(byte)
  return value
}
