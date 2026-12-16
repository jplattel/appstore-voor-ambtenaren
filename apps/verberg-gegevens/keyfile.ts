import type { TableSnapshot } from './rampart/session'

/* Het sleutelbestand: de koppeling tussen placeholders en echte waarden, zodat
   je een gesprek van gisteren morgen nog kunt terugzetten. Dat bestand bevat
   precies de gegevens die je wilde verbergen, dus het gaat nooit onversleuteld
   de deur uit. Het wachtwoord kiest de gebruiker; zonder dat wachtwoord is het
   bestand niets meer dan ruis.

   Versie 2 gebruikt PBKDF2-HMAC-SHA-512 met 310.000 tellers (boven de 210.000
   die OWASP voor SHA-512 noemt), een zout van 32 bytes en AES-GCM-256. De kop
   van het bestand (versie, KDF, tellers, zout, iv) gaat als additionalData
   mee in AES-GCM, zodat ook daaraan niet te knoeien valt. Oude bestanden
   (versie 1, PBKDF2-HMAC-SHA-256 met 310.000 tellers) blijven te openen. */

const fileKind = 'verberg-gegevens-sleutel'
const fileVersion = 2
const saltBytes = 32
const ivBytes = 12

type Kdf = {
  name: 'PBKDF2-SHA-256' | 'PBKDF2-SHA-512'
  hash: 'SHA-256' | 'SHA-512'
  iterations: number
}

const currentKdf: Kdf = { name: 'PBKDF2-SHA-512', hash: 'SHA-512', iterations: 310_000 }
const legacyKdf: Kdf = { name: 'PBKDF2-SHA-256', hash: 'SHA-256', iterations: 310_000 }

type Sealed = {
  kind: string
  version: number
  kdf: string
  iterations: number
  salt: string
  iv: string
  data: string
}

const ruleBody = '10 tekens, met minstens één cijfer en één teken dat geen letter of cijfer is'

export const passwordRule = `Kies een wachtwoord van ${ruleBody}.`
export const passwordHint = `Minstens ${ruleBody}.`

export function passwordIsStrong(password: string) {
  return [...password].length >= 10 && /\p{N}/u.test(password) && /[^\p{L}\p{N}]/u.test(password)
}

export async function sealKey(snapshot: TableSnapshot, password: string): Promise<Blob> {
  await checkCrypto()
  if (!passwordIsStrong(password)) throw new Error(passwordRule)
  if (snapshot.forward.length === 0) {
    throw new Error('Er is nog niets om te bewaren. Verberg eerst een tekst met namen of nummers.')
  }
  const salt = crypto.getRandomValues(new Uint8Array(saltBytes))
  const iv = crypto.getRandomValues(new Uint8Array(ivBytes))
  const header = {
    kind: fileKind,
    version: fileVersion,
    kdf: currentKdf.name,
    iterations: currentKdf.iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
  }
  const key = await derive(password, salt, currentKdf, ['encrypt'])
  const plain = new TextEncoder().encode(JSON.stringify(snapshot))
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: headerBytes(header) }, key, plain),
  )
  const sealed: Sealed = { ...header, data: toBase64(data) }
  return new Blob([JSON.stringify(sealed, null, 2)], { type: 'application/json' })
}

export async function openKey(file: File, password: string): Promise<TableSnapshot> {
  await checkCrypto()
  let sealed: Sealed
  try {
    sealed = JSON.parse(await file.text()) as Sealed
  } catch {
    throw new Error('Dit is geen sleutelbestand van deze app.')
  }
  if (sealed?.kind !== fileKind) {
    throw new Error('Dit is geen sleutelbestand van deze app.')
  }
  const kdf = kdfFor(sealed)
  checkPassword(password, sealed.version)
  try {
    const salt = fromBase64(sealed.salt)
    const iv = fromBase64(sealed.iv)
    if (iv.length !== ivBytes) throw new Error('invalid')
    if (sealed.version >= 2 && salt.length !== saltBytes) throw new Error('invalid')
    const key = await derive(password, salt, kdf, ['decrypt'])
    const params: AesGcmParams = { name: 'AES-GCM', iv }
    if (sealed.version >= 2) params.additionalData = headerBytes(sealed)
    const plain = await crypto.subtle.decrypt(params, key, fromBase64(sealed.data))
    return parseSnapshot(JSON.parse(new TextDecoder().decode(plain)))
  } catch {
    // Een verkeerd wachtwoord en een beschadigd bestand geven hier hetzelfde
    // signaal; ze zijn voor de gebruiker ook niet te onderscheiden.
    throw new Error('Het wachtwoord klopt niet, of het sleutelbestand is beschadigd.')
  }
}

/* De kop van versie 2 is geen geheim, maar hij hoort wel bij de ciphertext.
   Zo kan niemand het bestand naar een zwakkere KDF of minder tellers zetten. */
function headerBytes(sealed: Pick<Sealed, 'version' | 'kdf' | 'iterations' | 'salt' | 'iv'>) {
  return new TextEncoder().encode(
    `${fileKind}|${sealed.version}|${sealed.kdf}|${sealed.iterations}|${sealed.salt}|${sealed.iv}`,
  )
}

function kdfFor(sealed: Sealed): Kdf {
  const legacy =
    sealed.version === 1 && sealed.kdf === legacyKdf.name && sealed.iterations === legacyKdf.iterations
  const current =
    sealed.version === 2 && sealed.kdf === currentKdf.name && sealed.iterations === currentKdf.iterations
  if (!legacy && !current) {
    throw new Error('Dit is geen sleutelbestand van deze app.')
  }
  return legacy ? legacyKdf : currentKdf
}

function checkPassword(password: string, version: number) {
  if (version === 1) {
    if (password.trim().length < 8) {
      throw new Error('Kies een wachtwoord van minstens acht tekens. Bewaar het apart van het sleutelbestand.')
    }
    return
  }
  if (!passwordIsStrong(password)) throw new Error(passwordRule)
}

async function checkCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Versleutelen lukt niet in deze browser. Gebruik een recente Chrome, Edge, Firefox of Safari.')
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, kdf: Kdf, usages: KeyUsage[]) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: kdf.iterations, hash: kdf.hash },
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
