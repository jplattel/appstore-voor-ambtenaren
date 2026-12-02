/* Eén dia als lijst met vlakken en tekstblokken, in een veld van 960 bij 540.
   Het voorbeeld, de PDF en de PowerPoint lezen alle drie deze lijst. Eén eenheid
   is één punt in de PDF en 12700 EMU in de PowerPoint, dus dezelfde getallen
   werken overal. */

import type { Block, Run, Slide } from './deck'
import { textOf } from './deck'
import type { Palette } from './theme'

export const slideWidth = 960
export const slideHeight = 540

const marginX = 76
const contentWidth = slideWidth - marginX * 2

export type Paragraph = {
  runs: Run[]
  size: number
  color: string
  bold?: boolean
  italic?: boolean
  align?: 'left' | 'center' | 'right'
  /** Een opsommingsteken of nummer vóór de eerste regel. */
  marker?: string | null
  markerColor?: string
  markerWidth?: number
  /** Waar de tekst begint, vanaf de linkerkant van het blok. */
  indent?: number
  /** Negatief: de breedte van het teken links van de tekst. */
  hanging?: number
  spaceBefore?: number
  spaceAfter?: number
  lineHeight?: number
  mono?: boolean
}

export type SlideElement =
  | { type: 'rect'; x: number; y: number; w: number; h: number; fill: string; alpha?: number }
  | {
      type: 'text'
      x: number
      y: number
      w: number
      h: number
      valign?: 'top' | 'middle'
      paragraphs: Paragraph[]
    }
  | {
      type: 'image'
      x: number
      y: number
      w: number
      h: number
      /** De sleutel in de beeldbibliotheek; de export zoekt daar de bytes. */
      key: string
      /** Een blob-adres voor het voorbeeld op het scherm. */
      url: string
      /** De beschrijving, voor wie het beeld niet ziet. */
      alt: string
      fit: 'cover' | 'contain'
    }

/** Wat de opmaak van een beeld nodig heeft: waar het staat en hoe groot het is. */
export type LookedUpImage = { key: string; url: string; width: number; height: number }

export type BuildOptions = {
  date: string | null
  deckTitle: string
  number: number
  /** Zoekt een beeld bij het pad dat in de Markdown staat. */
  images?: (src: string) => LookedUpImage | null
}

export function buildSlide(slide: Slide, palette: Palette, options: BuildOptions): SlideElement[] {
  /* Een achtergrondfoto ligt onder alles, met daarover een lichte waas zodat
     de tekst leesbaar blijft. */
  const backdrop = background(slide, palette, options)
  const framed = backdrop.length > 0
  const body =
    slide.kind === 'cover'
      ? cover(slide, palette, options, framed)
      : slide.kind === 'statement'
        ? statement(slide, palette, options)
        : slide.kind === 'quote'
          ? quote(slide, palette, options)
          : content(slide, palette, options)
  return [...backdrop, ...body]
}

function background(slide: Slide, palette: Palette, options: BuildOptions): SlideElement[] {
  const background = slide.background
  if (!background) return []
  const image = options.images?.(background.src)
  if (!image) return []

  const elements: SlideElement[] = []
  if (background.position === 'full') {
    elements.push({
      type: 'image',
      x: 0,
      y: 0,
      w: slideWidth,
      h: slideHeight,
      key: image.key,
      url: image.url,
      alt: '',
      fit: 'cover',
    })
    /* Bij een titelblad een paneel onder de tekst; op een gewone dia een kaart
       die het hele tekstvlak afdekt. De foto blijft langs de rand zichtbaar. */
    elements.push(
      slide.kind === 'cover'
        ? { type: 'rect', x: 0, y: 0, w: 630, h: slideHeight, fill: palette.background, alpha: 0.9 }
        : { type: 'rect', x: 44, y: 30, w: slideWidth - 88, h: 480, fill: palette.background, alpha: 0.92 },
    )
    return elements
  }

  const width = Math.round((slideWidth * (background.size ?? 50)) / 100)
  const x = background.position === 'left' ? 0 : slideWidth - width
  const fitted = fitInside(image, width, slideHeight)
  elements.push({
    type: 'image',
    x: x + (width - fitted.w) / 2,
    y: (slideHeight - fitted.h) / 2,
    w: fitted.w,
    h: fitted.h,
    key: image.key,
    url: image.url,
    alt: '',
    fit: 'contain',
  })
  if (slide.kind !== 'cover') {
    elements.push({ type: 'rect', x: 44, y: 30, w: slideWidth - 88, h: 480, fill: palette.background, alpha: 0.92 })
  }
  return elements
}

