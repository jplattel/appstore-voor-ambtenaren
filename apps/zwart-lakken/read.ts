const maxBytes = 20 * 1024 * 1024
const maxChars = 100_000

export type LoadedFile = { kind: 'text'; name: string; text: string }

export async function readSource(file: File): Promise<LoadedFile> {
  if (file.size > maxBytes) throw new Error('Dit bestand is te groot. Het maximum is 20 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension !== 'txt' && extension !== 'md' && extension !== 'text') {
    throw new Error(
      `${file.name} wordt niet ondersteund. Deze app werkt alleen met tekst: plak de tekst in het vak of kies een tekstbestand (.txt of .md).`,
    )
  }
  const text = (await file.text()).replace(/^\uFEFF/, '')
  if (text.trim() === '') throw new Error(`${file.name} heeft geen tekst.`)
  if (text.length > maxChars) throw new Error('Dit document is te lang. Het maximum is 100.000 tekens.')
  return { kind: 'text', name: file.name, text }
}
