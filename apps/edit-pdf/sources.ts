import JSZip from 'jszip'
import mammoth from 'mammoth'
import type { PDFDocument } from 'pdf-lib'
import { addImagePage, addPdfPages } from './editor'
import { addTablePages, addTextPages } from './layout'
import { readXlsx } from './xlsx'

const imageExtensions = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])

export const fileAccept = [
  '.pdf',
  'application/pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  '.docx',
  '.xlsx',
  '.xlsm',
].join(',')

export type SourceKind = 'pdf' | 'image' | 'docx' | 'xlsx'

export function sourceKind(file: File): SourceKind | null {
  const extension = ext(file)
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf'
  if (imageExtensions.has(extension)) return 'image'
  if (file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp' || file.type === 'image/gif') return 'image'
  if (extension === 'docx' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx'
  if (
    extension === 'xlsx' ||
    extension === 'xlsm' ||
    file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    file.type === 'application/vnd.ms-excel.sheet.macroEnabled.12'
  ) {
    return 'xlsx'
  }
  return null
}

export function rejectMessage(file: File) {
  const extension = ext(file)
  if (extension === 'doc') return `${file.name} is een ouder Word-bestand. Sla het op als DOCX.`
  if (extension === 'xls') return `${file.name} is een ouder Excel-bestand. Sla het op als XLSX.`
  return `${file.name} is geen PDF, afbeelding, Word- of Excel-bestand.`
}

export async function addFilePages(doc: PDFDocument, file: File, index: number) {
  const kind = sourceKind(file)
  if (kind === 'pdf') return { pages: await addPdfPages(doc, await file.arrayBuffer(), index) }
  if (kind === 'image') {
    const image = await imageBytes(file)
    await addImagePage(doc, image.bytes, image.kind, index)
    return { pages: 1 }
  }
  if (kind === 'docx') {
    const written = await addTextPages(doc, await readDocx(file), index, fileStem(file.name))
    return { pages: written.pages, note: written.note ? `${file.name}: ${written.note}` : undefined }
  }
  if (kind === 'xlsx') {
    const workbook = await readXlsx(await file.arrayBuffer())
    const pages = await addTablePages(doc, workbook.sheets, index, fileStem(file.name))
    return { pages, note: workbook.note ? `${file.name}: ${workbook.note}` : undefined }
  }
  throw new Error(rejectMessage(file))
}

async function readDocx(file: File) {
  const buffer = await file.arrayBuffer()
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    throw new Error('Kon dit Word-bestand niet lezen.')
  }
  if (zip.file('EncryptedPackage')) throw new Error('Dit Word-bestand is beveiligd.')
  try {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer })
    const text = result.value.replace(/\n{3,}/g, '\n\n').trim()
    if (!text) throw new Error('Dit Word-bestand heeft geen tekst.')
    return text
  } catch (cause) {
    if (cause instanceof Error && cause.message === 'Dit Word-bestand heeft geen tekst.') throw cause
    throw new Error('Kon dit Word-bestand niet lezen.')
  }
}

async function imageBytes(file: File) {
  const extension = ext(file)
  if (file.type === 'image/png' || extension === 'png') {
    return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'png' as const }
  }
  if (file.type === 'image/jpeg' || extension === 'jpg' || extension === 'jpeg') {
    return { bytes: new Uint8Array(await file.arrayBuffer()), kind: 'jpg' as const }
  }
  const image = await loadImage(file)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kon de afbeelding niet lezen.')
  context.drawImage(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Kon de afbeelding niet lezen.')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' as const }
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Kon de afbeelding niet lezen.'))
    }
    image.src = url
  })
}

function fileStem(name: string) {
  const stem = name.replace(/\.[^.]+$/, '').trim()
  return stem || 'document'
}

function ext(file: File) {
  const name = file.name.toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1)
}
