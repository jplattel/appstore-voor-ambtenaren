import { htmlToMarkdown, tidy } from './html'

export type Attachment = {
  name: string
  type: string
  bytes: Uint8Array
  inline: boolean
}

export type MailMessage = {
  id: string
  index: number
  source: string
  subject: string
  from: string
  to: string
  cc: string
  date: Date | null
  dateText: string
  messageId: string
  markdown: string
  attachments: Attachment[]
}

export type ParsedArchive = {
  messages: MailMessage[]
  fileNames: string[]
  skipped: number
  bytes: number
}

export type NamePattern = 'date' | 'number' | 'subject'

export async function parseMboxFiles(
  files: File[],
  onProgress: (text: string) => void,
): Promise<ParsedArchive> {
  const messages: MailMessage[] = []
  let skipped = 0
  let bytes = 0

  for (const file of files) {
    const buffer = new Uint8Array(await file.arrayBuffer())
    bytes += buffer.byteLength
    onProgress(`${file.name} lezen…`)
    const chunks = splitMbox(binaryString(buffer))
    if (chunks.length === 0) continue

    for (let index = 0; index < chunks.length; index += 1) {
      try {
        messages.push(parseMessage(chunks[index], file.name, messages.length + 1))
      } catch {
        skipped += 1
      }
      if (index % 20 === 0) {
        onProgress(`${file.name}: ${index + 1} van ${chunks.length} berichten…`)
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      }
    }
  }

  return { messages, fileNames: files.map((file) => file.name), skipped, bytes }
}

export function planNames(messages: MailMessage[], pattern: NamePattern) {
  const used = new Set<string>()
  const width = Math.max(4, String(messages.length).length)
  return messages.map((message, index) => {
    const subject = safeName(message.subject, 'bericht')
    let base = subject
    if (pattern === 'date') {
      base = message.date ? `${dateKey(message.date)} - ${subject}` : `zonder datum - ${subject}`
    } else if (pattern === 'number') {
      base = `${String(index + 1).padStart(width, '0')} - ${subject}`
    }
    return uniqueName(`${base.slice(0, 90).trim() || 'bericht'}.md`, used)
  })
}

export function zipBaseName(fileNames: string[]) {
  if (fileNames.length === 1) {
    const name = fileNames[0].replace(/\.[^.]+$/, '')
    return safeName(name, 'mbox')
  }
  return 'mbox-archief'
}

function parseMessage(raw: string, source: string, index: number): MailMessage {
  const { headers, body } = splitEntity(raw)
  const get = (name: string) => firstHeader(headers, name)

  const subject = cleanLine(decodeHeader(get('subject'))) || '(geen onderwerp)'
  const from = cleanLine(decodeHeader(get('from'))) || 'Onbekende afzender'
  const to = cleanLine(decodeHeader(get('to')))
  const cc = cleanLine(decodeHeader(get('cc')))
  const rawDate = cleanLine(get('date'))
  const date = parseDate(rawDate)
  const dateText = date
    ? new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : rawDate || 'Geen datum'
  const messageId = cleanLine(get('message-id'))

  const collected = collectEntity(headers, body)
  const markdown = buildMarkdown({
    subject,
    from,
    to,
    cc,
    date,
    rawDate,
    dateText,
    messageId,
    source,
    attachments: collected.attachments,
    body: chooseBody(collected),
  })

  return {
    id: `${index}-${messageId || subject}`,
    index,
    source,
    subject,
    from,
    to,
    cc,
    date,
    dateText,
    messageId,
    markdown,
    attachments: collected.attachments,
  }
}

function buildMarkdown(fields: {
  subject: string
  from: string
  to: string
  cc: string
  date: Date | null
  rawDate: string
  dateText: string
  messageId: string
  source: string
  attachments: Attachment[]
  body: string
}) {
  const lines = ['---', `title: ${yaml(fields.subject)}`, `from: ${yaml(fields.from)}`]
  if (fields.to) lines.push(`to: ${yaml(fields.to)}`)
  if (fields.cc) lines.push(`cc: ${yaml(fields.cc)}`)
  const date = fields.date ? fields.date.toISOString() : fields.rawDate
  if (date) lines.push(`date: ${yaml(date)}`)
  if (fields.messageId) lines.push(`message-id: ${yaml(fields.messageId)}`)
  lines.push(`source: ${yaml(fields.source)}`)
  if (fields.attachments.length > 0) {
    lines.push('attachments:')
    for (const attachment of fields.attachments) lines.push(`  - ${yaml(attachment.name)}`)
  }
  lines.push('---', '', `# ${heading(fields.subject)}`, '')
  if (fields.attachments.length > 0) {
    lines.push(`**Bijlagen:** ${fields.attachments.map((attachment) => attachment.name).join(', ')}`, '')
  }
  lines.push(fields.body || '_Geen leesbare tekst in dit bericht._')
  return `${tidy(lines.join('\n'))}\n`
}