/* De grootste maat met dezelfde verhouding die binnen een vlak past. */
export function fitInside(image: { width: number; height: number }, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height)
  return { w: Math.max(1, image.width * scale), h: Math.max(1, image.height * scale) }
}

/* Een beeld dat niet is meegeleverd: een leeg vlak met de beschrijving, zodat
   de dia niet stilzwijgend leeg blijft. */
function placeholder(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  palette: Palette,
): SlideElement[] {
  return [
    { type: 'rect', x, y, w, h, fill: palette.codeBackground },
    {
      type: 'text',
      x: x + 10,
      y: y + Math.max(0, h / 2 - 18),
      w: Math.max(40, w - 20),
      h: 36,
      valign: 'middle',
      paragraphs: [
        {
          runs: [{ text: label }],
          size: 10.5,
          italic: true,
          align: 'center',
          color: palette.muted,
          lineHeight: 1.3,
        },
      ],
    },
  ]
}

function cover(slide: Slide, palette: Palette, options: BuildOptions, framed: boolean): SlideElement[] {
  const elements: SlideElement[] = [{ type: 'rect', x: 0, y: 0, w: 14, h: slideHeight, fill: palette.accent }]
  const title = textOf(slide.title)
  // Naast een achtergrondfoto staat de tekst in het lichte paneel links.
  const width = framed ? 470 : 720
  let top = 174

  if (title) {
    const size = pick(title.length, [
      [28, 42],
      [42, 38],
      [58, 33],
      [76, 29],
    ], 25)
    const height = estimateLines(title, width, size, true) * size * 1.12
    elements.push({ type: 'rect', x: marginX, y: 150, w: 64, h: 5, fill: palette.accent })
    elements.push({
      type: 'text',
      x: marginX,
      y: 174,
      w: width,
      h: height + 6,
      paragraphs: [{ runs: slide.title, size, bold: true, color: palette.ink, lineHeight: 1.12 }],
    })
    top = 174 + height + 24
  }

  if (slide.subtitle) {
    const bottom = options.date ? 478 : 500
    const available = Math.max(30, bottom - top)
    const subtitle = textOf(slide.subtitle)
    const subtitleWidth = framed ? 450 : 700
    let size = 18
    while (size > 12 && estimateLines(subtitle, subtitleWidth, size, false) * size * 1.45 > available) size -= 0.5
    elements.push({
      type: 'text',
      x: marginX,
      y: top,
      w: subtitleWidth,
      h: available,
      paragraphs: [{ runs: slide.subtitle, size, color: palette.muted, lineHeight: 1.45 }],
    })
  }

  if (options.date) {
    elements.push({
      type: 'text',
      x: marginX,
      y: 484,
      w: 600,
      h: 20,
      paragraphs: [{ runs: [{ text: options.date }], size: 11.5, color: palette.muted, lineHeight: 1.2 }],
    })
  }
  return elements
}

