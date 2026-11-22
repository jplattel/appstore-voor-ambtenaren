import JSZip from 'jszip'
import { builtinFormat, formatCellValue } from './cell'

export const sheetRowLimit = 500
export const sheetColumnLimit = 40
export const sheetCountLimit = 30

export type Sheet = {
  name: string
  rows: Array<{ number: number; cells: string[] }>
}

export type Workbook = {
  sheets: Sheet[]
  note?: string
}

export async function readXlsx(buffer: ArrayBuffer): Promise<Workbook> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    throw new Error('Kon dit Excel-bestand niet lezen.')
  }
  if (zip.file('EncryptedPackage')) throw new Error('Dit Excel-bestand is beveiligd.')
  const workbook = await zipText(zip, 'xl/workbook.xml')
  const rels = await zipText(zip, 'xl/_rels/workbook.xml.rels')
  if (!workbook || !rels) throw new Error('Kon dit Excel-bestand niet lezen.')
  const book = parseXml(workbook)
  const date1904 = readDate1904(book)
  const formats = await readFormats(zip)
  const shared = await readShared(zip)
  const targets = sheetTargets(parseXml(rels))
  const listed = listSheets(book, targets)
  if (listed.length === 0) throw new Error('Dit Excel-bestand heeft geen bladen.')
  const sheetsCut = listed.length > sheetCountLimit
  let gridCut = false
  const sheets: Sheet[] = []
  for (const item of listed.slice(0, sheetCountLimit)) {
    const xml = await zipText(zip, item.path)
    if (!xml) continue
    const grid = readSheet(parseXml(xml), shared, formats, date1904)
    if (grid.truncated) gridCut = true
    if (grid.rows.length > 0) sheets.push({ name: item.name, rows: grid.rows })
  }
  if (sheets.length === 0) {
    throw new Error(
      gridCut
        ? `De cellen vallen buiten de eerste ${sheetRowLimit} rijen en ${sheetColumnLimit} kolommen.`
        : 'Dit Excel-bestand heeft geen cellen.',
    )
  }
  return { sheets, note: limitNote(sheetsCut, gridCut) }
}

function limitNote(sheetsCut: boolean, gridCut: boolean) {
  const parts = []
  if (sheetsCut) parts.push(`de eerste ${sheetCountLimit} bladen`)
  if (gridCut) parts.push(`de eerste ${sheetRowLimit} rijen en ${sheetColumnLimit} kolommen per blad`)
  if (parts.length === 0) return undefined
  return `Alleen ${parts.join(' en ')} staan in de PDF.`
}

function readDate1904(book: XMLDocument) {
  const props = elements(book, 'workbookPr')[0]
  const value = props?.getAttribute('date1904')
  return value === '1' || value === 'true'
}

async function readFormats(zip: JSZip) {
  const xml = await zipText(zip, 'xl/styles.xml')
  if (!xml) return []
  const doc = parseXml(xml)
  const custom = new Map<number, string>()
  for (const node of elements(doc, 'numFmt')) {
    const id = Number(node.getAttribute('numFmtId'))
    if (Number.isFinite(id)) custom.set(id, node.getAttribute('formatCode') ?? '')
  }
  const root = elements(doc, 'cellXfs')[0]
  if (!root) return []
  return [...root.children]
    .filter((node) => node.localName === 'xf')
    .map((node) => {
      const id = Number(node.getAttribute('numFmtId') ?? '0')
      return custom.get(id) ?? builtinFormat(id)
    })
}

async function readShared(zip: JSZip) {
  const xml = await zipText(zip, 'xl/sharedStrings.xml')
  if (!xml) return []
  return elements(parseXml(xml), 'si').map((node) => plainText(node))
}

function listSheets(book: XMLDocument, targets: Map<string, string>) {
  const sheets = []
  for (const node of elements(book, 'sheet')) {
    const id = node.getAttribute('r:id') || node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || ''
    const path = targets.get(id)
    if (!path) continue
    sheets.push({ name: node.getAttribute('name') || 'Blad', path })
  }
  return sheets
}

function sheetTargets(rels: XMLDocument) {
  const targets = new Map<string, string>()
  for (const node of elements(rels, 'Relationship')) {
    const type = node.getAttribute('Type') ?? ''
    if (!type.endsWith('/worksheet')) continue
    const id = node.getAttribute('Id') ?? ''
    const target = node.getAttribute('Target') ?? ''
    if (id && target) targets.set(id, resolveTarget(target))
  }
  return targets
}

