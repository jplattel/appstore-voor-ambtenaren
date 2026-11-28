import { PDFDocument, PageSizes, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'
import { pdfSafe } from '@shared/_components'

/* Een selectie uit een CSV als A4-tabel. De tekst blijft echte tekst, dus
   zoeken en kopiëren werkt in de PDF, en de kop staat op elke pagina opnieuw.
   Een tabel die te breed is voor staand gaat liggend; nog breder en de
   kolommen gaan in groepjes verder, net als bij een spreadsheet. */

const ink = rgb(28 / 255, 25 / 255, 23 / 255)
const muted = rgb(96 / 255, 92 / 255, 89 / 255)
const line = rgb(214 / 255, 211 / 255, 209 / 255)
const head = rgb(232 / 255, 238 / 255, 244 / 255)
const white = rgb(1, 1, 1)

const margin = 36
const titleSize = 13
const metaSize = 9
const cellSize = 8
const cellLeading = 10
const cellPad = 3
const cellLines = 4
const headerHeight = 14
const minColumn = 46
const maxColumn = 170
const rowLimit = 5_000
const footerY = 20
/* De titel, de regel eronder en de ruimte tot de tabel. */
const headBlock = titleSize + 12 + 10

export type TableReport = {
  /** De naam van het bestand, bovenaan elke pagina. */
  title: string
  /** Eén regel onder de titel: hoeveel rijen en kolommen er meegaan. */
  note: string
  /** De kop als eerste rij, daarna de gekozen rijen. */
  rows: string[][]
}

export type TablePdf = {
  blob: Blob
  pages: number
  /** Wat niet in de PDF paste, of null als alles erin staat. */
  note: string | null
}

export async function tablePdf(report: TableReport): Promise<TablePdf> {
  const header = report.rows[0] ?? []
  const body = report.rows.slice(1)
  if (header.length === 0) throw new Error('Kies minstens één kolom.')
  if (body.length === 0) throw new Error('Kies minstens één rij.')

  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  const kept = body.slice(0, rowLimit)
  const natural = naturalWidths(header, kept, font)
  const portrait: [number, number] = PageSizes.A4
  const landscape: [number, number] = [PageSizes.A4[1], PageSizes.A4[0]]
  const portraitRoom = portrait[0] - margin * 2
  const pageSize = natural.reduce((sum, width) => sum + width, 0) > portraitRoom ? landscape : portrait
  const room = pageSize[0] - margin * 2
  const groups = columnGroups(natural, room)
  const firstTop = pageSize[1] - margin - headBlock
  const available = firstTop - headerHeight - footerY - 12
  const pages: PDFPage[] = []

  for (const group of groups) {
    const widths = grow(
      group.map((column) => natural[column]),
      room,
    )
    const span = groups.length > 1 ? ` · kolommen ${group[0] + 1}-${group[group.length - 1] + 1}` : ''
    const headings = group.map((column, position) =>
      wrapText(
        header[column] ?? '',
        (value) => bold.widthOfTextAtSize(value, cellSize),
        widths[position] - cellPad * 2 - 1,
        1,
      ),
    )
    const wrapped = kept.map((row) =>
      group.map((column, position) =>
        wrapText(
          row[column] ?? '',
          (value) => font.widthOfTextAtSize(value, cellSize),
          widths[position] - cellPad * 2 - 1,
          cellLines,
        ),
      ),
    )
    const heights = wrapped.map((cells) => Math.max(1, ...cells.map((item) => item.length)) * cellLeading + cellPad * 2)

    for (const slice of pack(heights, available)) {
      const page = doc.addPage(pageSize)
      pages.push(page)
      drawHeading(page, `${report.title}${span}`, report.note, bold, font)
      let top = drawRow(page, firstTop, headerHeight, headings, widths, bold, true)
      for (let index = slice.start; index < slice.end; index += 1) {
        top = drawRow(page, top, heights[index], wrapped[index], widths, font, false)
      }
    }
  }

  pages.forEach((page, index) => {
    const label = `pagina ${index + 1} van ${pages.length}`
    const width = font.widthOfTextAtSize(label, cellSize)
    page.drawText(label, { x: page.getWidth() - margin - width, y: footerY - 8, size: cellSize, font, color: muted })
  })

  const bytes = await doc.save()
  return {
    blob: new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
    pages: pages.length,
    note: body.length > kept.length
      ? `Alleen de eerste ${rowLimit.toLocaleString('nl-NL')} rijen staan in de PDF.`
      : null,
  }
}

function drawHeading(page: PDFPage, title: string, note: string, bold: PDFFont, font: PDFFont) {
  const width = page.getWidth() - margin * 2
  const top = page.getHeight() - margin
  page.drawText(fitLine(title, (value) => bold.widthOfTextAtSize(value, titleSize), width), {
    x: margin,
    y: top - titleSize,
    size: titleSize,
    font: bold,
    color: ink,
  })
  page.drawText(fitLine(note, (value) => font.widthOfTextAtSize(value, metaSize), width), {
    x: margin,
    y: top - titleSize - 12,
    size: metaSize,
    font,
    color: muted,
  })
}

/* Eén rij met randen. De kop krijgt een lichte achtergrond, de rijen eronder
   blijven wit, zodat de kop op elke pagina terug te vinden is. */
function drawRow(
  page: PDFPage,
  top: number,
  height: number,
  cells: string[][],
  widths: number[],
  font: PDFFont,
  fill: boolean,
) {
  let x = margin
  cells.forEach((lines, index) => {
    const width = widths[index]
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
    x += width
  })
  return top - height
}

/* De breedte die een kolom van nature nodig heeft, gemeten over de kop en de
   eerste rijen. Een lange cel wordt niet breder dan de kolom mag worden; die
   wikkelt verderop vanzelf. */
function naturalWidths(header: string[], rows: string[][], font: PDFFont) {
  const widths = header.map(() => minColumn)
  for (const row of [header, ...rows.slice(0, 200)]) {
    for (let index = 0; index < header.length; index += 1) {
      const sample = pdfSafe((row[index] ?? '').replaceAll('\n', ' ')).slice(0, 48)
      if (!sample) continue
      const width = font.widthOfTextAtSize(sample, cellSize) + cellPad * 2
      widths[index] = Math.min(maxColumn, Math.max(widths[index], width))
    }
  }
  return widths
}

/* Te veel kolommen voor één pagina: verdeel ze in groepjes die wel passen. */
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

/* De kolommen vullen samen de breedte van de pagina, tot een kolom te breed
   wordt om nog als kolom te lezen. */
function grow(widths: number[], room: number) {
  const next = widths.slice()
  const spare = room - next.reduce((sum, width) => sum + width, 0)
  if (spare <= 0 || next.length === 0) return next
  const share = spare / next.length
  return next.map((width) => Math.min(maxColumn, width + share))
}

/* Zoveel rijen per pagina als er onder de kop passen. Een rij die alleen op
   een nieuwe pagina past, begint daar. */
function pack(heights: number[], available: number) {
  const slices: Array<{ start: number; end: number }> = []
  let start = 0
  while (start < heights.length) {
    let used = 0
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
