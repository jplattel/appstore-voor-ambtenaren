import { PDFDocument } from 'pdf-lib'
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'
import { type Range } from './paint'
import { checkedRanges, textUnits, trackGlyphs, unsafePdf, verifyBlack, type PixelRect, type TextRun } from './pdf-glyphs'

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

export type PdfSource = {
  bytes: Uint8Array
  text: string
  runs: PdfRun[]
  pages: number
}

type PageCheck = { marks: PixelRect[]; scale: number; pixelWidth: number; pixelHeight: number }
export type PdfPreview = { page: number; image: string }

export async function loadPdf(bytes: Uint8Array): Promise<PdfSource> {
  const task = openPdf(bytes)
  try {
    const pdf = await task.promise
    if (pdf.numPages === 0) fail('Deze PDF heeft geen pagina\'s.')
    if (pdf.numPages > maxPages) fail(`Deze PDF heeft te veel pagina's. Het maximum is ${maxPages}.`)
    let text = ''
    const runs: PdfRun[] = []
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      if (text.length > 0) text += '\n\n'
      const read = readPage(content.items, number - 1, text.length)
      text += read.text
      runs.push(...read.runs)
    }
    if (text.trim() === '') fail('Deze PDF heeft geen tekst. Een scan of foto van een pagina wordt niet gelezen.')
    return { bytes: bytes.slice(), text, runs, pages: pdf.numPages }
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
  const task = openPdf(current.bytes)
  try {
    const pdf = await task.promise
    const out = await PDFDocument.create()
    const checks: PageCheck[] = []
    for (let index = 0; index < current.pages; index += 1) {
      onPage?.(index + 1, current.pages)
      const runs = current.runs.filter((run) => run.page === index)
      const marked = runs.some((run) => merged.some((range) => range.start < run.end && range.end > run.start && /\S/u.test(run.text.slice(Math.max(0, range.start - run.start), Math.min(run.text.length, range.end - run.start)))))
      const image = await paintPage(pdf, index, marked ? textUnits(runs, merged) : null)
      checks.push(image.check)
      // Do not copy any original PDF pages or their resources, even on an
      // unmarked page: resources can be shared with a marked page.
      const embedded = await out.embedPng(image.bytes)
      const page = out.addPage([image.width, image.height])
      page.drawImage(embedded, { x: 0, y: 0, width: image.width, height: image.height })
    }
    if (!checks.some((check) => check.marks.length)) unsafePdf()
    const bytes = await out.save()
    const previews = await verifyExport(bytes, checks)
    return { bytes, previews }
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'ReadError') throw cause
    throw new Error('Kon de PDF niet betrouwbaar gelakt opslaan. Er is geen bestand opgeslagen.')
  } finally {
    await task.destroy().catch(() => undefined)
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
  const runs: PdfRun[] = []
  let previous: { x: number; y: number; width: number; height: number; text: string; upright: boolean } | null = null
  for (const item of items) {
    if (!isText(item)) continue
    if (item.str) {
      const matrix = numbers(item)
      if (previous && matrix && gap(previous, item, matrix[4], matrix[5])) text += ' '
      const start = base + text.length
      text += item.str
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
      previous = null
    }
  }
  return { text, runs }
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

async function paintPage(pdf: Pdf, index: number, units: ReturnType<typeof textUnits> | null) {
  const page = await pdf.getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(2, Math.sqrt(2_400_000 / Math.max(base.width * base.height, 1)))
  const viewport = page.getViewport({ scale })
  const { canvas, context } = pageCanvas(viewport.width, viewport.height)
  const tracker = units ? trackGlyphs(context, units, OPS.showText, OPS.setTextRenderingMode) : null
  let marks: PixelRect[] = []
  try {
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0, operationsFilter: tracker?.observe }).promise
    if (tracker) marks = tracker.finish()
    tracker?.dispose()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalAlpha = 1
    context.globalCompositeOperation = 'source-over'
    context.filter = 'none'
    context.shadowBlur = 0
    context.fillStyle = '#000000'
    for (const rect of marks) context.fillRect(rect.x, rect.y, rect.w, rect.h)
    verifyBlack(context, marks)
    const bytes = await canvasPng(canvas)
    return { bytes, width: base.width, height: base.height, check: { marks, scale, pixelWidth: canvas.width, pixelHeight: canvas.height } }
  } finally {
    tracker?.dispose()
    canvas.width = 0
    canvas.height = 0
  }
}

/** Inspect the bytes that will actually be downloaded, not the text preview. */
async function verifyExport(bytes: Uint8Array, checks: readonly PageCheck[]) {
  const task = openPdf(bytes)
  const previews: PdfPreview[] = []
  try {
    const pdf = await task.promise
    const attachments = await pdf.getAttachments()
    if (pdf.numPages !== checks.length || (attachments && Object.keys(attachments).length)) unsafePdf()
    for (let index = 0; index < checks.length; index++) {
      const page = await pdf.getPage(index + 1)
      const check = checks[index]
      const content = await page.getTextContent()
      if (content.items.some((item) => isText(item) && item.str.trim())) unsafePdf()
      if (!check.marks.length) continue
      const viewport = page.getViewport({ scale: check.scale })
      const { canvas, context } = pageCanvas(viewport.width, viewport.height)
      try {
        if (canvas.width !== check.pixelWidth || canvas.height !== check.pixelHeight) unsafePdf()
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
        // The PNG is scaled to the original page dimensions. One pixel at
        // the edge may interpolate; its interior must still be opaque black.
        verifyBlack(context, check.marks, 1)
        previews.push({ page: index + 1, image: canvas.toDataURL('image/png') })
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    return previews
  } finally {
    await task.destroy().catch(() => undefined)
  }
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
