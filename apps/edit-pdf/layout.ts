import { PDFDocument, PageSizes, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'

const a4: [number, number] = PageSizes.A4
const ink = rgb(28 / 255, 25 / 255, 23 / 255)
const line = rgb(214 / 255, 211 / 255, 209 / 255)
const head = rgb(232 / 255, 238 / 255, 244 / 255)
const white = rgb(1, 1, 1)
const margin = 32
const bodySize = 11
const bodyLeading = 15.4
const cellSize = 8
const cellLeading = 10
const cellPad = 3
const cellLines = 4
const letterHeight = 16
const rowNumberWidth = 30
const minColumn = 52
const maxColumn = 150
const columnCap = 210
const textPageLimit = 200

export type TableSheet = {
  name: string
  rows: Array<{ number: number; cells: string[] }>
}

export async function addTextPages(doc: PDFDocument, text: string, index: number, title: string) {
  const body = text.trim()
  if (!body) throw new Error('Dit Word-bestand heeft geen tekst.')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const width = a4[0] - margin * 2
  const lines = wrapText(body, (value) => font.widthOfTextAtSize(value, bodySize), width)
  let at = index
  let count = 0
  let truncated = false
  let page = doc.insertPage(at, a4)
  at += 1
  count += 1
  let cursor = a4[1] - margin
  const heading = fitLine(title, (value) => bold.widthOfTextAtSize(value, 13), width)
  page.drawText(heading, { x: margin, y: cursor - 13, size: 13, font: bold, color: ink })
  cursor -= 13 + bodyLeading

  for (const row of lines) {
    if (cursor - bodySize < margin) {
      if (count >= textPageLimit) {
        truncated = true
        break
      }
      page = doc.insertPage(at, a4)
      at += 1
      count += 1
      cursor = a4[1] - margin
    }
    if (row) page.drawText(row, { x: margin, y: cursor - bodySize, size: bodySize, font, color: ink })
    cursor -= bodyLeading
  }
  return {
    pages: count,
    note: truncated ? `Alleen de eerste ${textPageLimit} pagina's tekst staan in de PDF.` : undefined,
  }
}

export async function addTablePages(doc: PDFDocument, sheets: TableSheet[], index: number, heading: string) {
  const filled = sheets.filter((sheet) => sheet.rows.some((row) => row.cells.some((cell) => cell !== '')))
  if (filled.length === 0) throw new Error('Dit Excel-bestand heeft geen cellen.')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  let at = index
  let count = 0
  for (const sheet of filled) {
    const columns = Math.max(...sheet.rows.map((row) => row.cells.length))
    const natural = naturalWidths(sheet.rows, columns, font)
    const tableWidth = natural.reduce((sum, width) => sum + width, 0)
    const portraitRoom = a4[0] - margin * 2 - rowNumberWidth
    const wide = tableWidth > portraitRoom
    const room = wide ? a4[1] - margin * 2 - rowNumberWidth : portraitRoom
    const pageSize: [number, number] = wide ? [a4[1], a4[0]] : [a4[0], a4[1]]
    const groups = columnGroups(natural, room)
    for (const group of groups) {
      const widths = grow(group.map((column) => natural[column]), room)
      const wrapped = sheet.rows.map((row) =>
        group.map((column, position) =>
          wrapText(row.cells[column] ?? '', (value) => font.widthOfTextAtSize(value, cellSize), widths[position] - cellPad * 2 - 1, cellLines),
        ),
      )
      const heights = wrapped.map((cells) => rowHeight(cells))
      const available = pageSize[1] - margin - 12 - 8 - margin
      for (const slice of pack(heights, available)) {
        const page = doc.insertPage(at, pageSize)
        at += 1
        count += 1
        const span = groups.length > 1 ? ` (${columnSpan(group)})` : ''
        drawTable(page, `${heading} - ${sheet.name}${span}`, group, widths, sheet.rows.slice(slice.start, slice.end), wrapped.slice(slice.start, slice.end), heights.slice(slice.start, slice.end), font, bold)
      }
    }
  }
  return count
}

function drawTable(
  page: PDFPage,
  title: string,
  columns: number[],
  widths: number[],
  rows: TableSheet['rows'],
  wrapped: string[][][],
  heights: number[],
  font: PDFFont,
  bold: PDFFont,
) {
  const titleWidth = page.getWidth() - margin * 2
  page.drawText(fitLine(title, (value) => bold.widthOfTextAtSize(value, 12), titleWidth), {
    x: margin,
    y: page.getHeight() - margin - 12,
    size: 12,
    font: bold,
    color: ink,
  })
  let top = page.getHeight() - margin - 12 - 8
  const letters = columns.map((column) => [columnName(column)])
  top = drawRow(page, top, letterHeight, [''], letters, [rowNumberWidth, ...widths], bold, true)
  rows.forEach((row, index) => {
    top = drawRow(page, top, heights[index], [String(row.number)], wrapped[index], [rowNumberWidth, ...widths], font, false)
  })
}

function drawRow(page: PDFPage, top: number, height: number, label: string[], cells: string[][], widths: number[], font: PDFFont, fill: boolean) {
  let x = margin
  drawCell(page, label, x, top, widths[0], height, font, true)
  x += widths[0]
  cells.forEach((lines, index) => {
    drawCell(page, lines, x, top, widths[index + 1], height, font, fill)
    x += widths[index + 1]
  })
  return top - height
}

function drawCell(page: PDFPage, lines: string[], x: number, top: number, width: number, height: number, font: PDFFont, fill: boolean) {
  page.drawRectangle({
    x,
    y: top - height,
    width,
    height,
    color: fill ? head : white,
    borderColor: line,
    borderWidth: 0.5,
  })
  let baseline = top - cellPad - cellSize
  for (const text of lines) {
    if (text) page.drawText(text, { x: x + cellPad, y: baseline, size: cellSize, font, color: ink })
    baseline -= cellLeading
  }
}

function naturalWidths(rows: TableSheet['rows'], count: number, font: PDFFont) {
  const widths = Array.from({ length: count }, () => minColumn)
  for (const row of rows.slice(0, 120)) {
    for (let index = 0; index < count; index += 1) {
      const sample = pdfSafe((row.cells[index] ?? '').replaceAll('\n', ' ')).slice(0, 48)
      if (!sample) continue
      const width = font.widthOfTextAtSize(sample, cellSize) + cellPad * 2
      widths[index] = Math.min(maxColumn, Math.max(widths[index], width))
    }
  }
  return widths
}

function columnGroups(widths: number[], room: number) {
  const groups: number[][] = []
  let current: number[] = []
  let used = 0
  widths.forEach((width, index) => {
    if (current.length > 0 && used + width > room) {
      groups.push(current)
      current = []
      used = 0
    }
    current.push(index)
    used += width
  })
  if (current.length > 0) groups.push(current)
  return groups
}

function grow(widths: number[], room: number) {
  const next = widths.slice()
  const spare = room - next.reduce((sum, width) => sum + width, 0)
  if (spare <= 0 || next.length === 0) return next
  const share = spare / next.length
  return next.map((width) => Math.min(columnCap, width + share))
}

function pack(heights: number[], available: number) {
  const slices: Array<{ start: number; end: number }> = []
  let start = 0
  while (start < heights.length) {
    let used = letterHeight
    let end = start
    while (end < heights.length && used + heights[end] <= available) {
      used += heights[end]
      end += 1
    }
    if (end === start) end += 1
    slices.push({ start, end })
    start = end
  }
  return slices
}

function rowHeight(cells: string[][]) {
  const lines = Math.max(1, ...cells.map((cell) => cell.length))
  return lines * cellLeading + cellPad * 2
}

function columnSpan(columns: number[]) {
  const first = columnName(columns[0] ?? 0)
  const last = columnName(columns[columns.length - 1] ?? 0)
  return first === last ? first : `${first}-${last}`
}

function columnName(index: number) {
  let number = index + 1
  let name = ''
  while (number > 0) {
    const remainder = (number - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    number = Math.floor((number - 1) / 26)
  }
  return name
}

function wrapText(text: string, widthOf: (value: string) => number, maxWidth: number, maxLines?: number) {
  const paragraphs = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n')
  const lines: string[] = []
  for (const paragraph of paragraphs) {
    const words = pdfSafe(paragraph).split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of words) {
      if (widthOf(word) > maxWidth) {
        if (current) {
          lines.push(current)
          current = ''
        }
        let piece = ''
        for (const char of word) {
          const next = piece + char
          if (piece && widthOf(next) > maxWidth) {
            lines.push(piece)
            piece = char
          } else piece = next
        }
        current = piece
        continue
      }
      const next = current ? `${current} ${word}` : word
      if (widthOf(next) <= maxWidth) current = next
      else {
        if (current) lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
  }
  const filled = lines.length > 0 ? lines : ['']
  if (!maxLines || filled.length <= maxLines) return filled
  const kept = filled.slice(0, maxLines)
  const last = kept[maxLines - 1]
  kept[maxLines - 1] = widthOf(`${last}...`) <= maxWidth ? `${last}...` : `${trimTo(last, widthOf, maxWidth)}...`
  return kept
}

function trimTo(text: string, widthOf: (value: string) => number, maxWidth: number) {
  let cut = text
  while (cut.length > 0 && widthOf(`${cut}...`) > maxWidth) cut = cut.slice(0, -1)
  return cut
}

function fitLine(text: string, widthOf: (value: string) => number, maxWidth: number) {
  const safe = pdfSafe(text.replaceAll('\n', ' '))
  if (widthOf(safe) <= maxWidth) return safe
  return `${trimTo(safe, widthOf, maxWidth)}...`
}

function pdfSafe(text: string) {
  return text
    .replaceAll('\t', ' ')
    .replaceAll('\u2018', "'")
    .replaceAll('\u2019', "'")
    .replaceAll('\u201c', '"')
    .replaceAll('\u201d', '"')
    .replaceAll('\u2013', '-')
    .replaceAll('\u2014', '-')
    .replaceAll('\u2026', '...')
    .replaceAll('\u20ac', 'EUR')
    .replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '?')
}
