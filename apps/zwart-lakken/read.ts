import { loadDocx, type DocxSource } from './docx'
import { loadPdf, type PdfSource } from './pdf'

const maxBytes = 20 * 1024 * 1024
const maxChars = 100_000

export type LoadedFile =
  | { kind: 'text'; name: string; text: string }
  | { kind: 'docx'; name: string; text: string; source: DocxSource }
  | { kind: 'pdf'; name: string; text: string; source: PdfSource }

export async function readSource(file: File): Promise<LoadedFile> {
  if (file.size > maxBytes) throw new Error('Dit bestand is te groot. Het maximum is 20 MB.')
  const kind = kindOf(file)
  if (kind === 'text') {
    const text = (await file.text()).replace(/^\uFEFF/, '')
    if (text.trim() === '') throw new Error(`${file.name} heeft geen tekst.`)
    assertLength(text)
    return { kind, name: file.name, text }
  }
  if (!kind) throw new Error(unsupported(file.name))
  const buffer = await file.arrayBuffer()
  if (kind === 'docx') {
    const source = await loadDocx(buffer)
    assertLength(source.text)
    return { kind, name: file.name, text: source.text, source }
  }
  const source = await loadPdf(new Uint8Array(buffer))
  assertLength(source.text)
  return { kind, name: file.name, text: source.text, source }
}

function kindOf(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'txt' || extension === 'md' || extension === 'text') return 'text' as const
  if (extension === 'docx' || extension === 'docm' || file.type.includes('wordprocessingml')) return 'docx' as const
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf' as const
  return null
}

function unsupported(name: string) {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'doc') return `${name} is een oud Word-bestand. Sla het op als .docx.`
  if (extension === 'ppt' || extension === 'pptx') return `${name} wordt niet gelakt. Gebruik een PDF of een Word-bestand.`
  return `${name} is geen PDF of Word-bestand.`
}

function assertLength(text: string) {
  if (text.length > maxChars) throw new Error('Dit document is te lang. Het maximum is 100.000 tekens.')
}
