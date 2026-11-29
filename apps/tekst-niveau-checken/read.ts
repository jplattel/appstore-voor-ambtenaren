import mammoth from 'mammoth'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'

globalThis.pdfjsWorker = { WorkerMessageHandler }

/* Elke soort platte tekst is welkom: Markdown, TXT, CSV, JSON, noem maar op.
   De app beoordeelt de leesbaarheid van de inhoud en heeft niets aan het
   soort bestand. Een tekstsoort die de browser als text/… aanmerkt, komt er
   ook in, ook als de extentie onbekend is. */
const textExtensions = new Set([
  'txt',
  'text',
  'md',
  'markdown',
  'mdown',
  'mkd',
  'mkdn',
  'rst',
  'log',
  'csv',
  'tsv',
  'json',
  'xml',
  'html',
  'htm',
  'yml',
  'yaml',
  'srt',
  'vtt',
  'tex',
])

export async function readTextFile(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (textExtensions.has(extension) || file.type.toLowerCase().startsWith('text/')) {
    const text = (await file.text()).replace(/^\uFEFF/, '')
    assertText(text, `${file.name} is leeg.`)
    return text
  }
  if (extension === 'docx' || file.type.includes('wordprocessingml')) {
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    assertText(result.value, 'Dit Word-bestand heeft geen tekst.')
    return result.value.trim()
  }
  if (extension === 'pdf' || file.type === 'application/pdf') {
    return readPdf(await file.arrayBuffer())
  }
  if (extension === 'doc' || extension === 'ppt' || extension === 'xls') {
    throw new Error(
      `${file.name} is een ouder Office-bestand. Kies een tekstbestand (TXT, Markdown, CSV, …), een DOCX-bestand of een PDF.`,
    )
  }
  throw new Error(
    `${file.name} is geen tekst-, DOCX- of PDF-bestand. Kies een TXT-, Markdown-, CSV-, DOCX- of PDF-bestand.`,
  )
}

async function readPdf(buffer: ArrayBuffer) {
  const task = getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    useWasm: false,
    disableWorkerRendering: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    verbosity: VerbosityLevel.ERRORS,
  })
  try {
    const pdf = await task.promise
    const pages: string[] = []
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      let line = ''
      const lines: string[] = []
      for (const item of content.items) {
        if (!('str' in item)) continue
        line += item.str
        if (item.hasEOL) {
          lines.push(line)
          line = ''
        }
      }
      if (line) lines.push(line)
      pages.push(lines.join(' ').trim())
      page.cleanup()
    }
    const text = pages.filter(Boolean).join('\n\n').trim()
    assertText(text, 'Deze PDF heeft geen tekst. Een scan of foto van een pagina wordt niet gelezen.')
    return text
  } catch (cause) {
    if (cause instanceof Error && (cause.message.startsWith('Deze PDF') || cause.message.startsWith('Een scan'))) {
      throw cause
    }
    throw new Error('Kon deze PDF niet lezen. Een beveiligde PDF gaat niet open.')
  } finally {
    await task.destroy()
  }
}

function assertText(text: string, message: string) {
  if (text.trim() === '') throw new Error(message)
}
