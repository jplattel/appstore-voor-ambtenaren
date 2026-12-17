import {
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib'
import { getDocument, OPS, VerbosityLevel, type PageViewport } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'
import { unreferencedObjects, writePageContent } from './pdf-content'
import { type Range } from './paint'
import { checkedRanges, textUnits, trackGlyphs, unsafePdf, verifyBlack, type LayerGlyph, type PixelRect, type TextRun } from './pdf-glyphs'
import { redactPageText, type Bar } from './pdf-redact'
import { readPageText } from './pdf-text'

globalThis.pdfjsWorker = { WorkerMessageHandler }

const maxPages = 40

type PdfText = {
  str: string
  dir: string
  transform: number[]
  width: number
  height: number
  hasEOL: boolean
}

export type PdfRun = TextRun & { page: number }

/** Page text exactly as PDF.js reports it, used to compare an export. */
export type PdfSource = {
  bytes: Uint8Array
  text: string
  runs: PdfRun[]
  pages: number
  pageText: string[]
}

type Geometry = { width: number; height: number; pixelWidth: number; pixelHeight: number }

/**
 * A copied page keeps its original content stream and text layer. A rewritten
 * page keeps them too: only the selected glyphs are cut out and covered by a
 * vector bar. A painted page is an image plus an invisible text layer holding
 * every character that was not redacted.
 */
type PageCheck =
  | { kind: 'copied'; text: string }
  | { kind: 'rewritten'; text: string; bars: Bar[] }
  | ({ kind: 'painted'; marks: PixelRect[]; layer: string; scale: number } & Geometry)

export type PdfPreview = { page: number; image: string }

export async function loadPdf(bytes: Uint8Array): Promise<PdfSource> {
  const task = openPdf(bytes)
  try {
    const pdf = await task.promise
    if (pdf.numPages === 0) fail('Deze PDF heeft geen pagina\'s.')
    if (pdf.numPages > maxPages) fail(`Deze PDF heeft te veel pagina's. Het maximum is ${maxPages}.`)
    let text = ''
    const runs: PdfRun[] = []
    const pageText: string[] = []
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      if (text.length > 0) text += '\n\n'
      const read = readPage(content.items, number - 1, text.length)
      text += read.text
      pageText.push(read.raw)
      runs.push(...read.runs)
    }
    if (text.trim() === '') fail('Deze PDF heeft geen tekst. Een scan of foto van een pagina wordt niet gelezen.')
    return { bytes: bytes.slice(), text, runs, pages: pdf.numPages, pageText }
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'ReadError') throw cause
    throw new Error(openError(cause))
  } finally {
    await task.destroy().catch(() => undefined)
  }
}

