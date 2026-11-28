import JSZip from 'jszip'
import { degrees, PDFDocument, PageSizes } from 'pdf-lib'

const a4: [number, number] = PageSizes.A4

export type PageSummary = {
  widthMm: number
  heightMm: number
  rotation: number
}

export async function openPdf(bytes: ArrayBuffer | Uint8Array) {
  try {
    return await PDFDocument.load(bytes)
  } catch {
    throw new Error('Kon deze PDF niet openen.')
  }
}

export function createPdf() {
  return PDFDocument.create()
}

// getPages() keeps a removed page in its list for a PDF that was loaded from
// bytes, so walk the page tree by index instead: that reflects a delete at once.
export function pageSummaries(doc: PDFDocument): PageSummary[] {
  const summaries: PageSummary[] = []
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const page = doc.getPage(index)
    const rotation = normalize(page.getRotation().angle)
    const { width, height } = page.getSize()
    const turned = rotation === 90 || rotation === 270
    summaries.push({
      widthMm: pointsToMm(turned ? height : width),
      heightMm: pointsToMm(turned ? width : height),
      rotation,
    })
  }
  return summaries
}

export function addBlankPage(doc: PDFDocument, index: number) {
  const size = pageSize(doc, index)
  doc.insertPage(index, size)
}

export async function addPdfPages(doc: PDFDocument, bytes: ArrayBuffer | Uint8Array, index: number) {
  let source: PDFDocument
  try {
    source = await PDFDocument.load(bytes)
  } catch {
    throw new Error('Kon die PDF niet toevoegen.')
  }
  if (source.getPageCount() === 0) throw new Error('Die PDF heeft geen pagina\'s.')
  const copied = await doc.copyPages(source, source.getPageIndices())
  let at = index
  for (const page of copied) {
    doc.insertPage(at, page)
    at += 1
  }
  return copied.length
}

export async function addImagePage(doc: PDFDocument, bytes: Uint8Array, kind: 'png' | 'jpg', index: number) {
  let image
  try {
    image = kind === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
  } catch {
    throw new Error('Kon de afbeelding niet op een pagina zetten.')
  }
  const margin = 36
  const maxWidth = a4[0] - margin * 2
  const maxHeight = a4[1] - margin * 2
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1)
  const width = image.width * scale
  const height = image.height * scale
  const page = doc.insertPage(index, a4)
  page.drawImage(image, {
    x: (a4[0] - width) / 2,
    y: (a4[1] - height) / 2,
    width,
    height,
  })
}

export function rotatePage(doc: PDFDocument, index: number) {
  const page = doc.getPage(index)
  page.setRotation(degrees((normalize(page.getRotation().angle) + 90) % 360))
}

export function movePage(doc: PDFDocument, index: number, direction: -1 | 1) {
  return movePageTo(doc, index, index + direction)
}

/* Naar een plek slepen: het doel is de plek in de lijst zoals je hem ziet, dus
   de pagina komt op die index te staan. Eruit halen en weer invoegen is hoe
   pdf-lib een pagina verplaatst. */
export function movePageTo(doc: PDFDocument, from: number, to: number) {
  const count = doc.getPageCount()
  if (from === to || from < 0 || to < 0) return false
  if (from >= count || to >= count) return false
  const page = doc.getPage(from)
  doc.removePage(from)
  doc.insertPage(to, page)
  return true
}

export function deletePage(doc: PDFDocument, index: number) {
  doc.removePage(index)
}

export function savePdf(doc: PDFDocument) {
  if (doc.getPageCount() === 0) return Promise.reject(new Error('Er is geen pagina om op te slaan.'))
  return doc.save()
}

export async function extractPages(doc: PDFDocument, indices: number[]) {
  if (indices.length === 0) throw new Error('Er is geen pagina om op te slaan.')
  const next = await PDFDocument.create()
  const copied = await next.copyPages(doc, indices)
  for (const page of copied) next.addPage(page)
  return next.save()
}

export async function zipPdfs(files: Array<{ name: string; bytes: Uint8Array }>) {
  const zip = new JSZip()
  for (const file of files) zip.file(file.name, file.bytes)
  return zip.generateAsync({ type: 'blob' })
}

export type RangePart = { from: number; to: number }

/* Reeksen zoals "1-3, 4-6, 7" of "5-" voor de rest. De delen mogen niet
   overlappen: dan zou dezelfde pagina in twee bestanden zitten en is niet meer
   te zien welk deel het origineel is. */
export function parseRanges(text: string, pageCount: number): { ok: true; parts: RangePart[] } | { ok: false; error: string } {
  const chunks = text
    .replace(/[–—]/g, '-')
    .split(/[,;\n]/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
  if (chunks.length === 0) return { ok: false, error: 'Vul minstens één reeks in, bijvoorbeeld 1-3, 4-6.' }
  const parts: RangePart[] = []
  for (const chunk of chunks) {
    const single = /^(\d+)$/.exec(chunk)
    const range = /^(\d*)\s*-\s*(\d*)$/.exec(chunk)
    let from: number
    let to: number
    if (single) {
      from = Number(single[1])
      to = from
    } else if (range && (range[1] !== '' || range[2] !== '')) {
      from = range[1] === '' ? 1 : Number(range[1])
      to = range[2] === '' ? pageCount : Number(range[2])
    } else {
      return { ok: false, error: `“${chunk}” is geen reeks. Gebruik bijvoorbeeld 1-3 of 5.` }
    }
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > pageCount) {
      return { ok: false, error: `“${chunk}” valt buiten de PDF van ${pageCount} ${pageCount === 1 ? 'pagina' : "pagina's"}.` }
    }
    if (from > to) return { ok: false, error: `“${chunk}” begint na het laatste paginanummer.` }
    parts.push({ from, to })
  }
  const sorted = [...parts].sort((left, right) => left.from - right.from)
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].from <= sorted[index - 1].to) {
      return { ok: false, error: 'De reeksen mogen elkaar niet overlappen.' }
    }
  }
  return { ok: true, parts }
}


function pageSize(doc: PDFDocument, index: number): [number, number] {
  const previous = index > 0 ? doc.getPage(index - 1) : doc.getPageCount() > 0 ? doc.getPage(0) : null
  if (!previous) return a4
  const { width, height } = previous.getSize()
  return [width, height]
}

function pointsToMm(points: number) {
  return Math.round((points / 72) * 25.4)
}

function normalize(angle: number) {
  return ((angle % 360) + 360) % 360
}
