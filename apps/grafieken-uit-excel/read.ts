import JSZip from 'jszip'
import { parseChart, type Chart, type RefResolver } from './chart'

export type EmbeddedImage = {
  name: string
  blob: Blob
  url: string
}

export type Workbook = {
  name: string
  charts: Chart[]
  images: EmbeddedImage[]
  /** Afbeeldingen met een indeling die de browser niet toont, zoals emf. */
  skippedImages: number
  /** Aantal werkbladen, voor de samenvatting bovenaan. */
  sheets: number
}

const workbookPart = 'xl/workbook.xml'
const relsNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export async function readWorkbook(file: File): Promise<Workbook> {
  if (!/\.(xlsx|xlsm|xltx|xltm)$/i.test(file.name)) {
    throw new Error(
      /\.xls$/i.test(file.name)
        ? 'Het oude .xls-formaat kan de app niet lezen. Open het in Excel en kies Opslaan als, Excel-werkmap (.xlsx).'
        : `${file.name} is geen Excel-bestand. Kies een .xlsx of .xlsm.`,
    )
  }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new Error('Dit bestand kon niet worden geopend. Is het een echt Excel-bestand?')
  }
  if (zip.file(workbookPart) === null) {
    throw new Error('Dit bestand is geen Excel-werkmap. Kies een .xlsx of .xlsm.')
  }

  const info = await readWorkbookInfo(zip)
  const chartParts = zip
    .file(/^xl\/charts\/[^/]+\.xml$/i)
    .filter((part) => !part.dir)
    .sort((left, right) => left.name.localeCompare(right.name, 'nl', { numeric: true }))
  const chartXml = await Promise.all(chartParts.map((part) => part.async('string')))

  // Alleen de bladen waar een grafiek naar verwijst worden gelezen, en alleen
  // als de getallen niet al als cache in de grafiek staan.
  const resolve = await sheetResolver(zip, info.sheets, sheetsIn(chartXml))

  const charts: Chart[] = chartXml.map((xml, index) => parseChart(xml, chartParts[index].name, resolve))
  for (const [index, chart] of charts.entries()) {
    if (chart.title.trim() === '') chart.title = `Grafiek ${index + 1}`
  }

  const mediaParts = zip.file(/^xl\/media\/[^/]+$/i).filter((part) => !part.dir)
  const images: EmbeddedImage[] = []
  let skippedImages = 0
  for (const part of mediaParts) {
    // Alleen wat een browser kan tonen; emf en wmf zijn vectortekeningen die
    // alleen Office leest en die we niet half kunnen weergeven.
    if (!/\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(part.name)) {
      skippedImages += 1
      continue
    }
    const blob = await part.async('blob')
    images.push({
      name: part.name.replace(/^xl\/media\//i, ''),
      blob,
      url: URL.createObjectURL(blob),
    })
  }

  return { name: file.name, charts, images, skippedImages, sheets: info.count }
}

type SheetPart = { name: string; path: string }

async function readWorkbookInfo(zip: JSZip) {
  const workbook = await partXml(zip, workbookPart)
  const sheets: SheetPart[] = []
  const relIds: string[] = []
  if (workbook) {
    for (const sheet of Array.from(workbook.getElementsByTagNameNS('*', 'sheet'))) {
      sheets.push({ name: sheet.getAttribute('name') ?? '', path: '' })
      relIds.push(sheet.getAttribute('r:id') ?? sheet.getAttributeNS(relsNamespace, 'id') ?? '')
    }
  }
  const rels = await partXml(zip, 'xl/_rels/workbook.xml.rels')
  const targets = new Map<string, string>()
  if (rels) {
    for (const rel of Array.from(rels.getElementsByTagNameNS('*', 'Relationship'))) {
      targets.set(rel.getAttribute('Id') ?? '', rel.getAttribute('Target') ?? '')
    }
  }
  for (const [index, sheet] of sheets.entries()) {
    const target = targets.get(relIds[index]) ?? ''
    if (target !== '') sheet.path = joinPath('xl', target)
  }
  return { sheets: sheets.filter((sheet) => sheet.path !== ''), count: sheets.length }
}

/**
 * Leest de cellen van de bladen waar een grafiek naar verwijst. Dit is de
 * terugval als de getallen niet als cache in het grafiekbestand staan.
 */