export async function redactPdf(source: PdfSource, ranges: readonly Range[], onPage?: (page: number, pages: number) => void) {
  const merged = checkedRanges(source.text, ranges)
  const current = await loadPdf(source.bytes)
  if (current.text !== source.text || current.pages !== source.pages) unsafePdf()
  // Values that must never reach a copied page in an annotation or form field.
  const secrets = merged.map(({ start, end }) => squash(source.text.slice(start, end))).filter(Boolean)
  const task = openPdf(current.bytes)
  try {
    const pdf = await task.promise
    const out = await PDFDocument.create()
    let font: PDFFont | null = null
    let original: PDFDocument | null = null
    try {
      original = await PDFDocument.load(current.bytes.slice())
    } catch {
      original = null
    }
    const checks: PageCheck[] = []
    let rewritten = 0
    let paintedPages = 0
    for (let index = 0; index < current.pages; index += 1) {
      onPage?.(index + 1, current.pages)
      const runs = current.runs.filter((run) => run.page === index)
      const marked = runs.some((run) => merged.some((range) => range.start < run.end && range.end > run.start && /\S/u.test(run.text.slice(Math.max(0, range.start - run.start), Math.min(run.text.length, range.end - run.start)))))
      const copyable = original ? await safeToCopy(pdf, index, secrets) : false
      // A page without a bar has nothing to hide, so hand it over untouched:
      // content stream, fonts, links and text layer stay exactly as they were.
      if (!marked && original && copyable) {
        try {
          const [page] = await out.copyPages(original, [index])
          out.addPage(page)
          checks.push({ kind: 'copied', text: current.pageText[index] })
          continue
        } catch {
          original = null
        }
      }
      // A page with a bar is rewritten in place when that is safe: only the
      // selected glyphs leave the content stream, everything else stays.
      if (marked && original && copyable) {
        const redaction = rewrite(original, index, runs, merged)
        if (redaction) {
          try {
            const [page] = await out.copyPages(original, [index])
            out.addPage(page)
            writePageContent(out, page, [redaction.content])
            checks.push({ kind: 'rewritten', text: redaction.text, bars: redaction.bars })
            rewritten += 1
            continue
          } catch {
            original = null
          }
        }
      }
      const painted = await paintPage(pdf, index, marked ? textUnits(runs, merged) : null, marked)
      paintedPages += 1
      const embedded = await out.embedPng(painted.bytes)
      const page = out.addPage([painted.width, painted.height])
      page.drawImage(embedded, { x: 0, y: 0, width: painted.width, height: painted.height })
      if (painted.glyphs.length && !font) font = await out.embedFont(StandardFonts.Helvetica)
      const layer = font ? writeLayer(page, font, painted.glyphs, painted) : ''
      // Keep only page geometry here: the page image must not stay in memory.
      const { bytes: image, glyphs: _glyphs, ...geometry } = painted
      checks.push({ kind: 'painted', ...geometry, layer })
    }
    if (!checks.some((check) => check.kind === 'rewritten' || (check.kind === 'painted' && check.marks.length))) unsafePdf()
    // pdf-lib saves every indirect object it knows, also objects that are no
    // longer referenced after replacing a content stream. Copy the pages one
    // last time into an empty document so an old stream with the redacted text
    // can never travel into the exported file.
    const clean = await PDFDocument.create()
    const pages = await clean.copyPages(out, out.getPageIndices())
    for (const page of pages) clean.addPage(page)
    const bytes = await clean.save()
    const previews = await verifyExport(bytes, current.bytes, checks)
    return { bytes, previews, rewritten, painted: paintedPages }
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'ReadError') throw cause
    throw new Error('Kon de PDF niet betrouwbaar gelakt opslaan. Er is geen bestand opgeslagen.')
  } finally {
    await task.destroy().catch(() => undefined)
  }
}

/** Rewrite a page in place, or null when it has to be painted instead. */
function rewrite(pdf: PDFDocument, index: number, runs: readonly PdfRun[], merged: readonly Range[]) {
  try {
    return redactPageText(readPageText(pdf, index), runs, merged)
  } catch {
    // ContentError: an unsupported font, a blocker, or text that does not line
    // up with the selection. Painting the page is still safe.
    return null
  }
}

function openPdf(bytes: Uint8Array) {
  return getDocument({
    data: bytes.slice(),
    useWorkerFetch: false,
    useWasm: false,
    disableWorkerRendering: true,
    // The glyph tracker only accepts the actual fillText render path.
    disableFontFace: false,
    isOffscreenCanvasSupported: false,
    verbosity: VerbosityLevel.ERRORS,
  })
}

function readPage(items: readonly unknown[], page: number, base: number) {
  let text = ''
  let raw = ''
  const runs: PdfRun[] = []
  let previous: { x: number; y: number; width: number; height: number; text: string; upright: boolean } | null = null
  for (const item of items) {
    if (!isText(item)) continue
    if (item.str) {
      const matrix = numbers(item)
      if (previous && matrix && gap(previous, item, matrix[4], matrix[5])) text += ' '
      const start = base + text.length
      text += item.str
      raw += item.str
      // Keep every text item, even if it lacks reliable geometry.
      runs.push({ page, start, end: base + text.length, text: item.str, dir: item.dir })
      previous = matrix
        ? {
            x: matrix[4],
            y: matrix[5],
            width: item.width,
            height: Math.hypot(matrix[2], matrix[3]) || item.height || Math.hypot(matrix[0], matrix[1]) || 12,
            text: item.str,
            upright: Math.abs(Math.atan2(matrix[1], matrix[0] || 1)) < 0.25,
          }
        : null
    }
    if (item.hasEOL) {
      text += '\n'
      raw += '\n'
      previous = null
    }
  }
  return { text, runs, raw }
}

