import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { type DeckImage, type ImageLibrary, lookup } from './assets'
import type { Deck, Run } from './deck'
import {
  buildSlide,
  slideHeight,
  slideWidth,
  type Paragraph,
  type SlideElement,
} from './layout'
import type { Palette } from './theme'

/* De PDF wordt op dit apparaat getekend met de lettertypen die elke PDF-lezer
   kent (Helvetica en Courier). Daardoor is er niets te downloaden en ziet het
   bestand er overal hetzelfde uit, ook op een computer zonder Rijksoverheid
   Sans. */

type Fonts = {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  boldItalic: PDFFont
  mono: PDFFont
  monoBold: PDFFont
}

type Placed = { text: string; font: PDFFont; strike?: boolean }

export async function deckToPdf(
  deck: Deck,
  palette: Palette,
  options: { date: string | null; images?: ImageLibrary },
) {
  const document = await PDFDocument.create()
  document.setTitle(deck.title)
  document.setCreator('Presentatie maken')
  document.setProducer('Presentatie maken')

  const fonts: Fonts = {
    regular: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
    italic: await document.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await document.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await document.embedFont(StandardFonts.Courier),
    monoBold: await document.embedFont(StandardFonts.CourierBold),
  }

  const library = options.images ?? new Map()
  const images = lookup(library)
  /* Elk beeld één keer in het bestand, ook als het op meer dia's staat. */
  const embedded = new Map<string, PDFImage>()
  const embed = async (element: Extract<SlideElement, { type: 'image' }>) => {
    const ready = embedded.get(element.key)
    if (ready) return ready
    const image = library.get(element.key)
    if (!image) return null
    const pdfImage = await embedImage(document, image)
    embedded.set(element.key, pdfImage)
    return pdfImage
  }

  for (const [index, slide] of deck.slides.entries()) {
    const page = document.addPage([slideWidth, slideHeight])
    page.drawRectangle({
      x: 0,
      y: 0,
      width: slideWidth,
      height: slideHeight,
      color: color(palette.background),
    })
    const elements = buildSlide(slide, palette, {
      date: options.date,
      deckTitle: deck.title,
      number: index + 1,
      images,
    })
    for (const element of elements) {
      if (element.type === 'rect') {
        page.drawRectangle({
          x: element.x,
          y: slideHeight - element.y - element.h,
          width: element.w,
          height: element.h,
          color: color(element.fill),
          opacity: element.alpha,
        })
      } else if (element.type === 'image') {
        const pdfImage = await embed(element)
        if (!pdfImage) continue
        drawImage(page, element, pdfImage)
      } else {
        drawText(page, element, fonts)
      }
    }
  }

  return document.save()
}

async function embedImage(document: PDFDocument, image: DeckImage) {
  return image.mime === 'image/png' ? document.embedPng(image.bytes) : document.embedJpg(image.bytes)
}

/* Een beeld dat het vlak moet vullen, wordt groter getekend dan het vlak; wat
   buiten de pagina valt, snijdt de lezer zelf weg. Past het beeld erbinnen, dan
   staat het precies in zijn vak. */
function drawImage(page: PDFPage, element: Extract<SlideElement, { type: 'image' }>, image: PDFImage) {
  const scale =
    element.fit === 'cover'
      ? Math.max(element.w / image.width, element.h / image.height)
      : Math.min(element.w / image.width, element.h / image.height)
  const width = image.width * scale
  const height = image.height * scale
  page.drawImage(image, {
    x: element.x + (element.w - width) / 2,
    y: slideHeight - element.y - element.h - (height - element.h) / 2,
    width,
    height,
  })
}

function drawText(page: PDFPage, element: Extract<SlideElement, { type: 'text' }>, fonts: Fonts) {
  const measured = element.paragraphs
    .filter((paragraph) => paragraph.runs.length > 0)
    .map((paragraph) => {
      const indent = paragraph.indent ?? 0
      const lines = wrap(paragraph, element.w - indent, fonts)
      const lineHeight = (paragraph.lineHeight ?? 1.35) * paragraph.size
      return { paragraph, lines, lineHeight, indent }
    })

  const total = measured.reduce(
    (sum, item) =>
      sum +
      (item.paragraph.spaceBefore ?? 0) +
      item.lines.length * item.lineHeight +
      (item.paragraph.spaceAfter ?? 0),
    0,
  )

  let top = element.y
  if (element.valign === 'middle') top = element.y + Math.max(0, (element.h - total) / 2)

  for (const item of measured) {
    const paragraph = item.paragraph
    top += paragraph.spaceBefore ?? 0
    const baseline = top + paragraph.size * 0.8
    const textX = element.x + item.indent

    item.lines.forEach((line, index) => {
      if (index === 0 && paragraph.marker) drawMarker(page, paragraph, element.x, baseline, fonts)
      let x = textX
      for (const piece of line) {
        if (!piece.text) continue
        page.drawText(piece.text, {
          x,
          y: slideHeight - baseline,
          size: paragraph.size,
          font: piece.font,
          color: color(paragraph.color),
        })
        const width = piece.font.widthOfTextAtSize(piece.text, paragraph.size)
        if (piece.strike) {
          page.drawLine({
            start: { x, y: slideHeight - baseline + paragraph.size * 0.3 },
            end: { x: x + width, y: slideHeight - baseline + paragraph.size * 0.3 },
            thickness: Math.max(0.5, paragraph.size * 0.055),
            color: color(paragraph.color),
          })
        }
        x += width
      }
      top += item.lineHeight
    })
    top += paragraph.spaceAfter ?? 0
  }
}

