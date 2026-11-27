import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'

globalThis.pdfjsWorker = { WorkerMessageHandler }

export type Format = 'png' | 'jpeg' | 'webp'

export const formats: Record<Format, { label: string; mime: string; extension: string }> = {
  png: { label: 'PNG', mime: 'image/png', extension: 'png' },
  jpeg: { label: 'JPEG', mime: 'image/jpeg', extension: 'jpg' },
  webp: { label: 'WebP', mime: 'image/webp', extension: 'webp' },
}

export type Rendered = {
  page: number
  name: string
  blob: Blob
  thumb: string
  width: number
  height: number
}

/** Boven deze maten wordt de afbeelding kleiner gerenderd, om geheugen te sparen. */
const maximumSide = 7000
const maximumPixels = 32_000_000

export async function loadPdf(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    const pdf = await PDFDocument.load(bytes)
    const pages = pdf.getPageCount()
    if (pages === 0) throw new Error('Deze PDF heeft geen pagina\'s.')
    return { bytes, pages }
  } catch (cause) {
    if (cause instanceof Error && cause.message === 'Deze PDF heeft geen pagina\'s.') throw cause
    throw new Error(openError(cause))
  }
}

export async function previewPage(bytes: Uint8Array, maxWidth: number) {
  const task = getDocument(options(bytes))
  try {
    const pdf = await task.promise
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(2, maxWidth / Math.max(base.width, 1))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Kon de pagina niet tonen.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: context, viewport }).promise
    return canvas.toDataURL('image/png')
  } finally {
    await task.destroy()
  }
}

export async function renderPages(
  bytes: Uint8Array,
  selected: number[],
  format: Format,
  dpi: number,
  onProgress: (done: number, total: number) => void,
): Promise<Rendered[]> {
  const mime = formats[format].mime
  const extension = formats[format].extension
  const stem = 'pagina'
  const digits = Math.max(2, String(Math.max(...selected, 1)).length)
  const task = getDocument(options(bytes))
  try {
    const pdf = await task.promise
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Kon geen afbeelding maken van de pagina\'s.')
    const results: Rendered[] = []

    for (let index = 0; index < selected.length; index += 1) {
      const number = selected[index]
      onProgress(index, selected.length)
      const page = await pdf.getPage(number)
      const base = page.getViewport({ scale: 1 })
      let scale = dpi / 72
      const factor = Math.min(
        1,
        maximumSide / Math.max(base.width * scale, base.height * scale, 1),
        Math.sqrt(maximumPixels / Math.max(base.width * scale * base.height * scale, 1)),
      )
      scale *= factor
      const viewport = page.getViewport({ scale })
      canvas.width = Math.max(1, Math.floor(viewport.width))
      canvas.height = Math.max(1, Math.floor(viewport.height))
      // Een JPEG of WebP kent geen transparantie; zonder witte ondergrond
      // wordt de achtergrond zwart.
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: context, viewport }).promise
      page.cleanup()

      const blob = await toBlob(canvas, mime)
      const thumb = thumbnail(canvas)
      results.push({
        page: number,
        name: `${stem}-${String(number).padStart(digits, '0')}.${extension}`,
        blob,
        thumb,
        width: canvas.width,
        height: canvas.height,
      })
    }

    onProgress(selected.length, selected.length)
    return results
  } catch (cause) {
    throw new Error(renderError(cause))
  } finally {
    await task.destroy()
  }
}

export async function zipImages(items: Rendered[]) {
  const zip = new JSZip()
  for (const item of items) {
    zip.file(item.name, new Uint8Array(await item.blob.arrayBuffer()))
  }
  return zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

/** Leeg betekent alle pagina's. Verder bijvoorbeeld `1-3, 5`. */
export function parseRange(value: string, pages: number) {
  const text = value.trim()
  if (text === '') return { ok: true as const, pages: allPages(pages) }
  const numbers = new Set<number>()
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part)
    if (!match) return { ok: false as const, error: `"${part}" is geen paginanummer of reeks. Gebruik bijvoorbeeld 1-3, 5.` }
    let from = Number(match[1])
    let to = match[2] ? Number(match[2]) : from
    if (match[2] && from > to) [from, to] = [to, from]
    if (from < 1 || to > pages) {
      return { ok: false as const, error: `Pagina ${from < 1 ? from : to} bestaat niet; deze PDF heeft ${pages} ${pages === 1 ? 'pagina' : 'pagina\'s'}.` }
    }
    for (let page = from; page <= to; page += 1) numbers.add(page)
  }
  if (numbers.size === 0) return { ok: false as const, error: 'Kies minstens één pagina.' }
  return { ok: true as const, pages: [...numbers].sort((left, right) => left - right) }
}

export function allPages(pages: number) {
  return Array.from({ length: pages }, (_, index) => index + 1)
}

function options(bytes: Uint8Array) {
  return {
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useWasm: false,
    disableWorkerRendering: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    verbosity: VerbosityLevel.ERRORS,
  }
}

function toBlob(canvas: HTMLCanvasElement, mime: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.type === mime) resolve(blob)
        else reject(new Error('Deze browser kan dit bestandsformaat niet maken. Kies PNG of JPEG.'))
      },
      mime,
      0.92,
    )
  })
}

function thumbnail(canvas: HTMLCanvasElement) {
  const width = 260
  const scale = Math.min(1, width / Math.max(canvas.width, 1))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(canvas.width * scale))
  small.height = Math.max(1, Math.round(canvas.height * scale))
  const context = small.getContext('2d')
  if (!context) return ''
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, small.width, small.height)
  context.drawImage(canvas, 0, 0, small.width, small.height)
  return small.toDataURL('image/jpeg', 0.7)
}

function openError(cause: unknown) {
  const message = cause instanceof Error ? cause.message.toLowerCase() : ''
  if (message.includes('encrypt')) return 'Een beveiligde PDF gaat niet open.'
  return 'Kon deze PDF niet openen.'
}

function renderError(cause: unknown) {
  if (cause instanceof Error && (cause.message.includes('beveiligde') || cause.message.includes('bestandsformaat'))) {
    return cause.message
  }
  return 'Kon niet alle pagina\'s omzetten. Probeer een lagere resolutie.'
}