function isText(item: unknown): item is PdfText {
  return typeof item === 'object' && item !== null && 'str' in item && typeof item.str === 'string'
}

function gap(
  previous: { x: number; y: number; width: number; height: number; text: string; upright: boolean },
  item: PdfText,
  originX: number,
  originY: number,
) {
  if (!previous.upright || Math.abs(previous.y - originY) > Math.max(2, previous.height * 0.35)) return false
  if (/\s$/.test(previous.text) || /^\s/.test(item.str)) return false
  const opening = originX - (previous.x + previous.width)
  return opening > Math.max(previous.height, item.height, 1) * 0.17
}

function numbers(item: PdfText) {
  const transform = item.transform
  if (transform.length < 6) return null
  const matrix = [0, 1, 2, 3, 4, 5].map((index) => Number(transform[index]))
  if (matrix.some((value) => !Number.isFinite(value))) return null
  return matrix as [number, number, number, number, number, number]
}

type Pdf = Awaited<ReturnType<typeof openPdf>['promise']>

/**
 * A page may only be copied when nothing attached to it can still carry a
 * redacted value. Annotations, link targets and form fields are not part of
 * the text layer, so PDF.js would not report them.
 */
async function safeToCopy(pdf: Pdf, index: number, secrets: readonly string[]) {
  if (!secrets.length) return true
  const page = await pdf.getPage(index + 1)
  const annotations = await page.getAnnotations()
  if (!annotations.length) return true
  const haystack = squash(stringsOf(annotations).join('\n'))
  return !secrets.some((secret) => haystack.includes(secret))
}

function stringsOf(value: unknown, depth = 0, out: string[] = []) {
  if (out.length >= 400 || depth > 3) return out
  if (typeof value === 'string') {
    out.push(value)
    return out
  }
  if (typeof value !== 'object' || value === null) return out
  for (const item of Array.isArray(value) ? value : Object.values(value)) stringsOf(item, depth + 1, out)
  return out
}

function pageCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  const context = canvas.getContext('2d', { willReadFrequently: true, alpha: false })
  if (!context) fail('Kon de pagina niet vastleggen.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return { canvas, context }
}

async function paintPage(pdf: Pdf, index: number, units: ReturnType<typeof textUnits> | null, marked: boolean) {
  const page = await pdf.getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(2, Math.sqrt(2_400_000 / Math.max(base.width * base.height, 1)))
  const viewport = page.getViewport({ scale })
  const { canvas, context } = pageCanvas(viewport.width, viewport.height)
  const tracker = units ? trackGlyphs(context, units, OPS.showText, OPS.setTextRenderingMode) : null
  let marks: PixelRect[] = []
  let glyphs: LayerGlyph[] = []
  try {
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0, operationsFilter: tracker?.observe }).promise
    if (tracker) ({ marks, glyphs } = tracker.finish())
    tracker?.dispose()
    if (marked && !marks.length) unsafePdf()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalAlpha = 1
    context.globalCompositeOperation = 'source-over'
    context.filter = 'none'
    context.shadowBlur = 0
    context.fillStyle = '#000000'
    for (const rect of marks) context.fillRect(rect.x, rect.y, rect.w, rect.h)
    verifyBlack(context, marks)
    const bytes = await canvasPng(canvas)
    return {
      bytes,
      marks,
      glyphs,
      scale,
      width: base.width,
      height: base.height,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
    }
  } finally {
    tracker?.dispose()
    canvas.width = 0
    canvas.height = 0
  }
}

type LayerItem = { text: string; x: number; y: number; size: number }

/**
 * Put the retained characters back as invisible text (text rendering mode 3)
 * so search, copy and screen readers still find everything that was not
 * redacted. The redacted characters are not in the export at all: they never
 * reached the canvas and they are not in this layer.
 *
 * The layer is a best effort on top of a page image that is already safe: when
 * a glyph cannot be placed or encoded, the page simply stays an image without
 * a text layer.
 */
