import { PDFDocument } from 'pdf-lib'
import { getDocument, VerbosityLevel, type PageViewport } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'
import { cover, type Range } from './paint'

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

export type PdfRun = {
  page: number
  start: number
  end: number
  text: string
  dir: string
  x: number
  y: number
  advX: number
  advY: number
  upX: number
  upY: number
}

export type PdfSource = {
  bytes: Uint8Array
  text: string
  runs: PdfRun[]
  pages: number
}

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
  const boxes = boxesByPage(source.runs, ranges)
  const task = openPdf(source.bytes)
  try {
    const pdf = await task.promise
    let original: PDFDocument | null = null
    try {
      original = await PDFDocument.load(source.bytes.slice())
    } catch {
      original = null
    }
    const out = await PDFDocument.create()
    for (let index = 0; index < source.pages; index += 1) {
      onPage?.(index + 1, source.pages)
      const marks = boxes.get(index) ?? []
      if (marks.length === 0 && original) {
        try {
          const [page] = await out.copyPages(original, [index])
          out.addPage(page)
          continue
        } catch {
          original = null
        }
      }
      const image = await paintPage(pdf, index, marks)
      const embedded = await out.embedPng(image.bytes)
      const page = out.addPage([image.width, image.height])
      page.drawImage(embedded, { x: 0, y: 0, width: image.width, height: image.height })
    }
    return out.save()
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'ReadError') throw cause
    throw new Error('Kon de PDF niet gelakt opslaan.')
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
    disableFontFace: true,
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
      const placed = measure(item)
      if (previous && placed && gap(previous, item, placed.originX, placed.originY)) text += ' '
      const start = base + text.length
      text += item.str
      if (placed) {
        runs.push({
          page,
          start,
          end: base + text.length,
          text: item.str,
          dir: item.dir,
          x: placed.x,
          y: placed.y,
          advX: placed.advX,
          advY: placed.advY,
          upX: placed.upX,
          upY: placed.upY,
        })
      }
      const matrix = numbers(item)
      previous = matrix
        ? {
            x: matrix[4],
            y: matrix[5],
            width: item.width,
            height: placed?.height ?? item.height,
            text: item.str,
            upright: placed?.upright ?? false,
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

function measure(item: PdfText) {
  const matrix = numbers(item)
  if (!matrix) return null
  const [a, b, c, d, e, f] = matrix
  const fontHeight = Math.hypot(c, d) || item.height || Math.hypot(a, b) || 12
  const advance = Math.hypot(a, b)
  const dirX = advance > 0.01 ? a / advance : 1
  const dirY = advance > 0.01 ? b / advance : 0
  const rise = Math.hypot(c, d)
  const upX = rise > 0.01 ? c / rise : -dirY
  const upY = rise > 0.01 ? d / rise : dirX
  const descent = fontHeight * 0.28
  const height = fontHeight * 1.2
  return {
    originX: e,
    originY: f,
    x: e - upX * descent,
    y: f - upY * descent,
    advX: dirX * Math.max(item.width, 0),
    advY: dirY * Math.max(item.width, 0),
    upX: upX * height,
    upY: upY * height,
    height: fontHeight,
    upright: Math.abs(Math.atan2(b, a || 1)) < 0.25,
  }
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

type Mark = { x: number; y: number; w: number; h: number }

function boxesByPage(runs: readonly PdfRun[], ranges: readonly Range[]) {
  const boxes = new Map<number, Mark[]>()
  for (const run of runs) {
    for (const range of cover(ranges)) {
      if (range.end <= run.start || range.start >= run.end) continue
      const localStart = Math.max(range.start, run.start) - run.start
      const localEnd = Math.min(range.end, run.end) - run.start
      const span = fraction(run.text, localStart, localEnd)
      const from = run.dir === 'rtl' && run.advX >= 0 ? 1 - span.to : span.from
      const to = run.dir === 'rtl' && run.advX >= 0 ? 1 - span.from : span.to
      const mark = bounds(run, from, to)
      if (mark.w < 0.4 && mark.h < 0.4) continue
      const list = boxes.get(run.page) ?? []
      list.push(mark)
      boxes.set(run.page, list)
    }
  }
  return boxes
}

function fraction(text: string, start: number, end: number) {
  let total = 0
  let before = 0
  let inside = 0
  for (let index = 0; index < text.length; index += 1) {
    const weight = weightOf(text.charCodeAt(index))
    total += weight
    if (index < start) before += weight
    else if (index < end) inside += weight
  }
  if (total <= 0) return { from: 0, to: 1 }
  const slack = 0.55 / text.length
  return {
    from: Math.max(0, before / total - slack),
    to: Math.min(1, (before + inside) / total + slack),
  }
}

function weightOf(code: number) {
  if (code === 32 || code === 9) return 0.33
  if (code >= 48 && code <= 57) return 0.56
  if ('iIjltfr'.includes(String.fromCharCode(code))) return 0.32
  if ('mwMW@'.includes(String.fromCharCode(code))) return 0.9
  if (code >= 65 && code <= 90) return 0.72
  return 0.56
}

function bounds(run: PdfRun, from: number, to: number) {
  const pad = 1.4
  const x = run.x + run.advX * from
  const y = run.y + run.advY * from
  const advX = run.advX * (to - from)
  const advY = run.advY * (to - from)
  const xs = [x, x + advX, x + run.upX, x + advX + run.upX]
  const ys = [y, y + advY, y + run.upY, y + advY + run.upY]
  const minX = Math.min(...xs) - pad
  const maxX = Math.max(...xs) + pad
  const minY = Math.min(...ys) - pad
  const maxY = Math.max(...ys) + pad
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

async function paintPage(pdf: Awaited<ReturnType<typeof openPdf>['promise']>, index: number, marks: readonly { x: number; y: number; w: number; h: number }[]) {
  const page = await pdf.getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(2, Math.sqrt(2_400_000 / Math.max(base.width * base.height, 1)))
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const context = canvas.getContext('2d')
  if (!context) fail('Kon de pagina niet vastleggen.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
  context.fillStyle = '#000000'
  for (const mark of marks) {
    const rect = viewportRect(viewport, mark)
    context.fillRect(rect.x, rect.y, rect.w, rect.h)
  }
  const bytes = await canvasPng(canvas)
  canvas.width = 0
  canvas.height = 0
  return { bytes, width: base.width, height: base.height }
}

function viewportRect(viewport: PageViewport, mark: { x: number; y: number; w: number; h: number }) {
  const [x1, y1] = viewport.convertToViewportPoint(mark.x, mark.y) as number[]
  const [x2, y2] = viewport.convertToViewportPoint(mark.x + mark.w, mark.y + mark.h) as number[]
  const left = Math.min(x1, x2)
  const top = Math.min(y1, y2)
  return { x: left, y: top, w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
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