function content(slide: Slide, palette: Palette, options: BuildOptions): SlideElement[] {
  const elements: SlideElement[] = []
  const split = slide.split ? splitLayout(slide) : null
  const column = split ? { x: marginX, w: split.textWidth } : { x: marginX, w: contentWidth }
  let top = 76

  const title = textOf(slide.title)
  if (title) {
    const size = pick(title.length, [
      [34, 30],
      [52, 27],
      [70, 24],
    ], 21)
    const height = estimateLines(title, column.w, size, true) * size * 1.16
    elements.push({
      type: 'text',
      x: column.x,
      y: 52,
      w: column.w,
      h: height,
      paragraphs: [{ runs: slide.title, size, bold: true, color: palette.ink, lineHeight: 1.16 }],
    })
    top = 52 + height + 14
    elements.push({ type: 'rect', x: column.x, y: top, w: 64, h: 4, fill: palette.accent })
    top += 28
  }

  const available = Math.max(40, 500 - top)
  const blocks = split ? split.blocks : slide.blocks
  let size = bodySize(slide.chars)
  let built = flow(blocks, palette, size, top, column, options)
  /* Past de inhoud niet boven de voettekst, dan wordt hij stapsgewijs kleiner.
     Het voorbeeld, de PDF en de PowerPoint gebruiken dezelfde maat. */
  let guard = 0
  while (built.height > available && size > 9.5 && guard < 40) {
    size -= 0.5
    built = flow(blocks, palette, size, top, column, options)
    guard += 1
  }
  elements.push(...built.elements)

  if (split) elements.push(...splitImage(split, palette, options))

  footer(elements, palette, options)
  return elements
}

/* OciDeck zet tekst en een beeld naast elkaar. De tekst krijgt de linkerkant en
   het beeld de rechterkolom, gecentreerd in de hoogte die overblijft. */
function splitLayout(slide: Slide) {
  const image = slide.blocks.find((block) => block.kind === 'image')
  const share = Math.min(55, Math.max(25, slide.imageWidth ?? 40))
  const imageWidth = Math.round((contentWidth * share) / 100)
  const gap = 34
  const textWidth = contentWidth - imageWidth - gap
  return {
    image,
    imageWidth,
    textWidth,
    imageX: marginX + textWidth + gap,
    blocks: slide.blocks.filter((block) => block !== image),
  }
}

function splitImage(
  split: ReturnType<typeof splitLayout>,
  palette: Palette,
  options: BuildOptions,
): SlideElement[] {
  const area = { x: split.imageX, y: 76, w: split.imageWidth, h: 500 - 76 }
  const block = split.image
  if (!block || block.kind !== 'image') return []
  const image = options.images?.(block.src)
  if (!image) return placeholder(area.x, area.y, area.w, area.h, block.alt || block.src, palette)
  const fitted = fitInside(image, area.w, area.h)
  return [
    {
      type: 'image',
      x: area.x + (area.w - fitted.w) / 2,
      y: area.y + (area.h - fitted.h) / 2,
      w: fitted.w,
      h: fitted.h,
      key: image.key,
      url: image.url,
      alt: block.alt,
      fit: 'contain',
    },
  ]
}

type Column = { x: number; w: number }

/* De inhoud van een dia loopt van boven naar beneden: een groep tekst, dan een
   tabel, een formule of een beeld, dan weer tekst. Elke stap schuift de
   volgende op. */
