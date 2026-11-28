/* Een zip met de bestanden erin. Wat al gecomprimeerd is (PNG, JPEG, WebP, GIF,
   PDF, Office) gaat ongewijzigd mee: opnieuw comprimeren levert daar vrijwel
   niets op en kost alleen tijd. De rest gaat door `deflate-raw` als de browser
   `CompressionStream` heeft, en alleen als het resultaat kleiner is. Zo blijft
   dit een paar honderd regels eigen code in plaats van een bibliotheek van
   honderden kilobytes, en wint een zip met tekst zoals CSV of Markdown wel.

   De lezer van de zip ziet gewone bestanden, met dezelfde namen als los. */

const crcTable = (() => {
  const values = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    values[index] = value >>> 0
  }
  return values
})()

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosStamp(date: Date) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time: time & 0xffff, date: day & 0xffff }
}

/* Formaten die zelf al dichtgepakt zijn. Opnieuw comprimeren kost tijd en levert
   bijna niets op, dus die slaan we over en zetten we in de zip zoals ze zijn. */
const packedFormats = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'avif',
  'heic',
  'pdf',
  'zip',
  'gz',
  'mp3',
  'mp4',
  'mov',
  'avi',
  'docx',
  'xlsx',
  'pptx',
])

function extension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/* `deflate-raw` is precies wat een zip in een bestand verwacht: deflate zonder
   de zlib-kop. Zonder `CompressionStream`, of als pakken niet helpt, blijft het
   bestand ongewijzigd en gaat het als `stored` de zip in. */
async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof CompressionStream === 'undefined' || bytes.length < 256) return null
  try {
    const input = new Blob([bytes as unknown as BlobPart])
    const stream = input.stream().pipeThrough(new CompressionStream('deflate-raw'))
    const packed = new Uint8Array(await new Response(stream).arrayBuffer())
    return packed.length < bytes.length ? packed : null
  } catch {
    return null
  }
}

/* Twee keer dezelfde naam in één zip maakt het uitpakken onvoorspelbaar. Zet er
   dan een nummer achter, zoals `foto-2.png`. */
function uniqueNames(names: string[]) {
  const counts = new Map<string, number>()
  return names.map((name) => {
    const count = (counts.get(name) ?? 0) + 1
    counts.set(name, count)
    if (count === 1) return name
    const dot = name.lastIndexOf('.')
    return dot > 0 ? `${name.slice(0, dot)}-${count}${name.slice(dot)}` : `${name}-${count}`
  })
}

export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const encoder = new TextEncoder()
  const names = uniqueNames(files.map((file) => file.name))
  const stamp = dosStamp(new Date())
  const local: Uint8Array<ArrayBuffer>[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (let index = 0; index < files.length; index += 1) {
    const raw = new Uint8Array(await files[index].blob.arrayBuffer())
    const name = encoder.encode(names[index])
    const crc = crc32(raw)
    const packed = packedFormats.has(extension(names[index])) ? null : await deflateRaw(raw)
    const data = packed ?? raw
    // 8 is `deflate`, 0 is `stored`: hetzelfde bestand, met of zonder pakking.
    const method = packed ? 8 : 0
    const header = new Uint8Array(30 + name.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x0800, true)
    view.setUint16(8, method, true)
    view.setUint16(10, stamp.time, true)
    view.setUint16(12, stamp.date, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, raw.length, true)
    view.setUint16(26, name.length, true)
    view.setUint16(28, 0, true)
    header.set(name, 30)

    const entry = new Uint8Array(46 + name.length)
    const entryView = new DataView(entry.buffer)
    entryView.setUint32(0, 0x02014b50, true)
    entryView.setUint16(4, 20, true)
    entryView.setUint16(6, 20, true)
    entryView.setUint16(8, 0x0800, true)
    entryView.setUint16(10, method, true)
    entryView.setUint16(12, stamp.time, true)
    entryView.setUint16(14, stamp.date, true)
    entryView.setUint32(16, crc, true)
    entryView.setUint32(20, data.length, true)
    entryView.setUint32(24, raw.length, true)
    entryView.setUint16(28, name.length, true)
    entryView.setUint16(30, 0, true)
    entryView.setUint16(32, 0, true)
    entryView.setUint16(34, 0, true)
    entryView.setUint16(36, 0, true)
    entryView.setUint32(38, 0, true)
    entryView.setUint32(42, offset, true)
    entry.set(name, 46)

    local.push(header, data)
    central.push(entry)
    offset += header.length + data.length
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(4, 0, true)
  endView.setUint16(6, 0, true)
  endView.setUint16(8, files.length, true)
  endView.setUint16(10, files.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)
  endView.setUint16(20, 0, true)
  return new Blob([...local, ...central, end], { type: 'application/zip' })
}
