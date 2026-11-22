import type { MailAddress, ParsedMail } from './mbox'

export type Bucket = { key: string; label: string; count: number }

export type Ranked = { key: string; label: string; sub: string; count: number }

export type WordCount = { word: string; count: number }

export type AttachmentGroup = { label: string; count: number; bytes: number }

export type Thread = { subject: string; count: number; last: Date | null; lastText: string }

export type Filter = { from: string; to: string; person: string; subject: string }

export type Stats = {
  count: number
  bytes: number
  senderCount: number
  recipientCount: number
  domainCount: number
  attachmentCount: number
  attachmentBytes: number
  first: Date | null
  last: Date | null
  spanDays: number
  monthSpan: number
  activeDays: number
  busiest: { label: string; count: number } | null
  replyCount: number
  medianResponse: number | null
  sent: number
  received: number
  ownKnown: boolean
  monthBuckets: Bucket[]
  yearBuckets: Bucket[]
  weekdays: Bucket[]
  hours: Bucket[]
  topSenders: Ranked[]
  topRecipients: Ranked[]
  topDomains: Ranked[]
  words: WordCount[]
  attachmentGroups: AttachmentGroup[]
  threads: Thread[]
  largest: ParsedMail[]
}

const dayMs = 86_400_000
const rankLimit = 12
const wordLimit = 24

const monthFormat = new Intl.DateTimeFormat('nl-NL', { month: 'short', year: 'numeric' })
const monthShort = new Intl.DateTimeFormat('nl-NL', { month: 'short' })
const dayFormat = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium' })

const weekdayLabels = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']
const weekdayNames = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag']

export function filterMessages(messages: ParsedMail[], filter: Filter) {
  const person = filter.person.trim().toLowerCase()
  const subject = filter.subject.trim().toLowerCase()
  const start = filter.from === '' ? null : new Date(`${filter.from}T00:00:00`).getTime()
  const end = filter.to === '' ? null : new Date(`${filter.to}T23:59:59.999`).getTime()

  return messages.filter((mail) => {
    if (person !== '') {
      const people = [mail.from, ...mail.to, ...mail.cc]
      if (!people.some((address) => matchesPerson(address, person))) return false
    }
    if (subject !== '' && !mail.subject.toLowerCase().includes(subject)) return false
    if (start !== null || end !== null) {
      if (!mail.date) return false
      const time = mail.date.getTime()
      if (start !== null && time < start) return false
      if (end !== null && time > end) return false
    }
    return true
  })
}

function matchesPerson(address: MailAddress, needle: string) {
  return (
    address.address.toLowerCase().includes(needle) || address.name.toLowerCase().includes(needle)
  )
}

