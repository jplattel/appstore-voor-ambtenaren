import { contentFailed, tokenize, type Operation, type Token } from './pdf-content.ts'
import { textUnits, type TextRun } from './pdf-glyphs.ts'
import type { PageText, PlacedGlyph } from './pdf-text.ts'
import type { Range } from './paint'

/**
 * Cut the selected glyphs out of a page's content stream and put a black
 * rectangle where they were. The page itself stays intact: fonts, images,
 * vector art, links and the text layer of everything that was not selected.
 *
 * Everything here fails with a ContentError when it cannot be certain. The
 * caller paints that page instead, which is safe but loses its text layer.
 */

export type Bar = { x: number; y: number; width: number; height: number }

export type Redaction = {
  /** The new content stream for the page. */
  content: Uint8Array
  bars: Bar[]
  /** The text that must be left after the export, for verification. */
  text: string
  /** Indices of the glyphs that were removed. */
  removed: readonly number[]
}

const whitespace = /\s/u

export function redactPageText(page: PageText, runs: readonly TextRun[], ranges: readonly Range[]): Redaction {
  if (page.blockers.length) contentFailed('Deze pagina kan niet worden herschreven: ' + page.blockers.join(', ') + '.')
  const units = alignedUnits(runs, ranges)
  const selected = new Set<number>()
  let position = 0
  for (const glyph of page.glyphs) {
    for (let index = 0; index < glyph.text.length; index += 1) {
      const character = glyph.text[index]
      if (whitespace.test(character)) continue
      const unit = units[position]
      if (!unit) contentFailed('De tekst van deze pagina loopt niet gelijk met de selectie.')
      if (unit.value !== character) contentFailed('De tekst van deze pagina loopt niet gelijk met de selectie.')
      if (unit.selected) selected.add(glyph.index)
      position += 1
    }
  }
  if (position !== units.length) contentFailed('De selectie valt niet samen met de tekst van deze pagina.')
  if (!selected.size) contentFailed('Geen enkele glyph van deze pagina valt binnen de selectie.')

  const glyphs = page.glyphs.filter((glyph) => selected.has(glyph.index))
  const operations = operationsByToken(page)
  const byToken = new Map<number, PlacedGlyph[]>()
  for (const glyph of glyphs) {
    checkGlyph(glyph)
    const list = byToken.get(glyph.token) ?? []
    list.push(glyph)
    byToken.set(glyph.token, list)
  }

  const edits: { start: number; end: number; text: string }[] = [{ start: 0, end: 0, text: 'q\n' }]
  for (const [index, marked] of byToken) {
    const token = page.tokens[index]
    const operation = token ? operations.get(token) : undefined
    if (!token || !operation) contentFailed('De tekst van deze pagina is niet meer te vinden in de paginastroom.')
    const segments = split(token, marked)
    if (operation.name === 'TJ') {
      edits.push({ start: token.start, end: token.end, text: segments })
      continue
    }
    if (operation.name !== 'Tj' && operation.name !== "'") contentFailed('Deze tekst staat in een operator die niet wordt herschreven.')
    edits.push({ start: token.start, end: token.end, text: '[' + segments + ']' })
    // De ' operator doet ook T*, en die moet vóór de array staan: een array is
    // een operand en zou anders door T* worden opgegeten.
    if (operation.name === "'") edits.push({ start: token.start, end: token.start, text: 'T* ' })
    edits.push({ start: operation.keyword.start, end: operation.keyword.end, text: 'TJ' })
  }

  const bars = barsOf(glyphs)
  const drawn = bars.map((bar) => `${number(bar.x)} ${number(bar.y)} ${number(bar.width)} ${number(bar.height)} re`).join('\n')
  edits.push({ start: page.bytes.length, end: page.bytes.length, text: `\nQ\nq\n0 0 0 rg\n${drawn}\nf\nQ\n` })
  const content = splice(page.bytes, edits)
  // Een kapotte stream mag nooit worden opgeslagen.
  try {
    tokenize(content)
  } catch {
    contentFailed('De herschreven paginastroom is niet leesbaar.')
  }
  const text = page.glyphs.filter((glyph) => !selected.has(glyph.index)).map((glyph) => glyph.text).join('')
  return { content, bars, text, removed: glyphs.map((glyph) => glyph.index) }
}

function alignedUnits(runs: readonly TextRun[], ranges: readonly Range[]) {
  try {
    return textUnits(runs, ranges)
  } catch {
    return contentFailed('De selectie is niet om te zetten naar tekens op deze pagina.')
  }
}

