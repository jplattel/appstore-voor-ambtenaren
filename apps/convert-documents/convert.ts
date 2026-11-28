import { pdfSafe } from '@shared/_components'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { getDocument, VerbosityLevel } from 'pdfjs-dist'
import { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs'
import type { InputKind, OutputId } from './formats'

globalThis.pdfjsWorker = { WorkerMessageHandler }

export type Converted = {
  blob: Blob
  preview: string
}

export async function convertDocument(file: File, kind: InputKind, output: OutputId): Promise<Converted> {
  const buffer = await file.arrayBuffer()
  if (kind === 'docx' && output === 'html') return docxToHtml(buffer)
  if (kind === 'docx' && output === 'md') return docxToMarkdown(buffer)
  if (kind === 'docx' && output === 'txt') return docxToText(buffer)
  if (kind === 'docx' && output === 'pdf') return textToPdf(await readDocxText(buffer))
  if (kind === 'pdf' && output === 'txt') return textFile(await readPdfText(buffer))
  if (kind === 'pdf' && output === 'md') return markdownFile(pdfMarkdown(await readPdfPages(buffer)))
  if (kind === 'pdf' && output === 'docx') return textToDocx(await readPdfText(buffer))
  if (kind === 'pptx' && output === 'txt') return textFile(slidesToText(await readPptxSlides(buffer)))
  if (kind === 'pptx' && output === 'md') return markdownFile(slidesToMarkdown(await readPptxSlides(buffer)))
  if (kind === 'pptx' && output === 'pdf') return textToPdf(slidesToText(await readPptxSlides(buffer)))
  throw new Error('Die omzetting is niet beschikbaar.')
}

export async function zipFiles(files: Array<{ name: string; blob: Blob }>) {
  const zip = new JSZip()
  for (const file of files) zip.file(file.name, file.blob)
  return zip.generateAsync({ type: 'blob' })
}

async function docxToHtml(buffer: ArrayBuffer): Promise<Converted> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
  const body = result.value.replace(/<img\b[^>]*>/gi, '').trim()
  assertText(body, 'Dit Word-bestand heeft geen tekst om om te zetten.')
  const html = `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8" />
  <title>Document</title>
</head>
<body>
${body}
</body>
</html>
`
  return {
    blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
    preview: body,
  }
}

async function docxToMarkdown(buffer: ArrayBuffer): Promise<Converted> {
  const convertToMarkdown = (
    mammoth as unknown as {
      convertToMarkdown: (
        input: { arrayBuffer: ArrayBuffer },
        options?: { convertImage?: ReturnType<typeof mammoth.images.imgElement> },
      ) => Promise<{ value: string }>
    }
  ).convertToMarkdown
  const result = await convertToMarkdown(
    { arrayBuffer: buffer },
    { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) },
  )
  const text = result.value.trim()
  assertText(text, 'Dit Word-bestand heeft geen tekst om om te zetten.')
  return markdownFile(text)
}

async function docxToText(buffer: ArrayBuffer): Promise<Converted> {
  const text = await readDocxText(buffer)
  return {
    blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
    preview: text,
  }
}

async function readDocxText(buffer: ArrayBuffer) {
  const result = await mammoth.extractRawText({ arrayBuffer: buffer })
  const text = result.value.trim()
  assertText(text, 'Dit Word-bestand heeft geen tekst om om te zetten.')
  return text
}

async function readPdfText(buffer: ArrayBuffer) {
  const pages = await readPdfPages(buffer)
  return pages.filter(Boolean).join('\n\n').trim()
}

function pdfMarkdown(pages: string[]) {
  return pages.map((page, index) => `## Pagina ${index + 1}\n\n${page || '(geen tekst)'}`).join('\n\n')
}

async function readPdfPages(buffer: ArrayBuffer) {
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
    assertText(pages.filter(Boolean).join(''), 'Deze PDF heeft geen tekst om te kopiëren. Een scan of foto van een pagina wordt niet gelezen.')
    return pages
  } finally {
    await task.destroy()
  }
}

async function readPptxSlides(buffer: ArrayBuffer) {
  const zip = await JSZip.loadAsync(buffer)
  const names = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((left, right) => slideNumber(left) - slideNumber(right))
  if (names.length === 0) throw new Error('Dit PowerPoint-bestand heeft geen dia\'s.')
  const slides: Array<{ number: number; text: string }> = []
  for (const name of names) {
    const xml = await zip.files[name].async('string')
    const bits = [...xml.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((match) => decodeXml(match[1]))
    slides.push({
      number: slideNumber(name),
      text: bits.join(' ').replace(/\s+/g, ' ').trim(),
    })
  }
  assertText(
    slides.some((slide) => slide.text !== '') ? 'text' : '',
    'Dit PowerPoint-bestand heeft geen tekst op de dia\'s.',
  )
  return slides
}

function slidesToText(slides: Array<{ number: number; text: string }>) {
  return slides.map((slide) => `Dia ${slide.number}\n${slide.text || '(geen tekst)'}`).join('\n\n')
}

function slidesToMarkdown(slides: Array<{ number: number; text: string }>) {
  return slides.map((slide) => `## Dia ${slide.number}\n\n${slide.text || '(geen tekst)'}`).join('\n\n')
}

function textFile(text: string): Converted {
  return {
    blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
    preview: text,
  }
}

function markdownFile(text: string): Converted {
  return {
    blob: new Blob([text], { type: 'text/markdown;charset=utf-8' }),
    preview: text,
  }
}

async function textToPdf(text: string): Promise<Converted> {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const fontSize = 11
  const margin = 50
  const width = 595.28
  const height = 841.89
  const maxWidth = width - margin * 2
  const lineHeight = fontSize * 1.4
  const lines = wrapPdfLines(text, (line) => font.widthOfTextAtSize(pdfSafe(line), fontSize), maxWidth)
  let page = pdf.addPage([width, height])
  let y = height - margin
  for (const line of lines) {
    if (y < margin) {
      page = pdf.addPage([width, height])
      y = height - margin
    }
    page.drawText(pdfSafe(line), {
      x: margin,
      y,
      size: fontSize,
      font,
      color: rgb(0.11, 0.09, 0.09),
    })
    y -= lineHeight
  }
  const bytes = await pdf.save()
  return {
    blob: new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
    preview: text,
  }
}

async function textToDocx(text: string): Promise<Converted> {
  const paragraphs = text.split(/\n/).map((line) => new Paragraph({ children: [new TextRun(line)] }))
  const doc = new Document({
    sections: [{ children: paragraphs.length > 0 ? paragraphs : [new Paragraph('')] }],
  })
  const blob = await Packer.toBlob(doc)
  return { blob, preview: text }
}

function wrapPdfLines(text: string, widthOf: (line: string) => number, maxWidth: number) {
  const lines: string[] = []
  for (const raw of text.split(/\n/)) {
    const words = raw.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (widthOf(next) <= maxWidth) {
        current = next
        continue
      }
      if (current) lines.push(current)
      current = word
    }
    if (current) lines.push(current)
  }
  return lines.length > 0 ? lines : ['']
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