function chooseBody(collected: Collected) {
  const plain = collected.plain.find((text) => text.trim() !== '')
  if (plain) return tidy(plain)
  const html = collected.html.find((text) => text.trim() !== '')
  if (html) {
    try {
      const markdown = htmlToMarkdown(html)
      if (markdown.trim() !== '') return markdown
    } catch {
      return tidy(plainText(html)) || ''
    }
  }
  return tidy(plain ?? '')
}

type Collected = { plain: string[]; html: string[]; attachments: Attachment[] }

function collectEntity(headers: Map<string, string[]>, body: string): Collected {
  const collected: Collected = { plain: [], html: [], attachments: [] }
  collectPart(headers, body, collected, 0)
  return collected
}

function collectPart(headers: Map<string, string[]>, body: string, out: Collected, depth: number) {
  if (depth > 12) return
  const get = (name: string) => firstHeader(headers, name)
  const type = parseContentType(get('content-type') || 'text/plain; charset=us-ascii')
  const disposition = parseParams(get('content-disposition'))
  const rawName = disposition.params['filename*']
    ? decodeRfc2231(disposition.params['filename*'])
    : decodeHeader(disposition.params.filename ?? type.params.name ?? '')
  const filename = cleanLine(rawName)
  const inline = disposition.value === 'inline' || get('content-id') !== ''
  const isAttachment = disposition.value === 'attachment' || (filename !== '' && !type.value.startsWith('multipart/'))

  if (type.value.startsWith('multipart/') && !isAttachment) {
    const boundary = type.params.boundary
    if (!boundary) return
    for (const part of splitMultipart(body, boundary)) {
      const entity = splitEntity(part)
      collectPart(entity.headers, entity.body, out, depth + 1)
    }
    return
  }

  if (isAttachment || type.value === 'message/rfc822') {
    addAttachment(out, body, get('content-transfer-encoding'), filename, type, inline)
    return
  }

  const bytes = decodeTransfer(body, get('content-transfer-encoding'))
  if (type.value === 'text/plain') {
    const text = decodeBytes(bytes, type.params.charset)
    out.plain.push(type.params.format === 'flowed' ? unflow(text, type.params.delsp === 'yes') : text)
    return
  }
  if (type.value === 'text/html') {
    out.html.push(decodeBytes(bytes, type.params.charset))
    return
  }

  addAttachment(out, body, get('content-transfer-encoding'), filename, type, inline)
}

function addAttachment(
  out: Collected,
  body: string,
  encoding: string,
  filename: string,
  type: ParsedType,
  inline: boolean,
) {
  const bytes = decodeTransfer(body, encoding)
  if (bytes.length === 0) return
  const fallback = `bijlage-${out.attachments.length + 1}${extensionFor(type.value)}`
  const name = uniqueAttachment(safeName(filename, fallback), out.attachments)
  out.attachments.push({ name, type: type.value || 'application/octet-stream', bytes, inline })
}

function splitEntity(raw: string) {
  const text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\n+/, '')
  const headerEnd = text.indexOf('\n\n')
  if (headerEnd < 0) {
    if (/^[^\s:]+:/m.test(text.split('\n')[0] ?? '')) return { headers: parseHeaders(text), body: '' }
    return { headers: new Map<string, string[]>(), body: text }
  }
  return { headers: parseHeaders(text.slice(0, headerEnd)), body: text.slice(headerEnd + 2) }
}

function parseHeaders(text: string) {
  const map = new Map<string, string[]>()
  let last: string | null = null
  for (const line of text.split('\n')) {
    if (/^[ \t]/.test(line)) {
      if (last) {
        const values = map.get(last)
        if (values && values.length > 0) values[values.length - 1] = `${values[values.length - 1]} ${line.trim()}`
      }
      continue
    }
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    last = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()
    const values = map.get(last)
    if (values) values.push(value)
    else map.set(last, [value])
  }
  return map
}

function firstHeader(headers: Map<string, string[]>, name: string) {
  return headers.get(name.toLowerCase())?.[0] ?? ''
}

