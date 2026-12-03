import { cover, type Range } from './paint.ts'

export type TextRun = { start: number; end: number; text: string; dir: string }
export type PixelRect = { x: number; y: number; w: number; h: number }
type Unit = { value: string; selected: boolean }
type Glyph = { unicode: string; fontChar: string }
type OperationList = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }
const whitespace = /\s/u

export function unsafePdf(): never {
  const error = new Error('De plaats van de gelakte tekst kon niet betrouwbaar worden bepaald. Er is geen PDF opgeslagen. Controleer de selectie of gebruik een andere PDF.')
  error.name = 'ReadError'
  throw error
}

export function checkedRanges(text: string, ranges: readonly Range[]) {
  if (ranges.some(({ start, end }) => !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end)) unsafePdf()
  const merged = cover(ranges)
  if (!merged.some(({ start, end }) => /\S/u.test(text.slice(start, end)))) unsafePdf()
  return merged
}

export function textUnits(runs: readonly TextRun[], ranges: readonly Range[]): Unit[] {
  const result: Unit[] = []
  let rangeIndex = 0
  for (const run of runs) {
    if (run.dir !== 'ltr' || run.end - run.start !== run.text.length) unsafePdf()
    // The text box and detector use UTF-16 offsets.
    for (let i = 0; i < run.text.length; i++) {
      const value = run.text[i]
      if (whitespace.test(value)) continue
      const at = run.start + i
      while (rangeIndex < ranges.length && ranges[rangeIndex].end <= at) rangeIndex++
      const range = ranges[rangeIndex]
      result.push({ value, selected: !!range && range.start <= at && at < range.end })
    }
  }
  return result
}

