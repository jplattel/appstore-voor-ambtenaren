/* Een zip met de bestanden erin, zonder compressie. De inhoud is al gecomprimeerd
   (PNG, JPEG) of te klein om te winnen, dus dit scheelt rekenwerk en een
   bibliotheek van honderden kilobytes. De lezer van de zip ziet gewone
   bestanden, met dezelfde namen als los. */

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
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (let index = 0; index < files.length; index += 1) {
    const data = new Uint8Array(await files[index].blob.arrayBuffer())
    const name = encoder.encode(names[index])
    const crc = crc32(data)
    const header = new Uint8Array(30 + name.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x0800, true)
    view.setUint16(8, 0, true)
    view.setUint16(10, stamp.time, true)
    view.setUint16(12, stamp.date, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, data.length, true)
    view.setUint16(26, name.length, true)
    view.setUint16(28, 0, true)
    header.set(name, 30)

    const entry = new Uint8Array(46 + name.length)
    const entryView = new DataView(entry.buffer)
    entryView.setUint32(0, 0x02014b50, true)
    entryView.setUint16(4, 20, true)
    entryView.setUint16(6, 20, true)
    entryView.setUint16(8, 0x0800, true)
    entryView.setUint16(10, 0, true)
    entryView.setUint16(12, stamp.time, true)
    entryView.setUint16(14, stamp.date, true)
    entryView.setUint32(16, crc, true)
    entryView.setUint32(20, data.length, true)
    entryView.setUint32(24, data.length, true)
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