function splitMbox(raw: string) {
  const lines = raw.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
  const starts: number[] = []
  let previousBlank = true
  for (let index = 0; index < lines.length; index += 1) {
    if (previousBlank && isMboxSeparator(lines[index])) starts.push(index)
    previousBlank = lines[index].trim() === ''
  }

  if (starts.length === 0) {
    const firstBreak = raw.indexOf('\n')
    if (raw.startsWith('From ') && firstBreak >= 0) return [unquoteFrom(raw.slice(firstBreak + 1))]
    return raw.trim() === '' ? [] : [unquoteFrom(raw)]
  }

  const messages: string[] = []
  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index]
    const end = starts[index + 1] ?? lines.length
    const chunk = unquoteFrom(lines.slice(start + 1, end).join('\n')).trim()
    if (chunk !== '') messages.push(chunk)
  }
  return messages
}

// mbox bewaart een regel die met "From " begint met een > ervoor. Die haalt de
// app er weer af, zodat de tekst in het Markdown-bestand klopt.
function unquoteFrom(text: string) {
  return text.replace(/^>From /gm, 'From ')
}

function isMboxSeparator(line: string) {
  if (!line.startsWith('From ')) return false
  return (
    /^From \S+\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s/i.test(line) ||
    /^From - /i.test(line) ||
    /^From .*\b(19|20)\d{2}\b/.test(line)
  )
}

function splitMultipart(body: string, boundary: string) {
  const delimiter = `--${boundary}`
  const lines = body.split('\n')
  const parts: string[] = []
  let current: string[] | null = null
  let started = false

  for (const line of lines) {
    const trimmed = line.replace(/[ \t]+$/, '')
    if (trimmed === delimiter) {
      if (current) addPart(parts, current)
      current = []
      started = true
    } else if (trimmed === `${delimiter}--`) {
      if (current) addPart(parts, current)
      current = null
      break
    } else if (started && current) {
      current.push(line)
    }
  }
  if (current) addPart(parts, current)
  return parts
}

function addPart(parts: string[], lines: string[]) {
  while (lines.length > 0 && lines[0].trim() === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  if (lines.length > 0) parts.push(lines.join('\n'))
}

type ParsedType = { value: string; params: Record<string, string> }

function parseContentType(raw: string): ParsedType {
  const parsed = parseParams(raw)
  return { value: parsed.value.toLowerCase(), params: parsed.params }
}

function parseParams(raw: string) {
  const pieces: string[] = []
  let current = ''
  let quoted = false
  let escaped = false
  for (const char of raw) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\' && quoted) {
      escaped = true
      continue
    }
    if (char === '"') quoted = !quoted
    if (char === ';' && !quoted) {
      pieces.push(current)
      current = ''
      continue
    }
    current += char
  }
  pieces.push(current)

  const value = (pieces.shift() ?? '').trim()
  const params: Record<string, string> = {}
  for (const piece of pieces) {
    const equals = piece.indexOf('=')
    if (equals <= 0) continue
    const key = piece.slice(0, equals).trim().toLowerCase()
    let rawValue = piece.slice(equals + 1).trim()
    if (rawValue.startsWith('"') && rawValue.endsWith('"')) rawValue = rawValue.slice(1, -1)
    params[key] = rawValue.replace(/\\"/g, '"')
  }
  return { value, params }
}

function decodeTransfer(body: string, encoding: string) {
  const kind = encoding.trim().toLowerCase()
  if (kind.startsWith('base64')) return base64Bytes(body)
  if (kind === 'quoted-printable') return quotedPrintableBytes(body)
  return latin1Bytes(body)
}

function base64Bytes(input: string) {
  let cleaned = input.replace(/[^A-Za-z0-9+/=]/g, '')
  if (cleaned === '') return new Uint8Array()
  if (cleaned.length % 4 === 2) cleaned += '=='
  else if (cleaned.length % 4 === 3) cleaned += '='
  try {
    const binary = atob(cleaned)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
  } catch {
    return new Uint8Array()
  }
}

function quotedPrintableBytes(input: string) {
  const bytes: number[] = []
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index)
    if (code === 61) {
      const next = input[index + 1]
      const after = input[index + 2]
      if (next === '\n') {
        index += 1
        continue
      }
      if (next === ' ' && after === '\n') {
        index += 2
        continue
      }
      if (isHex(next) && isHex(after)) {
        bytes.push(Number.parseInt(`${next}${after}`, 16))
        index += 2
        continue
      }
    }
    if (code === 13) continue
    bytes.push(code & 0xff)
  }
  return Uint8Array.from(bytes)
}

function latin1Bytes(value: string) {
  const bytes = new Uint8Array(value.length)
  for (let index = 0; index < value.length; index += 1) bytes[index] = value.charCodeAt(index) & 0xff
  return bytes
}

function binaryString(bytes: Uint8Array) {
  let out = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    out += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return out
}

