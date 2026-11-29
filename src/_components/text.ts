/* Tekst uit een bestand halen zonder aan te nemen dat het UTF-8 is. Een CSV die
   Excel in het Nederlands opslaat is vaak Windows-1252; met `file.text()` wordt
   "Zoë" dan "Zo?". Eerst wordt UTF-8 streng geprobeerd: lukt dat, dan was het
   bestand echt UTF-8. Anders is Windows-1252 de veilige gok, want daarin staat
   elke byte voor een teken. */
export type TextEncoding = 'auto' | 'utf-8' | 'windows-1252'

export const textEncodings: { value: TextEncoding; label: string }[] = [
  { value: 'auto', label: 'Automatisch (UTF-8 of Excel)' },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'windows-1252', label: 'Windows-1252 (Excel)' },
]

export async function readTextFile(file: File, encoding: TextEncoding = 'auto'): Promise<string> {
  return decodeText(new Uint8Array(await file.arrayBuffer()), encoding)
}

export function decodeText(bytes: Uint8Array, encoding: TextEncoding = 'auto'): string {
  if (bytes.length === 0) return ''
  if (encoding === 'utf-8') return new TextDecoder('utf-8').decode(bytes)
  if (encoding === 'windows-1252') return decodeWindows1252(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return decodeWindows1252(bytes)
  }
}

function decodeWindows1252(bytes: Uint8Array): string {
  try {
    return new TextDecoder('windows-1252').decode(bytes)
  } catch {
    // Een browser zonder dat label: elke byte is dan maar één teken.
    let out = ''
    for (const byte of bytes) out += String.fromCharCode(byte)
    return out
  }
}