function writeLayer(page: PDFPage, font: PDFFont, glyphs: readonly LayerGlyph[], geometry: Geometry) {
  const sx = geometry.width / geometry.pixelWidth
  const sy = geometry.height / geometry.pixelHeight
  const items: LayerItem[] = []
  let previous: LayerGlyph | null = null
  let item: LayerItem | null = null
  for (const glyph of glyphs) {
    const x = glyph.x * sx
    const y = geometry.height - glyph.y * sy
    const size = glyph.em * sy
    if (![x, y, size].every(Number.isFinite) || size < 0.5 || size > 1000) return ''
    const joins = item !== null
      && previous !== null
      && previous.op === glyph.op
      && Math.abs(previous.y - glyph.y) <= 0.5
      && Math.abs(glyph.x - (previous.x + previous.advance)) <= Math.max(0.5, glyph.em * 0.12)
      && Math.abs(item.size - size) <= Math.max(0.2, size * 0.01)
    if (joins && item) item.text += glyph.text
    else {
      item = { text: glyph.text, x, y, size }
      items.push(item)
    }
    previous = glyph
  }
  if (!items.length) return ''
  const key = page.node.newFontDictionary(font.name, font.ref)
  const operators = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)]
  const texts: string[] = []
  for (const current of items) {
    try {
      operators.push(setFontAndSize(key, current.size), setTextMatrix(1, 0, 0, 1, current.x, current.y), showText(font.encodeText(current.text)))
    } catch {
      return ''
    }
    texts.push(current.text)
  }
  operators.push(endText(), popGraphicsState())
  page.pushOperators(...operators)
  return texts.join('')
}

function verificationFailed(): never {
  return fail('De controle van het exportbestand is niet gelukt. Er is geen bestand opgeslagen.')
}