function decodeBytes(bytes: Uint8Array, charset: string | undefined) {
  if (bytes.length === 0) return ''
  const label = normalizeCharset(charset)
  for (const candidate of label === 'utf-8' ? ['utf-8'] : [label, 'utf-8']) {
    try {
      return new TextDecoder(candidate, { fatal: true }).decode(bytes)
    } catch {
      // Probeer de volgende kandidaat.
    }
  }
  try {
    return new TextDecoder('windows-1252').decode(bytes)
  } catch {
    return bytesToText(bytes)
  }
}

function bytesToText(bytes: Uint8Array) {
  let out = ''
  for (const byte of bytes) out += String.fromCharCode(byte)
  return out
}

function normalizeCharset(charset: string | undefined) {
  const label = (charset ?? '').split('*')[0].trim().toLowerCase().replace(/^["']|["']$/g, '')
  if (label === '' || label === 'us-ascii' || label === 'ascii' || label === 'ansi_x3.4-1968') return 'utf-8'
  if (label === 'utf8') return 'utf-8'
  if (label === 'latin1' || label === 'cp1252' || label === 'windows1252') return 'windows-1252'
  return label
}

function decodeHeader(value: string) {
  if (value === '') return ''
  const pattern = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g
  let result = ''
  let cursor = 0
  let previousWasWord = false
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    const before = value.slice(cursor, index)
    if (!(previousWasWord && /^\s*$/.test(before))) result += repairRawHeader(before)
    result += decodeWord(match[1], match[2], match[3], match[0])
    cursor = index + match[0].length
    previousWasWord = true
  }
  result += repairRawHeader(value.slice(cursor))
  return result
}

function repairRawHeader(value: string) {
  if (!/[\u0080-\u00ff]/.test(value)) return value
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(latin1Bytes(value))
  } catch {
    return value
  }
}

function decodeWord(charset: string, kind: string, text: string, original: string) {
  try {
    const bytes = kind.toUpperCase() === 'B'
      ? base64Bytes(text)
      : quotedPrintableBytes(text.replace(/_/g, ' '))
    if (bytes.length === 0 && text !== '') return original
    return decodeBytes(bytes, charset)
  } catch {
    return original
  }
}

function decodeRfc2231(value: string) {
  const match = /^([^']*)'[^']*'(.*)$/.exec(value.trim())
  if (!match) return decodeHeader(value)
  try {
    return decodeURIComponent(match[2])
  } catch {
    return decodeHeader(value)
  }
}

function unflow(text: string, delsp: boolean) {
  const lines = text.split('\n')
  const out: string[] = []
  let buffer = ''
  for (const line of lines) {
    const flows = line.endsWith(' ')
    const content = flows && delsp ? line.slice(0, -1) : line
    buffer += content
    if (!flows) {
      out.push(buffer)
      buffer = ''
    }
  }
  if (buffer !== '') out.push(buffer)
  return out.join('\n')
}

function parseDate(value: string) {
  if (value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function cleanLine(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function plainText(html: string) {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
}

function heading(value: string) {
  return value.replace(/\s+/g, ' ').trim() || '(geen onderwerp)'
}

function yaml(value: string) {
  return JSON.stringify(value)
}

function dateKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}`
}

function safeName(value: string, fallback: string) {
  const cleaned = value
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .trim()
  return cleaned === '' ? fallback : cleaned.slice(0, 120)
}

function uniqueName(name: string, used: Set<string>) {
  const extension = name.toLowerCase().endsWith('.md') ? '.md' : ''
  const base = extension ? name.slice(0, -extension.length) : name
  let candidate = name
  let number = 2
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${number})${extension}`
    number += 1
  }
  used.add(candidate.toLowerCase())
  return candidate
}

function uniqueAttachment(name: string, existing: Attachment[]) {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const extension = dot > 0 ? name.slice(dot) : ''
  let candidate = name
  let number = 2
  while (existing.some((attachment) => attachment.name.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${base} (${number})${extension}`
    number += 1
  }
  return candidate
}

function extensionFor(type: string) {
  const extensions: Record<string, string> = {
    'application/pdf': '.pdf',
    'application/zip': '.zip',
    'application/gzip': '.gz',
    'application/json': '.json',
    'application/msword': '.doc',
    'application/vnd.ms-excel': '.xls',
    'application/vnd.ms-powerpoint': '.ppt',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'application/rtf': '.rtf',
    'application/xml': '.xml',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'text/calendar': '.ics',
    'text/csv': '.csv',
    'text/html': '.html',
    'text/plain': '.txt',
    'message/rfc822': '.eml',
  }
  return extensions[type] ?? '.bin'
}

function isHex(value: string | undefined) {
  return value !== undefined && /^[0-9a-f]$/i.test(value)
}
