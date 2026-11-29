import { readTextFile } from '@shared/_components'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'

globalThis.pdfjsWorker = { WorkerMessageHandler }

type Kind = 'text' | 'docx' | 'pdf' | 'pptx'

export async function readDocument(file: File) {
  const kind = detect(file)
  if (!kind) throw new Error(unsupported(file.name))
  if (kind === 'text') {
    // Een tekstbestand uit een oude Windows-map of uit Excel is niet altijd
    // UTF-8. De gedeelde lezer probeert UTF-8 en valt anders terug op
    // Windows-1252, zodat "Zoë" geen "Zo?" wordt.
    const text = (await readTextFile(file)).replace(/^\uFEFF/, '')
    assertText(text, `${file.name} heeft geen tekst.`)
    return text
  }
  const buffer = await file.arrayBuffer()
  if (kind === 'docx') return readDocx(buffer)
  if (kind === 'pdf') return readPdf(buffer)
  return readPptx(buffer)
}

function detect(file: File): Kind | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'txt' || extension === 'md' || extension === 'text') return 'text'
  if (extension === 'docx' || file.type.includes('wordprocessingml')) return 'docx'
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf'
  if (extension === 'pptx' || file.type.includes('presentationml')) return 'pptx'
  return null
}

function unsupported(filename: string) {
  const extension = filename.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'doc' || extension === 'ppt') {
    return `${filename} is een ouder Office-bestand. Deze app leest TXT, Markdown, DOCX, PDF en PPTX.`
  }
  return `${filename} is geen TXT, Markdown, DOCX, PDF of PPTX.`
}

async function readDocx(buffer: ArrayBuffer) {
  const result = await mammoth.extractRawText({ arrayBuffer: buffer })
  const text = result.value.trim()
  assertText(text, 'Dit Word-bestand heeft geen tekst.')
  return text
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
      pages.push(lines.join('\n').trim())
    }
    const text = pages.filter(Boolean).join('\n\n').trim()
    assertText(text, 'Deze PDF heeft geen tekst. Een scan of foto van een pagina wordt niet gelezen.')
    return text
  } finally {
    await task.destroy()
  }
}

async function readPptx(buffer: ArrayBuffer) {
  const zip = await JSZip.loadAsync(buffer)
  const names = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((left, right) => slideNumber(left) - slideNumber(right))
  if (names.length === 0) throw new Error('Dit PowerPoint-bestand heeft geen dia\'s.')
  const slides: string[] = []
  for (const name of names) {
    const xml = await zip.files[name].async('string')
    const bits = [...xml.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((match) => decodeXml(match[1]))
    const text = bits.join(' ').replace(/\s+/g, ' ').trim()
    slides.push(`Dia ${slideNumber(name)}\n${text || '(geen tekst)'}`)
  }
  const text = slides.join('\n\n')
  assertText(slides.some((slide) => !slide.endsWith('(geen tekst)')) ? text : '', 'Dit PowerPoint-bestand heeft geen tekst op de dia\'s.')
  return text
}

function slideNumber(name: string) {
  const match = name.match(/slide(\d+)\.xml/)
  return match ? Number(match[1]) : 0
}

function decodeXml(value: string) {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
}

function assertText(text: string, message: string) {
  if (text.trim() === '') throw new Error(message)
}
