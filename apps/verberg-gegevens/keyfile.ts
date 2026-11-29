import type { TableSnapshot } from './rampart/session'

/* Het sleutelbestand: de koppeling tussen placeholders en echte waarden, zodat
   je een gesprek van gisteren morgen nog kunt terugzetten. Dat bestand bevat
   precies de gegevens die je wilde verbergen, dus het gaat nooit onversleuteld
   de deur uit. Het wachtwoord kiest de gebruiker; zonder dat wachtwoord is het
   bestand niets meer dan ruis.

   PBKDF2 met een hoge teller maakt het raden van een wachtwoord duur. AES-GCM
   bewaart daarnaast of het bestand niet is aangepast: een geknoeid bestand
   opent niet, in plaats van stilletjes verkeerde waarden terug te zetten. */

const fileKind = 'verberg-gegevens-sleutel'
const fileVersion = 1
const iterations = 310_000

type Sealed = {
  kind: string
  version: number
  kdf: 'PBKDF2-SHA-256'
  iterations: number
  salt: string
  iv: string
  data: string
}

export async function sealKey(snapshot: TableSnapshot, password: string): Promise<Blob> {
  await checkCrypto()
  checkPassword(password)
  if (snapshot.forward.length === 0) {
    throw new Error('Er is nog niets om te bewaren. Verberg eerst een tekst met namen of nummers.')
  }
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password, salt, ['encrypt'])
  const plain = new TextEncoder().encode(JSON.stringify(snapshot))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain))
  const sealed: Sealed = {
    kind: fileKind,
    version: fileVersion,
    kdf: 'PBKDF2-SHA-256',
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(data),
  }
  return new Blob([JSON.stringify(sealed, null, 2)], { type: 'application/json' })
}

export async function openKey(file: File, password: string): Promise<TableSnapshot> {
  await checkCrypto()
  checkPassword(password)
  let sealed: Sealed
  try {
    sealed = JSON.parse(await file.text()) as Sealed
  } catch {
    throw new Error('Dit is geen sleutelbestand van deze app.')
  }
  if (sealed?.kind !== fileKind || sealed.version !== fileVersion) {
    throw new Error('Dit is geen sleutelbestand van deze app.')
  }
  try {
    const key = await derive(password, fromBase64(sealed.salt), ['decrypt'])
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(sealed.iv) },
      key,
      fromBase64(sealed.data),
    )
    return parseSnapshot(JSON.parse(new TextDecoder().decode(plain)))
  } catch {
    // Een verkeerd wachtwoord en een beschadigd bestand geven hier hetzelfde
    // signaal; ze zijn voor de gebruiker ook niet te onderscheiden.
    throw new Error('Het wachtwoord klopt niet, of het sleutelbestand is beschadigd.')
  }
}

function checkPassword(password: string) {
  if (password.trim().length < 8) {
    throw new Error('Kies een wachtwoord van minstens acht tekens. Bewaar het apart van het sleutelbestand.')
  }
}

async function checkCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Versleutelen lukt niet in deze browser. Gebruik een recente Chrome, Edge, Firefox of Safari.')
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, usages: KeyUsage[]) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  )
}

/** Alleen de vorm controleren; `SessionEntityTable.restore` controleert elk paar. */
function parseSnapshot(value: unknown): TableSnapshot {
  if (typeof value !== 'object' || value === null) throw new Error('invalid')
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.forward) || !Array.isArray(record.reverse) || !Array.isArray(record.counters)) {
    throw new Error('invalid')
  }
  return {
    forward: record.forward as [string, string][],
    reverse: record.reverse as [string, string][],
    counters: record.counters as [string, number][],
  }
}

function toBase64(bytes: Uint8Array) {
  let binary = ''
  // In stukken, want `String.fromCharCode(...bytes)` loopt bij een groot
  // bestand tegen de stapelgrens aan.
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}