function drawMarker(page: PDFPage, paragraph: Paragraph, elementX: number, baseline: number, fonts: Fonts) {
  const left = elementX + (paragraph.indent ?? 0) + (paragraph.hanging ?? 0)
  const width = paragraph.markerWidth ?? Math.abs(paragraph.hanging ?? 0)
  const size = paragraph.size

  if (paragraph.marker === '•') {
    const radius = Math.max(1.7, size * 0.095)
    page.drawCircle({
      x: left + radius + 2,
      y: slideHeight - baseline + size * 0.26,
      size: radius,
      color: color(paragraph.markerColor ?? paragraph.color),
    })
    return
  }

  const text = pdfText(paragraph.marker ?? '')
  const font = fonts.regular
  const textWidth = font.widthOfTextAtSize(text, size)
  page.drawText(text, {
    x: left + width - textWidth - 4,
    y: slideHeight - baseline,
    size,
    font,
    color: color(paragraph.markerColor ?? paragraph.color),
  })
}

function wrap(paragraph: Paragraph, maxWidth: number, fonts: Fonts): Placed[][] {
  const size = paragraph.size

  if (paragraph.mono) {
    return wrapByCharacter(paragraph, maxWidth, fonts)
  }

  type Unit = { text: string; font: PDFFont; strike?: boolean; space: boolean }
  const units: Unit[] = []
  for (const run of paragraph.runs) {
    const font = fontFor(run, paragraph, fonts)
    for (const part of pdfText(run.text).split(/(\s+)/)) {
      if (!part) continue
      units.push({ text: part, font, strike: run.strike, space: /^\s+$/.test(part) })
    }
  }

  const lines: Placed[][] = []
  let line: Placed[] = []
  let width = 0
  let pendingSpace = false

  for (const unit of units) {
    if (unit.space) {
      pendingSpace = line.length > 0
      continue
    }

    const wordWidth = unit.font.widthOfTextAtSize(unit.text, size)
    const spaceWidth = pendingSpace ? fonts.regular.widthOfTextAtSize(' ', size) : 0

    if (line.length > 0 && width + spaceWidth + wordWidth > maxWidth) {
      lines.push(line)
      line = []
      width = 0
      pendingSpace = false
    }

    if (line.length === 0 && wordWidth > maxWidth) {
      let chunk = ''
      for (const character of Array.from(unit.text)) {
        if (chunk && unit.font.widthOfTextAtSize(chunk + character, size) > maxWidth) {
          lines.push([{ text: chunk, font: unit.font, strike: unit.strike }])
          chunk = ''
        }
        chunk += character
      }
      if (chunk) {
        line = [{ text: chunk, font: unit.font, strike: unit.strike }]
        width = unit.font.widthOfTextAtSize(chunk, size)
      }
      pendingSpace = false
      continue
    }

    if (line.length > 0 && pendingSpace) {
      line.push({ text: ' ', font: fonts.regular })
      width += spaceWidth
    }
    line.push({ text: unit.text, font: unit.font, strike: unit.strike })
    width += wordWidth
    pendingSpace = false
  }

  if (line.length > 0) lines.push(line)
  return lines.length > 0 ? lines : [[]]
}

function wrapByCharacter(paragraph: Paragraph, maxWidth: number, fonts: Fonts): Placed[][] {
  const size = paragraph.size
  const font = paragraph.bold ? fonts.monoBold : fonts.mono
  const lines: Placed[][] = []

  for (const source of paragraph.runs) {
    let line = ''
    for (const character of Array.from(pdfText(source.text))) {
      if (line && font.widthOfTextAtSize(line + character, size) > maxWidth) {
        lines.push([{ text: line, font }])
        line = ''
      }
      line += character
    }
    lines.push([{ text: line, font }])
  }

  return lines.length > 0 ? lines : [[]]
}

function fontFor(run: Run, paragraph: Paragraph, fonts: Fonts): PDFFont {
  const bold = Boolean(run.bold || paragraph.bold)
  const italic = Boolean(run.italic || paragraph.italic)
  if (run.code || paragraph.mono) return bold ? fonts.monoBold : fonts.mono
  if (bold && italic) return fonts.boldItalic
  if (bold) return fonts.bold
  if (italic) return fonts.italic
  return fonts.regular
}

/* De standaardlettertypen van een PDF kennen de tekens uit WinAnsi: accenten,
   typografische aanhalingstekens, het euroteken en de puntjes. Alleen wat
   daarbuiten valt wordt een vraagteken, zodat drawText niet vastloopt. */
function pdfText(text: string) {
  return text
    .replaceAll('\t', '  ')
    /* De vakjes van een afvinklijst bestaan niet in WinAnsi; in de PDF worden
       ze leesbare haken in plaats van vraagtekens. */
    .replaceAll('\u2610', '[ ]')
    .replaceAll('\u2611', '[x]')
    .replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/g, '?')
}

function color(value: string) {
  const number = Number.parseInt(value.replace('#', ''), 16)
  return rgb(((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255)
}
