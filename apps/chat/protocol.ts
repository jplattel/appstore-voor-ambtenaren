export const maxText = 8000
export const maxFile = 1_500_000

const addrPattern = /^tc[A-Za-z0-9_-]{16,4096}$/

export type HelloPacket = { v: 1; type: 'hello'; replyTo: string; name: string }

export type TextPacket = {
  v: 1
  type: 'text'
  id: string
  text: string
  name: string
  replyTo?: string
  relay?: boolean
}

export type FilePacket = {
  v: 1
  type: 'file'
  id: string
  fileName: string
  mime: string
  data: string
  name: string
  replyTo?: string
  relay?: boolean
}

export type Packet = HelloPacket | TextPacket | FilePacket

export type PlainIncoming = { type: 'plain'; text: string }

export type ChatLine = {
  id: string
  kind: 'you' | 'them' | 'system'
  name: string
  text: string
  file?: { name: string; blob: Blob }
}

export function isAddr(value: string): boolean {
  return addrPattern.test(value)
}

export function parseAddr(value: string): string | null {
  const trimmed = value.trim()
  if (isAddr(trimmed)) return trimmed
  const hashAt = trimmed.indexOf('#')
  const query = hashAt >= 0 ? trimmed.slice(hashAt + 1) : trimmed
  const invite = new URLSearchParams(query).get('invite')?.trim() ?? ''
  return isAddr(invite) ? invite : null
}

export function inviteFromLocation(): string | null {
  return parseAddr(location.hash)
}

export function cleanName(value: string): string {
  return value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40)
}

export function displayName(value: string): string {
  return cleanName(value) || 'Iemand'
}

export function cleanText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim()
}

export function fileNameOf(value: string): string {
  const base = value.split(/[/\\]/).pop() ?? 'bestand'
  const cleaned = base.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120)
  return cleaned || 'bestand'
}

export function encodeBase64(bytes: Uint8Array): string {
  const chunk = 8192
  let binary = ''
  for (let index = 0; index < bytes.length; index += chunk) {
    const slice = bytes.subarray(index, Math.min(index + chunk, bytes.length))
    let part = ''
    for (let cursor = 0; cursor < slice.length; cursor += 1) {
      part += String.fromCharCode(slice[cursor])
    }
    binary += part
  }
  return btoa(binary)
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return copy
}

export function parseIncoming(bytes: Uint8Array): Packet | PlainIncoming | null {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
  } catch {
    return null
  }
  if (!text || text.length > maxText * 4) return null
  if (!text.startsWith('{')) {
    const plain = cleanText(text)
    if (!plain || plain.length > maxText) return null
    return { type: 'plain', text: plain }
  }
  try {
    return parsePacket(JSON.parse(text))
  } catch {
    return null
  }
}

function parsePacket(value: unknown): Packet | null {
  if (typeof value !== 'object' || value === null) return null
  const packet = value as Record<string, unknown>
  if (packet.v !== 1) return null
  const name = cleanName(typeof packet.name === 'string' ? packet.name : '')
  const reply = replyAddr(packet.replyTo)
  if (packet.type === 'hello') {
    if (!reply) return null
    return { v: 1, type: 'hello', replyTo: reply, name }
  }
  const id = typeof packet.id === 'string' ? packet.id.slice(0, 64) : ''
  if (!id) return null
  const relay = packet.relay === true
  const shared = {
    id,
    name,
    ...(reply ? { replyTo: reply } : {}),
    ...(relay ? { relay: true as const } : {}),
  }
  if (packet.type === 'text') {
    const body = cleanText(typeof packet.text === 'string' ? packet.text : '')
    if (!body || body.length > maxText) return null
    return { v: 1, type: 'text', text: body, ...shared }
  }
  if (packet.type === 'file') {
    const fileName = fileNameOf(typeof packet.fileName === 'string' ? packet.fileName : '')
    const mime = cleanMime(typeof packet.mime === 'string' ? packet.mime : '')
    const data = typeof packet.data === 'string' ? packet.data.replace(/\s/g, '') : ''
    if (!data || data.length > 2_100_000) return null
    return { v: 1, type: 'file', fileName, mime, data, ...shared }
  }
  return null
}

function replyAddr(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return isAddr(trimmed) ? trimmed : null
}

function cleanMime(value: string): string {
  const mime = value.trim().slice(0, 120)
  if (/^[\w.+-]+\/[\w.+-]+$/.test(mime)) return mime
  return 'application/octet-stream'
}