function operationsByToken(page: PageText) {
  const map = new Map<Token, Operation>()
  for (const operation of page.operations) {
    for (const operand of operation.operands) {
      map.set(operand, operation)
      for (const inner of operand.items ?? []) map.set(inner, operation)
    }
  }
  return map
}

function checkGlyph(glyph: PlacedGlyph) {
  const [a, b, c, d] = glyph.matrix
  const scale = Math.max(1, Math.hypot(a, b), Math.hypot(c, d))
  if (Math.abs(b) > 1e-4 * scale || Math.abs(c) > 1e-4 * scale || !(a > 0) || !(d > 0)) {
    contentFailed('Deze tekst staat niet rechtop en wordt niet herschreven.')
  }
  if (!Number.isFinite(glyph.advance) || !Number.isFinite(glyph.width) || glyph.size * glyph.hScale === 0) {
    contentFailed('De maat van deze tekst is niet betrouwbaar.')
  }
}

/** Split a string token into surviving hex strings and skips of equal advance. */
function split(token: Token, marked: readonly PlacedGlyph[]) {
  const bytes = token.bytes ?? new Uint8Array()
  const codes = marked[0].codes
  const removed = new Map<number, PlacedGlyph>()
  for (const glyph of marked) removed.set(glyph.byte, glyph)
  const parts: string[] = []
  let kept: number[] = []
  const flush = () => {
    if (!kept.length) return
    parts.push(hex(Uint8Array.from(kept)))
    kept = []
  }
  for (let offset = 0; offset < bytes.length; offset += codes) {
    const glyph = removed.get(offset)
    if (!glyph) {
      for (let index = 0; index < codes; index += 1) kept.push(bytes[offset + index])
      continue
    }
    flush()
    const skip = -(glyph.advance * 1000) / (glyph.size * glyph.hScale)
    if (!Number.isFinite(skip)) contentFailed('De breedte van deze tekst is niet betrouwbaar.')
    parts.push(number(skip))
  }
  flush()
  return parts.join(' ')
}

/**
 * One bar per run of selected glyphs on the same baseline. Neighbours that
 * nearly touch are merged, so a selected space does not leave a white sliver.
 * The bar is a little wider than the advance box: glyph ink can stick out to
 * the left of its origin (the J in this fixture does), and the pixel check
 * would otherwise find ink outside the bar.
 */
function barsOf(glyphs: readonly PlacedGlyph[]): Bar[] {
  const boxes = glyphs
    .map((glyph) => {
      const em = glyph.size * Math.hypot(glyph.matrix[2], glyph.matrix[3])
      const margin = em * 0.08
      return { baseline: glyph.y, em, left: glyph.x - margin, right: glyph.x + glyph.width + margin, bottom: glyph.y - em * 0.25, top: glyph.y + em }
    })
    .sort((left, right) => left.baseline - right.baseline || left.left - right.left)
  const bars: Bar[] = []
  for (const box of boxes) {
    const previous = bars[bars.length - 1]
    const height = box.top - box.bottom
    if (previous && Math.abs(previous.y - box.bottom) <= box.em * 0.06 && box.left <= previous.x + previous.width + box.em * 0.5) {
      const right = Math.max(previous.x + previous.width, box.right)
      previous.width = right - previous.x
      previous.height = Math.max(previous.height, height)
      continue
    }
    bars.push({ x: box.left, y: box.bottom, width: box.right - box.left, height })
  }
  return bars
}

function splice(bytes: Uint8Array, edits: readonly { start: number; end: number; text: string }[]) {
  const sorted = [...edits].sort((left, right) => left.start - right.start || left.end - right.end)
  const parts: Uint8Array[] = []
  let cursor = 0
  for (const edit of sorted) {
    if (edit.start < cursor) contentFailed('De wijzigingen in de paginastroom overlappen.')
    parts.push(bytes.subarray(cursor, edit.start))
    parts.push(new TextEncoder().encode(edit.text))
    cursor = edit.end
  }
  parts.push(bytes.subarray(cursor))
  const length = parts.reduce((total, part) => total + part.length, 0)
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function hex(bytes: Uint8Array) {
  let value = '<'
  for (const byte of bytes) value += byte.toString(16).padStart(2, '0')
  return value + '>'
}

function number(value: number) {
  const rounded = Math.round(value * 10000) / 10000
  return Object.is(rounded, -0) ? '0' : String(rounded)
}