async function sheetResolver(zip: JSZip, sheets: SheetPart[], wanted: Set<string>): Promise<RefResolver> {
  const shared = await readSharedStrings(zip)
  const loaded = new Map<string, Map<string, { value: string; numeric: boolean }>>()
  const byName = new Map(sheets.map((sheet) => [sheet.name.toLowerCase(), sheet.path]))

  for (const name of wanted) {
    const path = byName.get(name.toLowerCase())
    if (!path) continue
    const xml = await partXml(zip, path)
    const cells = new Map<string, { value: string; numeric: boolean }>()
    if (xml) {
      for (const cell of Array.from(xml.getElementsByTagNameNS('*', 'c'))) {
        const ref = normalizeRef(cell.getAttribute('r') ?? '')
        if (ref === '') continue
        const type = cell.getAttribute('t') ?? ''
        const raw = textOf(cell.getElementsByTagNameNS('*', 'v').item(0))
        let value = raw
        let numeric = true
        if (type === 's') {
          value = shared[Number(raw)] ?? ''
          numeric = false
        } else if (type === 'inlineStr') {
          value = textOf(cell.getElementsByTagNameNS('*', 'is').item(0))
          numeric = false
        } else if (type === 'str' || type === 'e' || type === 'd' || type === 'b') {
          numeric = false
        }
        cells.set(ref, { value, numeric })
      }
    }
    loaded.set(name.toLowerCase(), cells)
  }

  return (ref: string) => {
    const parsed = parseReference(ref)
    if (!parsed) return null
    const name = parsed.sheet.toLowerCase()
    const cells = loaded.get(name) ?? (name === '' && sheets[0] ? loaded.get(sheets[0].name.toLowerCase()) : undefined)
    if (!cells) return null
    return collect(cells, parsed)
  }
}

function collect(cells: Map<string, { value: string; numeric: boolean }>, parsed: ParsedRef) {
  const numbers: (number | null)[] = []
  const labels: string[] = []
  for (let row = parsed.startRow; row <= parsed.endRow; row += 1) {
    for (let column = parsed.startColumn; column <= parsed.endColumn; column += 1) {
      const cell = cells.get(`${columnName(column)}${row}`)
      const value = cell?.value ?? ''
      const number = cell?.numeric === true ? Number(value) : Number.NaN
      numbers.push(Number.isFinite(number) ? number : null)
      labels.push(value)
    }
  }
  return { numbers, labels }
}

type ParsedRef = {
  sheet: string
  startColumn: number
  startRow: number
  endColumn: number
  endRow: number
}

function parseReference(ref: string): ParsedRef | null {
  if (ref === '' || ref.startsWith('[')) return null
  const bang = ref.lastIndexOf('!')
  const rawSheet = bang >= 0 ? ref.slice(0, bang) : ''
  const area = bang >= 0 ? ref.slice(bang + 1) : ref
  const sheet = rawSheet.replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'")
  const [startRef, endRef = startRef] = area.split(':')
  if (startRef === undefined) return null
  const start = cellAddress(startRef)
  const end = cellAddress(endRef)
  if (!start || !end) return null
  return {
    sheet,
    startColumn: Math.min(start.column, end.column),
    startRow: Math.min(start.row, end.row),
    endColumn: Math.max(start.column, end.column),
    endRow: Math.max(start.row, end.row),
  }
}

function cellAddress(ref: string) {
  const match = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref.trim())
  if (!match) return null
  return { column: columnIndex(match[1].toUpperCase()), row: Number(match[2]) }
}

function columnIndex(name: string) {
  let value = 0
  for (const letter of name) value = value * 26 + (letter.charCodeAt(0) - 64)
  return value
}

function columnName(index: number) {
  let number = index
  let name = ''
  while (number > 0) {
    const remainder = (number - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    number = Math.floor((number - 1) / 26)
  }
  return name
}

async function readSharedStrings(zip: JSZip) {
  const xml = await partXml(zip, 'xl/sharedStrings.xml')
  if (!xml) return [] as string[]
  return Array.from(xml.getElementsByTagNameNS('*', 'si')).map((item) =>
    Array.from(item.getElementsByTagNameNS('*', 't'))
      .map((node) => node.textContent ?? '')
      .join(''),
  )
}

async function partXml(zip: JSZip, path: string) {
  const part = zip.file(path)
  if (part === null) return null
  const xml = await part.async('string')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return doc.getElementsByTagName('parsererror').length > 0 ? null : doc
}

function textOf(node: Element | null) {
  return (node?.textContent ?? '').trim()
}

function normalizeRef(ref: string) {
  return ref.replaceAll('$', '').toUpperCase()
}

/** De bladnamen uit de verwijzingen in de grafiekbestanden. */
function sheetsIn(parts: string[]) {
  const names = new Set<string>()
  for (const xml of parts) {
    for (const match of xml.matchAll(/<(?:\w+:)?f>([^<]*)<\/(?:\w+:)?f>/g)) {
      const ref = match[1]
      const bang = ref.lastIndexOf('!')
      if (bang < 0) continue
      const name = ref.slice(0, bang).replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'")
      if (name !== '') names.add(name)
    }
  }
  return names
}

function joinPath(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = `${base}/${target}`.split('/')
  const out: string[] = []
  for (const part of parts) {
    if (part === '.' || part === '') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}
