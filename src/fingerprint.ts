/**
 * Een SHA-256 over de scripts die in deze pagina zelf staan, achter elkaar. Zo
 * is te zien of twee kopieën van de app dezelfde code hebben. Styles blijven
 * erbuiten: een browser of een invoegtoepassing kan er zelf een toevoegen, en
 * dan gaf dezelfde app op twee machines een ander getal.
 *
 * Het getal van het hele bestand kan hier niet staan: dat verandert zodra je
 * het erin zet. Dat getal staat bij de download op de site.
 */
export async function codeFingerprint(): Promise<string | null> {
  const parts: string[] = []
  for (const node of document.querySelectorAll('script')) {
    const script = node as HTMLScriptElement
    if (script.src) continue
    const text = script.textContent
    if (text) parts.push(text)
  }
  const subtle = globalThis.crypto?.subtle
  if (parts.length === 0 || !subtle) return null
  try {
    const bytes = new TextEncoder().encode(parts.join('\n'))
    const digest = await subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  } catch {
    return null
  }
}