function resolveTarget(target: string) {
  const stack = target.startsWith('/') ? [] : ['xl']
  for (const part of target.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

function readSheet(sheet: XMLDocument, shared: string[], formats: string[], date1904: boolean) {
  const data = elements(sheet, 'sheetData')[0]
  const rowNodes = data ? childrenNamed(data, 'row') : elements(sheet, 'row')
  const rows = new Map<number, Map<number, string>>()
  let truncated = false
  let nextRow = 1
  for (const rowNode of rowNodes) {
    const rowAttr = Number(rowNode.getAttribute('r'))
    let rowNumber = Number.isFinite(rowAttr) && rowAttr > 0 ? rowAttr : nextRow
    if (rowNumber > sheetRowLimit) {
      truncated = true
      break
    }
    let column = 0
    for (const cell of childrenNamed(rowNode, 'c')) {
      const ref = cell.getAttribute('r')
      const parsed = ref ? parseRef(ref) : null
      const row = parsed?.row ?? rowNumber
      const col = parsed?.column ?? column
      column = col + 1
      rowNumber = row
      if (row > sheetRowLimit || col >= sheetColumnLimit) {
        truncated = true
        continue
      }
      if (row < 1 || col < 0) continue
      const value = cellValue(cell, shared, formats, date1904)
      if (value === '') continue
      const line = rows.get(row) ?? new Map<number, string>()
      line.set(col, value)
      rows.set(row, line)
    }
    nextRow = rowNumber + 1
  }
  let width = 0
  for (const line of rows.values()) {
    for (const index of line.keys()) width = Math.max(width, index + 1)
  }
  const grid = [...rows.keys()]
    .sort((left, right) => left - right)
    .map((number) => {
      const line = rows.get(number) ?? new Map<number, string>()
      return {
        number,
        cells: Array.from({ length: width }, (_, index) => line.get(index) ?? ''),
      }
    })
    .filter((row) => row.cells.some((cell) => cell !== ''))
  return { rows: grid, truncated }
}

function cellValue(cell: Element, shared: string[], formats: string[], date1904: boolean) {
  const type = cell.getAttribute('t')
  if (type === 'inlineStr') return clean(inlineText(cell))
  const raw = directText(cell, 'v')
  if (type === 's') return clean(shared[Number(raw)] ?? '')
  if (type === 'str') return clean(raw)
  const style = Number(cell.getAttribute('s') ?? '0')
  return clean(formatCellValue(raw, type, formats[Number.isFinite(style) ? style : 0] ?? '', date1904))
}

function inlineText(cell: Element) {
  for (const child of cell.children) {
    if (child.localName === 'is') return plainText(child)
  }
  return ''
}

function directText(parent: Element, name: string) {
  for (const child of parent.children) {
    if (child.localName === name) return child.textContent ?? ''
  }
  return ''
}

function plainText(element: Element) {
  let text = ''
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? ''
      return
    }
    if (!(node instanceof Element)) return
    if (node.localName === 'rPh' || node.localName === 'phoneticPr') return
    for (const child of node.childNodes) visit(child)
  }
  visit(element)
  return text
}

function parseRef(ref: string) {
  const match = /^([A-Z]+)(\d+)$/.exec(ref)
  if (!match) return null
  return { column: columnIndex(match[1]), row: Number(match[2]) }
}

function columnIndex(letters: string) {
  let index = 0
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

function clean(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

function childrenNamed(parent: Element, name: string) {
  return [...parent.children].filter((node) => node.localName === name)
}

function elements(parent: Document | Element, name: string) {
  return [...parent.getElementsByTagNameNS('*', name)]
}

function parseXml(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName === 'parsererror') throw new Error('Kon dit Excel-bestand niet lezen.')
  return doc
}

async function zipText(zip: JSZip, path: string) {
  const wanted = path.replaceAll('\\', '/').replace(/^\/+/, '')
  const named = Object.keys(zip.files).find((name) => name.replaceAll('\\', '/') === wanted)
  const file = zip.file(wanted) ?? (named ? zip.file(named) : null)
  if (!file || file.dir) return null
  return file.async('string')
}