export function computeStats(messages: ParsedMail[], own: Set<string>): Stats {
  const senders = new Map<string, { label: string; sub: string; count: number }>()
  const recipients = new Map<string, { label: string; sub: string; count: number }>()
  const domains = new Map<string, number>()
  const words = new Map<string, number>()
  const attachments = new Map<string, AttachmentGroup>()
  const threads = new Map<string, { subject: string; count: number; last: Date | null }>()
  const days = new Map<string, number>()
  const hours = new Array<number>(24).fill(0)
  const weekdays = new Array<number>(7).fill(0)
  const byId = new Map<string, Date>()

  let bytes = 0
  let attachmentCount = 0
  let attachmentBytes = 0
  let replyCount = 0
  let sent = 0
  let received = 0
  let first: Date | null = null
  let last: Date | null = null

  // De namen van de deelnemers zeggen niets over het onderwerp van het archief.
  // Ze worden daarom uit de woordtelling gehouden: "Bram" en "Sanne" zijn geen
  // thema's, maar aanheffen.
  const names = new Set<string>()
  for (const mail of messages) {
    collectName(names, mail.from)
    for (const address of [...mail.to, ...mail.cc]) collectName(names, address)
  }

  for (const mail of messages) {
    bytes += mail.bytes
    if (mail.date) {
      if (!first || mail.date < first) first = mail.date
      if (!last || mail.date > last) last = mail.date
      const hour = mail.date.getHours()
      hours[hour] += 1
      weekdays[(mail.date.getDay() + 6) % 7] += 1
      const key = dayKey(mail.date)
      days.set(key, (days.get(key) ?? 0) + 1)
    }

    const sender = senders.get(mail.from.address) ?? {
      label: mail.from.name,
      sub: mail.from.address,
      count: 0,
    }
    sender.count += 1
    senders.set(mail.from.address, sender)
    countDomain(domains, mail.from.domain)

    for (const address of [...mail.to, ...mail.cc]) {
      const entry = recipients.get(address.address) ?? {
        label: address.name,
        sub: address.address,
        count: 0,
      }
      entry.count += 1
      recipients.set(address.address, entry)
      countDomain(domains, address.domain)
    }

    if (own.has(mail.from.address)) sent += 1
    if ([...mail.to, ...mail.cc].some((address) => own.has(address.address))) received += 1

    for (const attachment of mail.attachments) {
      attachmentCount += 1
      attachmentBytes += attachment.bytes
      const label = attachmentLabel(attachment.type)
      const group = attachments.get(label) ?? { label, count: 0, bytes: 0 }
      group.count += 1
      group.bytes += attachment.bytes
      attachments.set(label, group)
    }

    if (mail.inReplyTo !== '') replyCount += 1

    const id = normalizeId(mail.messageId)
    if (id !== '' && mail.date && !byId.has(id)) byId.set(id, mail.date)

    const key = subjectKey(mail.subject)
    const thread = threads.get(key) ?? { subject: mail.subject.trim(), count: 0, last: null }
    thread.count += 1
    if (mail.date && (!thread.last || mail.date > thread.last)) thread.last = mail.date
    threads.set(key, thread)

    countWords(mail.bodyText, words, names)
  }

  const responseTimes: number[] = []
  for (const mail of messages) {
    if (mail.inReplyTo === '' || !mail.date) continue
    const parent = byId.get(normalizeId(mail.inReplyTo))
    if (!parent) continue
    const minutes = (mail.date.getTime() - parent.getTime()) / 60_000
    if (minutes > 0 && minutes < 60 * 24 * 60) responseTimes.push(minutes)
  }

  let busiest: { label: string; count: number } | null = null
  for (const [key, count] of days) {
    if (busiest === null || count > busiest.count) {
      const date = new Date(`${key}T12:00:00`)
      busiest = { label: dayFormat.format(date), count }
    }
  }

  const monthBuckets = buildMonths(messages, first, last)
  const yearBuckets = buildYears(messages, first, last)
  const spanDays = first && last ? Math.max(1, Math.round((last.getTime() - first.getTime()) / dayMs)) : 0
  const monthSpan =
    first && last ? (last.getFullYear() - first.getFullYear()) * 12 + (last.getMonth() - first.getMonth()) + 1 : 0

  return {
    count: messages.length,
    bytes,
    senderCount: senders.size,
    recipientCount: recipients.size,
    domainCount: domains.size,
    attachmentCount,
    attachmentBytes,
    first,
    last,
    spanDays,
    monthSpan,
    activeDays: days.size,
    busiest,
    replyCount,
    medianResponse: median(responseTimes),
    sent,
    received,
    ownKnown: own.size > 0,
    monthBuckets,
    yearBuckets,
    weekdays: weekdays.map((count, index) => ({
      key: String(index + 1),
      label: weekdayLabels[index],
      count,
    })),
    hours: hours.map((count, index) => ({
      key: String(index),
      label: String(index).padStart(2, '0'),
      count,
    })),
    topSenders: ranked(senders),
    topRecipients: ranked(recipients),
    topDomains: [...domains.entries()]
      .map(([key, count]) => ({ key, label: key, sub: '', count }))
      .sort(byCount)
      .slice(0, rankLimit),
    words: [...words.entries()]
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
      .slice(0, wordLimit),
    attachmentGroups: [...attachments.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label),
    ),
    threads: [...threads.values()]
      .map((thread) => ({
        subject: thread.subject,
        count: thread.count,
        last: thread.last,
        lastText: thread.last ? dayFormat.format(thread.last) : 'Geen datum',
      }))
      .sort((a, b) => b.count - a.count || (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0))
      .slice(0, rankLimit),
    largest: [...messages].sort((a, b) => b.bytes - a.bytes).slice(0, 10),
  }
}

function ranked(map: Map<string, { label: string; sub: string; count: number }>): Ranked[] {
  return [...map.entries()]
    .map(([key, entry]) => ({ key, label: entry.label, sub: entry.sub, count: entry.count }))
    .sort(byCount)
    .slice(0, rankLimit)
}