function flow(blocks: Block[], palette: Palette, size: number, top: number, column: Column, options: BuildOptions) {
  const elements: SlideElement[] = []
  let y = top
  let index = 0

  while (index < blocks.length) {
    const block = blocks[index]

    if (block.kind === 'table') {
      const table = tableElements(block, palette, size, y, column)
      elements.push(...table.elements)
      y = table.y
      index += 1
      continue
    }

    if (block.kind === 'math') {
      const lineHeight = size * 1.55
      const height = block.lines.length * lineHeight + 10
      elements.push({
        type: 'text',
        x: column.x,
        y,
        w: column.w,
        h: height,
        paragraphs: block.lines.map((line) => ({
          runs: [{ text: line }],
          size: size * 1.02,
          italic: true,
          align: 'center' as const,
          color: palette.ink,
          lineHeight: 1.55,
        })),
      })
      y += height
      index += 1
      continue
    }

    if (block.kind === 'image') {
      const width = Math.min(column.w, block.width ?? column.w)
      const image = options.images?.(block.src)
      if (!image) {
        const height = Math.min(90, Math.max(60, (500 - y) * 0.5))
        elements.push(...placeholder(column.x, y, width, height, block.alt || block.src, palette))
        y += height + 12
      } else {
        // Een beeld deelt de hoogte met de tekst die erna komt.
        const maxHeight = Math.max(60, Math.min(320, (500 - y) * 0.6))
        const fitted = fitInside(image, width, maxHeight)
        elements.push({
          type: 'image',
          x: column.x + (width - fitted.w) / 2,
          y,
          w: fitted.w,
          h: fitted.h,
          key: image.key,
          url: image.url,
          alt: block.alt,
          fit: 'contain',
        })
        y += fitted.h + 12
      }
      index += 1
      continue
    }

    // Een reeks tekstblokken tot de volgende tabel, formule of afbeelding.
    const group: Block[] = []
    while (
      index < blocks.length &&
      blocks[index].kind !== 'table' &&
      blocks[index].kind !== 'math' &&
      blocks[index].kind !== 'image'
    ) {
      group.push(blocks[index])
      index += 1
    }
    const paragraphs = bodyParagraphs(group, size, palette)
    const height = Math.max(size * 1.4, estimateHeight(paragraphs, column.w))
    elements.push({
      type: 'text',
      x: column.x,
      y,
      w: column.w,
      h: height,
      paragraphs,
    })
    y += height
  }

  return { elements, height: y - top }
}

/* Een tabel als echte tabel: elke cel een eigen tekstvak met een streep
   eronder. De kolombreedte volgt de hoeveelheid tekst, zodat een kolom met
   "Status" niet even breed wordt als een kolom met een zin. */
