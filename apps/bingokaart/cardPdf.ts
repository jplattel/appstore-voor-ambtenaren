import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Call } from './calls'

const letters = ['B', 'I', 'N', 'G', 'O']
const black = rgb(0.12, 0.12, 0.12)
const muted = rgb(0.38, 0.38, 0.38)
const freeFill = rgb(0.9, 0.9, 0.9)
const cross = rgb(0.55, 0.55, 0.55)

export async function cardPdf(card: Call[]) {
  const doc = await PDFDocument.create()
  doc.setTitle('Bingokaart')
  const page = doc.addPage([595.28, 841.89])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const margin = 40
  const gridW = 595.28 - margin * 2
  const cellW = gridW / 5
  const gridBottom = 64
  const gridTop = 688
  const cellH = (gridTop - gridBottom) / 5

  page.drawText('Bingokaart', { x: margin, y: 786, size: 26, font: bold, color: black })
  page.drawText('Kruis een vakje aan als het je overkomt. Het middenvak is gratis.', {
    x: margin,
    y: 758,
    size: 11,
    font,
    color: muted,
  })
  page.drawText('Een volle rij, kolom of diagonaal is bingo.', {
    x: margin,
    y: 743,
    size: 11,
    font,
    color: muted,
  })

  letters.forEach((letter, index) => {
    drawCentered(page, letter, bold, 16, black, margin + index * cellW, gridTop + 12, cellW)
  })

  card.forEach((call, id) => {
    const col = id % 5
    const rowFromTop = Math.floor(id / 5)
    const x = margin + col * cellW
    const y = gridBottom + (4 - rowFromTop) * cellH
    drawCell(page, font, bold, x, y, cellW, cellH, call, id === 12)
  })

  for (let index = 0; index <= 5; index += 1) {
    const edge = index === 0 || index === 5
    page.drawLine({
      start: { x: margin, y: gridBottom + index * cellH },
      end: { x: margin + gridW, y: gridBottom + index * cellH },
      thickness: edge ? 1.6 : 0.8,
      color: black,
    })
    page.drawLine({
      start: { x: margin + index * cellW, y: gridBottom },
      end: { x: margin + index * cellW, y: gridTop },
      thickness: edge ? 1.6 : 0.8,
      color: black,
    })
  }

  page.drawText('Het onderschrift is de app in de appstore. Het middenvak telt al mee.', {
    x: margin,
    y: 36,
    size: 9,
    font,
    color: muted,
  })

  return doc.save()
}

function drawCell(
  page: PDFPage,
  font: PDFFont,
  bold: PDFFont,
  x: number,
  y: number,
  cellW: number,
  cellH: number,
  call: Call,
  free: boolean,
) {
  if (free) {
    page.drawRectangle({ x, y, width: cellW, height: cellH, color: freeFill })
    const inset = 18
    page.drawLine({
      start: { x: x + inset, y: y + inset },
      end: { x: x + cellW - inset, y: y + cellH - inset },
      thickness: 1.4,
      color: cross,
    })
    page.drawLine({
      start: { x: x + cellW - inset, y: y + inset },
      end: { x: x + inset, y: y + cellH - inset },
      thickness: 1.4,
      color: cross,
    })
  }

  const inner = cellW - 16
  const bodySize = free ? 20 : 9
  const bodyFont = free ? bold : font
  const appSize = 7
  const bodyLines = wrap(plain(call.text), bodyFont, bodySize, inner)
  const appLines = wrap(plain(call.app), free ? bold : font, appSize, inner)
  const bodyLeading = bodySize + 1.6
  const appLeading = appSize + 1.6
  const gap = 5
  const block = bodyLines.length * bodyLeading + gap + appLines.length * appLeading
  let cursor = y + (cellH + block) / 2 - bodySize

  for (const line of bodyLines) {
    drawCentered(page, line, bodyFont, bodySize, black, x, cursor, cellW)
    cursor -= bodyLeading
  }
  cursor -= gap - 2
  for (const line of appLines) {
    drawCentered(page, line, free ? bold : font, appSize, muted, x, cursor, cellW)
    cursor -= appLeading
  }
}

function drawCentered(page: PDFPage, line: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, x: number, y: number, width: number) {
  const textWidth = font.widthOfTextAtSize(line, size)
  page.drawText(line, { x: x + (width - textWidth) / 2, y, size, font, color })
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next
    else {
      if (line) lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

function plain(text: string) {
  return text.replaceAll('’', "'")
}