function intersection(a: PixelRect, b: PixelRect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function isGlyph(value: unknown): value is Glyph {
  return typeof value === 'object' && value !== null && 'unicode' in value && typeof value.unicode === 'string' && 'fontChar' in value && typeof value.fontChar === 'string'
}

/**
 * Use the glyphs sent to Canvas2D by PDF.js 6.5.438, rather than estimating
 * widths from text items. Never mutate or skip operators: advancing the PDF
 * text matrix must remain the renderer's job. Unsupported render paths or
 * an ambiguous mapping fail closed. Selected glyphs never reach the canvas.
 */
export function trackGlyphs(ctx: CanvasRenderingContext2D, units: readonly Unit[], showText: number, setTextRenderingMode: number) {
  const selected: PixelRect[] = []
  const retained: PixelRect[] = []
  const originalFillText = ctx.fillText
  const originalStrokeText = ctx.strokeText
  const originalFill = ctx.fill
  const originalStroke = ctx.stroke
  const originalClip = ctx.clip
  let glyphs: Glyph[] | null = null
  let glyphIndex = 0
  let unitIndex = 0
  let removed = 0
  let disposed = false

  function finishOperation() {
    if (glyphs && glyphIndex !== glyphs.length) unsafePdf()
    glyphs = null
    glyphIndex = 0
  }

  function observe(index: number, list: OperationList) {
    finishOperation()
    const op = list.fnArray[index]
    const args = list.argsArray[index]
    if (op === setTextRenderingMode && (!Array.isArray(args) || args[0] !== 0)) unsafePdf()
    if (op !== showText) return true
    if (!Array.isArray(args) || !Array.isArray(args[0])) unsafePdf()
    glyphs = []
    for (const item of args[0]) {
      if (typeof item === 'number' && Number.isFinite(item)) continue
      if (!isGlyph(item) || !item.unicode || !item.fontChar) unsafePdf()
      glyphs.push(item)
    }
    return true
  }

  function matches(glyph: Glyph) {
    let state: boolean | undefined
    for (let i = 0; i < glyph.unicode.length; i++) {
      const value = glyph.unicode[i]
      if (whitespace.test(value)) continue
      const unit = units[unitIndex++]
      if (!unit || unit.value !== value) unsafePdf()
      if (state !== undefined && state !== unit.selected) unsafePdf()
      state = unit.selected
    }
    return state
  }

  function ink(value: string, x: number, y: number): PixelRect | null {
    const m = ctx.measureText(value)
    const left = x - m.actualBoundingBoxLeft
    const right = x + m.actualBoundingBoxRight
    const top = y - m.actualBoundingBoxAscent
    const bottom = y + m.actualBoundingBoxDescent
    if (![left, right, top, bottom].every(Number.isFinite) || right < left || bottom < top) unsafePdf()
    if (right === left || bottom === top) return null
    const matrix = ctx.getTransform()
    const points = [new DOMPoint(left, top), new DOMPoint(right, top), new DOMPoint(left, bottom), new DOMPoint(right, bottom)].map((p) => p.matrixTransform(matrix))
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    if (![...xs, ...ys].every(Number.isFinite)) unsafePdf()
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  }

  ctx.fillText = function (value: string, x: number, y: number, maxWidth?: number) {
    if (!glyphs || maxWidth !== undefined || !Number.isFinite(x) || !Number.isFinite(y)) unsafePdf()
    const glyph = glyphs[glyphIndex++]
    if (!glyph || value !== glyph.fontChar) unsafePdf()
    const redact = matches(glyph)
    const rect = ink(value, x, y)
    if (redact === undefined && rect) unsafePdf()
    if (redact) {
      if (!rect || rect.w <= 0 || rect.h <= 0) unsafePdf()
      selected.push(rect)
      removed++
      return
    }
    if (rect) retained.push(rect)
    originalFillText.call(ctx, value, x, y)
  }
  ctx.strokeText = function () { unsafePdf() }
  ctx.fill = function (...args: Parameters<CanvasRenderingContext2D['fill']>) {
    if (glyphs) unsafePdf()
    Reflect.apply(originalFill, ctx, args)
  } as CanvasRenderingContext2D['fill']
  ctx.stroke = function (...args: Parameters<CanvasRenderingContext2D['stroke']>) {
    if (glyphs) unsafePdf()
    Reflect.apply(originalStroke, ctx, args)
  } as CanvasRenderingContext2D['stroke']
  ctx.clip = function (...args: Parameters<CanvasRenderingContext2D['clip']>) {
    if (glyphs) unsafePdf()
    Reflect.apply(originalClip, ctx, args)
  } as CanvasRenderingContext2D['clip']

  function dispose() {
    if (disposed) return
    disposed = true
    ctx.fillText = originalFillText
    ctx.strokeText = originalStrokeText
    ctx.fill = originalFill
    ctx.stroke = originalStroke
    ctx.clip = originalClip
  }

  function finish(): PixelRect[] {
    finishOperation()
    if (unitIndex !== units.length || !removed || !selected.length) unsafePdf()
    const grid = new Map<string, PixelRect[]>()
    const cell = 32
    function keys(rect: PixelRect) {
      const result: string[] = []
      const x0 = Math.floor(Math.max(0, rect.x) / cell)
      const y0 = Math.floor(Math.max(0, rect.y) / cell)
      const x1 = Math.floor(Math.min(ctx.canvas.width, rect.x + rect.w) / cell)
      const y1 = Math.floor(Math.min(ctx.canvas.height, rect.y + rect.h) / cell)
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) result.push(x + ':' + y)
      return result
    }
    for (const rect of retained) for (const key of keys(rect)) {
      const group = grid.get(key) ?? []
      group.push(rect)
      grid.set(key, group)
    }
    function safe(box: PixelRect) {
      return box.x >= 0 && box.y >= 0 && box.x + box.w <= ctx.canvas.width && box.y + box.h <= ctx.canvas.height && !keys(box).some((key) => grid.get(key)?.some((other) => intersection(box, other)))
    }
    return selected.map((rect) => {
      for (const pad of [1, 0]) {
        const x = Math.floor(rect.x) - pad
        const y = Math.floor(rect.y) - pad
        const box = { x, y, w: Math.ceil(rect.x + rect.w) + pad - x, h: Math.ceil(rect.y + rect.h) + pad - y }
        if (safe(box)) return box
      }
      return unsafePdf()
    })
  }
  return { observe, finish, dispose }
}

/** Independently verify the marks in a canvas rendered from the export. */
export function verifyBlack(ctx: CanvasRenderingContext2D, marks: readonly PixelRect[], edge = 0) {
  for (const rect of marks) {
    const inset = Math.min(edge, Math.floor((Math.min(rect.w, rect.h) - 1) / 2))
    const { data } = ctx.getImageData(rect.x + inset, rect.y + inset, rect.w - 2 * inset, rect.h - 2 * inset)
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 12 || data[i + 1] > 12 || data[i + 2] > 12 || data[i + 3] !== 255) unsafePdf()
    }
  }
}