/** Inspect the bytes that will actually be downloaded, not the text preview. */
async function verifyExport(bytes: Uint8Array, source: Uint8Array, checks: readonly PageCheck[]) {
  const task = openPdf(bytes)
  const original = openPdf(source)
  const previews: PdfPreview[] = []
  try {
    const pdf = await task.promise
    const before = await original.promise
    let exportedDocument: PDFDocument
    try {
      exportedDocument = await PDFDocument.load(bytes.slice())
    } catch {
      verificationFailed()
    }
    if (unreferencedObjects(exportedDocument).length > 0) verificationFailed()
    const attachments = await pdf.getAttachments()
    if (pdf.numPages !== checks.length || before.numPages !== checks.length || (attachments && Object.keys(attachments).length)) unsafePdf()
    for (let index = 0; index < checks.length; index++) {
      const page = await pdf.getPage(index + 1)
      const check = checks[index]
      const content = await page.getTextContent()
      const text = squash(textOf(content.items))
      if (check.kind === 'copied') {
        // Untouched page: the text must have travelled over unchanged.
        if (text !== squash(check.text)) verificationFailed()
        continue
      }
      if (check.kind === 'rewritten') {
        // Rewritten page: the original text minus exactly the removed glyphs,
        // and outside the bars the page must render exactly as the source.
        if (text !== squash(check.text)) verificationFailed()
        const sourcePage = await before.getPage(index + 1)
        const scale = pageScale(page)
        const viewport = page.getViewport({ scale })
        const { canvas, context } = pageCanvas(viewport.width, viewport.height)
        const previous = pageCanvas(viewport.width, viewport.height)
        try {
          if (previous.canvas.width !== canvas.width || previous.canvas.height !== canvas.height) unsafePdf()
          await sourcePage.render({ canvas: previous.canvas, canvasContext: previous.context, viewport, annotationMode: 0 }).promise
          await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
          compareWithSource(context, previous.context, viewport, check.bars)
          previews.push({ page: index + 1, image: canvas.toDataURL('image/png') })
        } finally {
          canvas.width = 0
          canvas.height = 0
          previous.canvas.width = 0
          previous.canvas.height = 0
        }
        continue
      }
      // Painted page: the only text may be the invisible layer we wrote.
      if (text !== squash(check.layer)) verificationFailed()
      if (!check.marks.length) continue
      const viewport = page.getViewport({ scale: check.scale })
      const { canvas, context } = pageCanvas(viewport.width, viewport.height)
      try {
        if (canvas.width !== check.pixelWidth || canvas.height !== check.pixelHeight) unsafePdf()
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
        // The PNG is scaled to the original page dimensions. One pixel at
        // the edge may interpolate; its interior must still be opaque black.
        verifyBlack(context, check.marks, 1, verificationFailed)
        previews.push({ page: index + 1, image: canvas.toDataURL('image/png') })
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    return previews
  } finally {
    await original.destroy().catch(() => undefined)
    await task.destroy().catch(() => undefined)
  }
}

function pageScale(page: { getViewport: (options: { scale: number }) => { width: number; height: number } }) {
  const base = page.getViewport({ scale: 1 })
  return Math.min(2, Math.sqrt(2_400_000 / Math.max(base.width * base.height, 1)))
}

/**
 * The rewritten page must be the source page with the bars painted over it.
 * Outside the bars it has to be identical, which is also the proof that every
 * removed glyph sits under a bar.
 */
function compareWithSource(
  context: CanvasRenderingContext2D,
  source: CanvasRenderingContext2D,
  viewport: PageViewport,
  bars: readonly Bar[],
) {
  const width = context.canvas.width
  const height = context.canvas.height
  const after = context.getImageData(0, 0, width, height).data
  const before = source.getImageData(0, 0, width, height).data
  // 1 = inside a bar (must be black), 2 = edge of a bar (skip), 0 = compare.
  const mask = new Uint8Array(width * height)
  for (const bar of bars) {
    const [x1, y1] = viewport.convertToViewportPoint(bar.x, bar.y) as number[]
    const [x2, y2] = viewport.convertToViewportPoint(bar.x + bar.width, bar.y + bar.height) as number[]
    const minX = Math.min(x1, x2)
    const maxX = Math.max(x1, x2)
    const minY = Math.min(y1, y2)
    const maxY = Math.max(y1, y2)
    // Only pixels the bar covers completely may be demanded to be black; a
    // pixel on the edge is blended with the page and is skipped.
    const left = Math.ceil(minX)
    const right = Math.floor(maxX) - 1
    const top = Math.ceil(minY)
    const bottom = Math.floor(maxY) - 1
    for (let y = Math.max(0, Math.floor(minY)); y < Math.min(height, Math.ceil(maxY)); y++) {
      for (let x = Math.max(0, Math.floor(minX)); x < Math.min(width, Math.ceil(maxX)); x++) {
        const inside = x >= left && x <= right && y >= top && y <= bottom
        mask[y * width + x] = inside ? 1 : Math.max(mask[y * width + x], 2)
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = mask[y * width + x]
      if (cell === 2) continue
      const at = (y * width + x) * 4
      if (cell === 1) {
        if (after[at] > 12 || after[at + 1] > 12 || after[at + 2] > 12 || after[at + 3] !== 255) verificationFailed()
        continue
      }
      if (Math.abs(after[at] - before[at]) > 8 || Math.abs(after[at + 1] - before[at + 1]) > 8 || Math.abs(after[at + 2] - before[at + 2]) > 8) verificationFailed()
    }
  }
}

function textOf(items: readonly unknown[]) {
  let text = ''
  for (const item of items) if (isText(item)) text += item.str
  return text
}

/** Whitespace in an extracted text layer depends on the reader, not on us. */
function squash(value: string) {
  return value.replace(/\s+/gu, '')
}

function canvasPng(canvas: HTMLCanvasElement) {
  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Kon de pagina niet vastleggen.'))
        return
      }
      void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject)
    }, 'image/png')
  })
}

function openError(cause: unknown) {
  const message = cause instanceof Error ? cause.message.toLowerCase() : ''
  if (message.includes('password') || message.includes('encrypt')) return 'Een beveiligde PDF gaat niet open.'
  return 'Kon deze PDF niet openen.'
}

function fail(message: string): never {
  const error = new Error(message)
  error.name = 'ReadError'
  throw error
}