function tableElements(
  block: Extract<Block, { kind: 'table' }>,
  palette: Palette,
  size: number,
  top: number,
  column: Column,
) {
  const elements: SlideElement[] = []
  const columns = Math.max(
    1,
    block.header.length,
    ...block.rows.map((row) => row.length),
  )
  const fontSize = Math.max(8.5, size * 0.84)
  const lineHeight = 1.32
  const padX = 7
  const padY = 6

  const weights = Array.from({ length: columns }, (_, index) => {
    const lengths = [textOf(block.header[index] ?? []).length, ...block.rows.map((row) => textOf(row[index] ?? []).length)]
    return Math.min(38, Math.max(7, Math.max(...lengths, 1)))
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const widths = weights.map((weight) => (column.w * weight) / total)
  const lefts: number[] = []
  let x = column.x
  for (const width of widths) {
    lefts.push(x)
    x += width
  }

  const rowHeight = (cells: Run[][]) => {
    let lines = 1
    for (let index = 0; index < columns; index += 1) {
      const available = Math.max(24, widths[index] - padX * 2)
      lines = Math.max(lines, estimateLines(textOf(cells[index] ?? []), available, fontSize, false))
    }
    return lines * fontSize * lineHeight + padY * 2
  }

  let y = top + 4
  const emit = (cells: Run[][], bold: boolean, color: string) => {
    const height = rowHeight(cells)
    for (let index = 0; index < columns; index += 1) {
      const runs = cells[index] ?? []
      elements.push({
        type: 'text',
        x: lefts[index] + padX,
        y: y + padY,
        w: widths[index] - padX * 2,
        h: Math.max(fontSize * lineHeight, height - padY * 2),
        paragraphs: [
          {
            runs: runs.length > 0 ? runs : [{ text: '' }],
            size: fontSize,
            bold,
            color,
            align: block.aligns[index] ?? 'left',
            lineHeight,
          },
        ],
      })
    }
    y += height
  }

  const hasHeader = block.header.some((cell) => textOf(cell).trim().length > 0)
  if (hasHeader) {
    emit(block.header, true, palette.ink)
    elements.push({ type: 'rect', x: column.x, y, w: column.w, h: 1.4, fill: palette.accent })
    y += 2
  }
  block.rows.forEach((row, index) => {
    emit(row, false, palette.ink)
    if (index < block.rows.length - 1) {
      elements.push({ type: 'rect', x: column.x, y, w: column.w, h: 1, fill: palette.rule })
      y += 1
    }
  })

  return { elements, y: y + 14 }
}

function statement(slide: Slide, palette: Palette, options: BuildOptions): SlideElement[] {
  const elements: SlideElement[] = []
  const title = textOf(slide.title)
  let size = pick(title.length, [
    [30, 44],
    [46, 39],
    [66, 34],
  ], 29)
  let height = estimateLines(title, 720, size, true) * size * 1.14
  /* Een langere uitspraak blijft binnen het vel, ook zonder onderbreking. */
  while (height > 360 && size > 18) {
    size -= 1
    height = estimateLines(title, 720, size, true) * size * 1.14
  }
  const top = Math.max(90, 258 - height / 2)

  elements.push({ type: 'rect', x: (slideWidth - 56) / 2, y: top - 30, w: 56, h: 5, fill: palette.accent })
  elements.push({
    type: 'text',
    x: 120,
    y: top,
    w: 720,
    h: height + 6,
    paragraphs: [
      { runs: slide.title, size, bold: true, align: 'center', color: palette.ink, lineHeight: 1.14 },
    ],
  })
  footer(elements, palette, options)
  return elements
}

function quote(slide: Slide, palette: Palette, options: BuildOptions): SlideElement[] {
  const elements: SlideElement[] = []
  const source = slide.blocks[0]?.kind === 'quote' ? slide.blocks[0].runs : []
  const attribution = slide.blocks[1]?.kind === 'paragraph' ? slide.blocks[1].runs : null
  const text = textOf(source)
  let size = pick(text.length, [
    [80, 30],
    [140, 26],
    [200, 22],
  ], 19)
  let height = estimateLines(text, 700, size, false) * size * 1.32
  /* Ook een lang citaat blijft boven de bron en de voettekst. */
  while (height > 330 && size > 14) {
    size -= 0.7
    height = estimateLines(text, 700, size, false) * size * 1.32
  }
  const top = Math.max(100, 258 - height / 2)

  elements.push({ type: 'rect', x: marginX, y: top - 10, w: 5, h: height + 20, fill: palette.accent })
  elements.push({
    type: 'text',
    x: marginX + 32,
    y: top,
    w: 700,
    h: height + 6,
    paragraphs: [{ runs: source, size, italic: true, color: palette.ink, lineHeight: 1.32 }],
  })
  if (attribution) {
    elements.push({
      type: 'text',
      x: marginX + 32,
      y: top + height + 24,
      w: 700,
      h: 30,
      paragraphs: [{ runs: attribution, size: 14.5, color: palette.muted, lineHeight: 1.3 }],
    })
  }
  footer(elements, palette, options)
  return elements
}

function footer(elements: SlideElement[], palette: Palette, options: BuildOptions) {
  elements.push({ type: 'rect', x: marginX, y: 500, w: contentWidth, h: 1, fill: palette.rule })
  elements.push({
    type: 'text',
    x: marginX,
    y: 509,
    w: 640,
    h: 16,
    paragraphs: [
      {
        runs: [{ text: truncate(options.deckTitle, 74) }],
        size: 9.5,
        color: palette.muted,
        lineHeight: 1.2,
      },
    ],
  })
  /* Het dianummer heeft een eigen vak, zodat het niet onder de doorlopende
     titel kan schuiven als die lang is. */
  elements.push({
    type: 'text',
    x: 780,
    y: 509,
    w: contentWidth - 704,
    h: 16,
    paragraphs: [
      { runs: [{ text: String(options.number) }], size: 9.5, align: 'right', color: palette.muted, lineHeight: 1.2 },
    ],
  })
}

/** De hoogte van een reeks alinea's, met dezelfde schatting als de titels. */
function estimateHeight(paragraphs: Paragraph[], width: number) {
  let total = 0
  for (const paragraph of paragraphs) {
    const indent = paragraph.indent ?? 0
    const available = Math.max(40, width - indent)
    const text = textOf(paragraph.runs)
    const factor = paragraph.mono ? 0.6 : paragraph.bold ? 0.55 : 0.52
    const perLine = Math.max(4, Math.floor(available / (paragraph.size * factor)))
    const lines = Math.max(1, Math.ceil(text.length / perLine))
    total += lines * paragraph.size * (paragraph.lineHeight ?? 1.35)
    total += (paragraph.spaceBefore ?? 0) + (paragraph.spaceAfter ?? 0)
  }
  return total
}

export function bodyParagraphs(blocks: Block[], size: number, palette: Palette): Paragraph[] {
  const paragraphs: Paragraph[] = []
  const lead = blocks.length > 1

  for (const [index, block] of blocks.entries()) {
    if (block.kind === 'paragraph') {
      const isLead = lead && index === 0
      paragraphs.push({
        runs: block.runs,
        size: isLead ? size + 1.5 : size,
        color: isLead ? palette.muted : palette.ink,
        lineHeight: 1.4,
        spaceAfter: 12,
      })
    } else if (block.kind === 'heading') {
      paragraphs.push({
        runs: block.runs,
        size: size * 1.15,
        bold: true,
        color: palette.accent,
        lineHeight: 1.25,
        spaceBefore: 10,
        spaceAfter: 4,
      })
    } else if (block.kind === 'list') {
      block.items.forEach((item, itemIndex) => {
        const last = itemIndex === block.items.length - 1
        paragraphs.push({
          runs: item.runs,
          size: item.level === 0 ? size : size - 1,
          color: palette.ink,
          marker: item.marker,
          markerColor: item.level === 0 ? palette.accent : palette.muted,
          markerWidth: 22,
          indent: 22 + item.level * 28,
          hanging: -22,
          lineHeight: 1.35,
          spaceAfter: last ? 12 : item.level === 0 ? 6 : 3,
        })
      })
    } else if (block.kind === 'quote') {
      paragraphs.push({
        runs: block.runs,
        size: size * 1.1,
        italic: true,
        color: palette.accent,
        lineHeight: 1.35,
        spaceBefore: 4,
        spaceAfter: 10,
      })
    } else if (block.kind === 'code') {
      block.lines.forEach((line, lineIndex) => {
        paragraphs.push({
          runs: [{ text: line.length > 0 ? line : ' ' }],
          size: Math.max(9, size * 0.88),
          mono: true,
          color: palette.ink,
          lineHeight: 1.3,
          indent: 10,
          spaceAfter: lineIndex === block.lines.length - 1 ? 12 : 0,
        })
      })
    }
  }
  return paragraphs
}

export function bodySize(chars: number) {
  if (chars <= 260) return 20
  if (chars <= 400) return 18
  if (chars <= 560) return 16.5
  if (chars <= 720) return 15
  if (chars <= 880) return 13.5
  return 12.5
}

function pick(length: number, steps: [number, number][], fallback: number) {
  for (const [limit, size] of steps) {
    if (length <= limit) return size
  }
  return fallback
}

/** Hoeveel regels een titel ongeveer wordt. Het voorbeeld en de uitvoer houden
    dezelfde schatting aan, zodat de streep eronder overal op dezelfde plek staat. */
export function estimateLines(text: string, width: number, size: number, bold: boolean) {
  const perLine = Math.max(8, Math.floor(width / (size * (bold ? 0.55 : 0.52))))
  return Math.max(1, Math.ceil(text.length / perLine))
}

function truncate(text: string, limit: number) {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean
}
