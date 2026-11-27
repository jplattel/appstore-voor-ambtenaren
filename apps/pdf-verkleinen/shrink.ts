import { PDFDocument, type PDFImage } from 'pdf-lib'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'

globalThis.pdfjsWorker = { WorkerMessageHandler }

export type Quality = 'light' | 'normal' | 'high'

export const qualitySettings: Record<Quality, { dpi: number; jpeg: number }> = {
  light: { dpi: 96, jpeg: 0.55 },
  normal: { dpi: 144, jpeg: 0.72 },
  high: { dpi: 200, jpeg: 0.82 },
}

/** Canvasen boven deze maat kosten te veel geheugen; dan renderen we kleiner. */
const maximumSide = 5200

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

/** Rendert de eerste pagina als voorbeeld, zonder de PDF te bewaren. */
export async function previewPdf(bytes: Uint8Array, maxWidth: number) {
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
    paint(context, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: context, viewport }).promise
    return canvas.toDataURL('image/png')
  } finally {
    await task.destroy()
  }
}

/**
 * Zet elke pagina om naar een JPEG en bouwt daar een nieuwe PDF van.
 * De tekstlaag, links en formuliervelden verdwijnen; daarom is dit een
 * bewuste ruil voor een kleiner bestand.
 */
export async function shrinkPdf(
  bytes: Uint8Array,
  quality: Quality,
  onProgress: (page: number, total: number, percent: number) => void,
) {
  const { dpi, jpeg } = qualitySettings[quality]
  const task = getDocument(options(bytes))
  try {
    const source = await task.promise
    const out = await PDFDocument.create()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Kon geen afbeelding maken van de pagina\'s.')

    for (let number = 1; number <= source.numPages; number += 1) {
      onProgress(number, source.numPages, Math.round(((number - 1) / source.numPages) * 90))
      const page = await source.getPage(number)
      const base = page.getViewport({ scale: 1 })
      let scale = dpi / 72
      const longest = Math.max(base.width, base.height) * scale
      if (longest > maximumSide) scale *= maximumSide / longest
      const viewport = page.getViewport({ scale })

      canvas.width = Math.max(1, Math.floor(viewport.width))
      canvas.height = Math.max(1, Math.floor(viewport.height))
      paint(context, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: context, viewport }).promise
      page.cleanup()

      const image = await embedJpeg(out, canvas, jpeg)
      const sheet = out.addPage([base.width, base.height])
      sheet.drawImage(image, { x: 0, y: 0, width: base.width, height: base.height })
    }

    onProgress(source.numPages, source.numPages, 95)
    const saved = await out.save()
    return Uint8Array.from(saved)
  } catch (cause) {
    throw new Error(shrinkError(cause))
  } finally {
    await task.destroy()
  }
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

function paint(context: CanvasRenderingContext2D, width: number, height: number) {
  // Een JPEG kent geen transparantie; zonder witte ondergrond wordt de
  // achtergrond zwart.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
}

function embedJpeg(pdf: PDFDocument, canvas: HTMLCanvasElement, quality: number) {
  return new Promise<PDFImage>((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Kon een pagina niet omzetten naar een afbeelding.'))
          return
        }
        try {
          resolve(await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer())))
        } catch (cause) {
          reject(cause)
        }
      },
      'image/jpeg',
      quality,
    )
  })
}

function openError(cause: unknown) {
  const message = cause instanceof Error ? cause.message.toLowerCase() : ''
  if (message.includes('encrypt')) return 'Een beveiligde PDF gaat niet open.'
  return 'Kon deze PDF niet openen.'
}

function shrinkError(cause: unknown) {
  if (cause instanceof Error && cause.message.includes('beveiligde')) return cause.message
  return 'Kon deze PDF niet verkleinen.'
}