function byCount(a: { count: number; label: string }, b: { count: number; label: string }) {
  return b.count - a.count || a.label.localeCompare(b.label)
}

function countDomain(map: Map<string, number>, domain: string) {
  if (domain === '') return
  map.set(domain, (map.get(domain) ?? 0) + 1)
}

function buildMonths(messages: ParsedMail[], first: Date | null, last: Date | null): Bucket[] {
  if (!first || !last) return []
  const counts = new Map<string, number>()
  for (const mail of messages) {
    if (!mail.date) continue
    const key = monthKey(mail.date)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const buckets: Bucket[] = []
  const cursor = new Date(first.getFullYear(), first.getMonth(), 1)
  const stop = new Date(last.getFullYear(), last.getMonth(), 1)
  while (cursor <= stop) {
    const key = monthKey(cursor)
    // De jaargang staat in de kop van de grafiek. Alleen de eerste maand en
    // elke januari noemen het jaar, zodat de labels op een telefoon passen.
    const label =
      buckets.length === 0 || cursor.getMonth() === 0
        ? monthFormat.format(cursor)
        : monthShort.format(cursor)
    buckets.push({ key, label, count: counts.get(key) ?? 0 })
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return buckets
}

function buildYears(messages: ParsedMail[], first: Date | null, last: Date | null): Bucket[] {
  if (!first || !last) return []
  const counts = new Map<number, number>()
  for (const mail of messages) {
    if (!mail.date) continue
    counts.set(mail.date.getFullYear(), (counts.get(mail.date.getFullYear()) ?? 0) + 1)
  }
  const buckets: Bucket[] = []
  for (let year = first.getFullYear(); year <= last.getFullYear(); year += 1) {
    buckets.push({ key: String(year), label: String(year), count: counts.get(year) ?? 0 })
  }
  return buckets
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`
}

function normalizeId(value: string) {
  const match = /<([^<>]+)>/.exec(value)
  return (match ? match[1] : value).trim().toLowerCase()
}

function subjectKey(subject: string) {
  const prefix = /^\s*(re|fw|fwd|antw|aw|doorst|tr)\s*(\[\d+\])?\s*:\s*/i
  let clean = subject.trim()
  while (prefix.test(clean)) clean = clean.replace(prefix, '')
  clean = clean.replace(/\s+/g, ' ').trim()
  return clean.toLowerCase() || '(geen onderwerp)'
}

function median(values: number[]) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function attachmentLabel(type: string) {
  const value = type.toLowerCase()
  if (value === 'application/pdf') return 'PDF'
  if (value.startsWith('image/')) return 'Afbeelding'
  if (value.includes('wordprocessingml') || value === 'application/msword' || value === 'application/rtf') {
    return 'Word'
  }
  if (value.includes('spreadsheetml') || value.includes('ms-excel') || value === 'text/csv') {
    return 'Spreadsheet'
  }
  if (value.includes('presentationml') || value.includes('ms-powerpoint')) return 'Presentatie'
  if (value === 'message/rfc822') return 'E-mailbijlage'
  if (value.startsWith('text/calendar')) return 'Agenda'
  if (/zip|gzip|rar|7z|tar/.test(value)) return 'Archief'
  if (value === 'text/plain') return 'Tekst'
  if (value.startsWith('audio/')) return 'Audio'
  if (value.startsWith('video/')) return 'Video'
  if (value.includes('xml') || value === 'application/json') return 'Data'
  return 'Overig'
}

export function countWords(text: string, target: Map<string, number>, exclude?: Set<string>) {
  if (text === '') return
  const cleaned = text
    .split('\n')
    .filter((line) => !/^\s*>/.test(line))
    .join('\n')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\S+@\S+/g, ' ')
    .toLowerCase()

  for (const match of cleaned.matchAll(/[\p{L}][\p{L}'-]*/gu)) {
    const word = match[0].replace(/^['-]+|['-]+$/g, '')
    if (word.length < 4 || word.length > 24) continue
    if (stopwords.has(word) || exclude?.has(word)) continue
    target.set(word, (target.get(word) ?? 0) + 1)
  }
}

function collectName(names: Set<string>, address: MailAddress) {
  for (const match of address.name.toLowerCase().matchAll(/[\p{L}][\p{L}'-]*/gu)) {
    if (match[0].length >= 3) names.add(match[0])
  }
  const local = address.address.split('@')[0] ?? ''
  for (const piece of local.split(/[._-]+/)) {
    if (piece.length >= 3) names.add(piece)
  }
}

const stopwords = new Set(
  `aan af al als also bij beide ben bent bijna daar dan dat de deze die dit doch doen door dus een eens en er geen geweest haar had heb hebben heeft heel hem het hier hij hoe hun ik in is ja je kan kon kunnen maar me meer men met mij mijn moet na naar niet nu of om omdat onder ons ook op over reeds te tegen ten ter toch toen tot u uit uw van veel voor want was wat we wel werd werden wie wij wil worden wordt zal ze zei zelf zich zij zijn zo zonder zou
  the and for are but not you all any can had her was one our out has him his how its may new now old see two way who boy did get let put say she too use that with from have this will your what when make like time just know take into year good some could them than then look only come over think also back after work first well even want because these give day most us
  hallo geachte beste bedankt dank groet groeten vriendelijke vriendelijk hartelijke hierbij bijgevoegd bijlage bijlagen alvast nogmaals graag staat staan vindt vinden gaat gaan komt komen wordt worden hebben heeft kunnen kan moet moeten willen wil maken maakt kijken kijk horen hoor sturen stuur morgen vandaag gisteren vorige laatste eerste samen alleen weer even toch heel veel meer meest andere enige eigen twee drie vier vijf zes zeven acht negen tien tekst week maand basis nieuwe nieuw
  http https www mailto com org`.split(/\s+/),
)

export function statsCsv(stats: Stats) {
  const rows: string[][] = [['categorie', 'naam', 'waarde', 'eenheid']]
  const add = (category: string, name: string, value: string | number, unit: string) =>
    rows.push([category, String(name), String(value), unit])

  add('Overzicht', 'Berichten', stats.count, 'berichten')
  add('Overzicht', 'Grootte', stats.bytes, 'bytes')
  add('Overzicht', 'Afzenders', stats.senderCount, 'adressen')
  add('Overzicht', 'Ontvangers', stats.recipientCount, 'adressen')
  add('Overzicht', 'Domeinen', stats.domainCount, 'domeinen')
  add('Overzicht', 'Bijlagen', stats.attachmentCount, 'bijlagen')
  add('Overzicht', 'Grootte bijlagen', stats.attachmentBytes, 'bytes')
  add('Overzicht', 'Actieve dagen', stats.activeDays, 'dagen')
  add('Overzicht', 'Antwoorden', stats.replyCount, 'berichten')
  if (stats.medianResponse !== null) {
    add('Overzicht', 'Mediane reactietijd', Math.round(stats.medianResponse), 'minuten')
  }
  if (stats.busiest) add('Overzicht', 'Drukste dag', stats.busiest.label, 'dag')
  if (stats.first) add('Overzicht', 'Eerste bericht', stats.first.toISOString(), 'datum')
  if (stats.last) add('Overzicht', 'Laatste bericht', stats.last.toISOString(), 'datum')

  for (const bucket of stats.monthBuckets) add('Per maand', bucket.key, bucket.count, 'berichten')
  for (const bucket of stats.yearBuckets) add('Per jaar', bucket.key, bucket.count, 'berichten')
  stats.weekdays.forEach((bucket, index) => add('Weekdag', weekdayNames[index], bucket.count, 'berichten'))
  for (const bucket of stats.hours) add('Uur', `${bucket.label}:00`, bucket.count, 'berichten')
  for (const person of stats.topSenders) {
    add('Afzender', person.sub || person.label, person.count, 'berichten')
  }
  for (const person of stats.topRecipients) {
    add('Ontvanger', person.sub || person.label, person.count, 'berichten')
  }
  for (const domain of stats.topDomains) add('Domein', domain.label, domain.count, 'deelnemingen')
  for (const attachment of stats.attachmentGroups) {
    rows.push(['Bijlagetype', attachment.label, String(attachment.count), String(attachment.bytes)])
  }
  for (const word of stats.words) add('Woord', word.word, word.count, 'keer')
  for (const thread of stats.threads) add('Gesprek', thread.subject, thread.count, 'berichten')

  return rows.map((row) => row.map(csvField).join(';')).join('\r\n')
}

function csvField(value: string) {
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}
