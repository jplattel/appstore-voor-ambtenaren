/* Een sneltoetskaart als PDF.

   De kaart wordt hier opgebouwd en niet als HTML afgedrukt: zo is het
   eindbestand hetzelfde op elke computer, ook als de systeemletter ontbreekt of
   de printer instellingen anders staan.

   Waarom een eigen lettertype: de standaardlettertypen in een PDF (Helvetica)
   kennen geen ⌘, ⇧ of pijl. `pdf-lib` gooit dan een fout, en de bestaande
   `pdfSafe` zou er een vraagteken van maken. Op een kaart met toetsen is dat
   precies het teken dat je niet kwijt wilt. Daarom gaat DejaVu Sans mee in het
   bestand: dat dekt alle tekens die hier voorkomen.

   De indeling is twee kolommen, zodat een kaart van veertig regels op één vel
   past in plaats van op twee. Alleen bij "Beide" staat alles in één kolom,
   omdat elke regel dan twee rijen toetsen naast elkaar heeft.

   Het merk staat bovenaan als losse vlakken en paden, niet als plaatje. Zo
   blijft het scherp op elk papierformaat en is er geen afbeelding nodig. */

import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Platform, Section } from './sheets'

const pageWidth = 595.28
const pageHeight = 841.89
const margin = 40
const bandHeight = 46
const footerHeight = 46
const columnGap = 22

const brand = rgb(0x3f / 255, 0x66 / 255, 0xe6 / 255)
const ink = rgb(0x22 / 255, 0x18 / 255, 0x3b / 255)
const muted = rgb(0x5d / 255, 0x55 / 255, 0x73 / 255)
const line = rgb(0xdf / 255, 0xe3 / 255, 0xf2 / 255)
const chipFill = rgb(0xee / 255, 0xf2 / 255, 0xfe / 255)
const chipLine = rgb(0xc6 / 255, 0xd3 / 255, 0xf4 / 255)
const white = rgb(1, 1, 1)

const titleSize = 21
const metaSize = 9
const introSize = 9
const sectionSize = 10
const keySize = 8.5
const noteSize = 9
const chipHeight = 12.5
const chipPadX = 3.8
const plusWidth = 8.4
const noteLeading = 11.5
const headingHeight = 18

/* Dezelfde paden als `src/brand/pilot-icon-wit.svg`, in de volgorde van de
   tekening. Het logo is 56,73 bij 104,22 eenheden. */
const logoPaths = [
  'M4.62,9.24c-1.21,0-2.4-.5-3.27-1.35C.5,7.02,0,5.83,0,4.62,0,4.33.03,4.01.08,3.72c.08-.29.16-.58.26-.87.13-.27.26-.55.45-.79.16-.27.34-.5.55-.71s.45-.4.71-.55c.24-.19.53-.32.79-.45.29-.11.58-.19.87-.26,1.5-.29,3.09.21,4.17,1.27.84.87,1.35,2.06,1.35,3.27s-.5,2.4-1.35,3.27c-.87.84-2.06,1.35-3.27,1.35Z',
  'M4.62,32.98c-1.18,0-2.36-.45-3.26-1.35-1.8-1.8-1.8-4.73,0-6.53L25.1,1.35c1.8-1.8,4.73-1.8,6.53,0,1.8,1.8,1.8,4.73,0,6.53L7.88,31.63c-.9.9-2.08,1.35-3.26,1.35Z',
  'M4.62,56.73c-1.18,0-2.36-.45-3.26-1.35-1.8-1.8-1.8-4.73,0-6.53L48.85,1.35c1.8-1.8,4.73-1.8,6.53,0,1.8,1.8,1.8,4.73,0,6.53L7.88,55.38c-.9.9-2.08,1.35-3.26,1.35Z',
  'M4.62,80.48c-1.18,0-2.36-.45-3.26-1.35-1.8-1.8-1.8-4.73,0-6.53L48.85,25.1c1.8-1.8,4.73-1.8,6.53,0s1.8,4.73,0,6.53L7.88,79.12c-.9.9-2.08,1.35-3.26,1.35Z',
  'M4.62,104.22c-1.18,0-2.36-.45-3.26-1.35-1.8-1.8-1.8-4.73,0-6.53l47.49-47.49c1.8-1.8,4.73-1.8,6.53,0,1.8,1.8,1.8,4.73,0,6.53L7.88,102.87c-.9.9-2.08,1.35-3.26,1.35Z',
  'M52.11,104.22c-2.55,0-4.62-2.07-4.62-4.62v-12.6l-15.86,15.86c-1.8,1.8-4.73,1.8-6.53,0s-1.8-4.73,0-6.53l23.75-23.75c1.32-1.32,3.31-1.71,5.03-1,1.72.72,2.85,2.4,2.85,4.27v23.75c0,2.55-2.07,4.62-4.62,4.62Z',
]
const logoWidth = 56.73
const logoHeight = 104.22

export type SheetContent = {
  /** De naam van het programma of van de eigen kaart. */
  title: string
  platform: Platform | 'both'
  /** Eén regel uitleg onder de titel. */
  intro?: string
  sections: Section[]
  /** Alleen voor de regel onder de titel, bijvoorbeeld "29 november 2026". */
  created: string
}

export type SheetFonts = {
  regular: Uint8Array
  bold: Uint8Array
}

type Block =
  | { kind: 'heading'; title: string; height: number }
  | { kind: 'row'; section: string; win: string[] | null; mac: string[] | null; note: string[]; height: number }

/**
 * De kaart als PDF. De lettertypen komen van buiten, zodat deze module ook
 * buiten de browser te gebruiken is; de app leest ze uit het eigen bestand.
 */
export async function sheetPdf(content: SheetContent, fonts: SheetFonts): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const regular = await doc.embedFont(fonts.regular, { subset: true })
  const bold = await doc.embedFont(fonts.bold, { subset: true })
  const text = new Text(regular, bold)

  doc.setTitle(`Sneltoetsen - ${content.title}`)
  doc.setAuthor('Pilot Informatie Autonomie')
  doc.setSubject('Sneltoetsen')
  doc.setCreator('Sneltoetsen, een app uit de Appstore voor Ambtenaren')
  doc.setProducer('pdf-lib')
  doc.setCreationDate(new Date())

  const columns = content.platform === 'both' ? 1 : 2
  const columnWidth = (pageWidth - margin * 2 - columnGap * (columns - 1)) / columns
  const keyWidth = columns === 1 ? 232 : 92
  const noteWidth = columnWidth - keyWidth - 8

  const blocks: Block[] = []
  for (const section of content.sections) {
    const rows = section.rows.filter((entry) =>
      content.platform === 'both'
        ? entry.win !== null || entry.mac !== null
        : (content.platform === 'mac' ? entry.mac : entry.win) !== null,
    )
    if (rows.length === 0) continue
    blocks.push({ kind: 'heading', title: section.title, height: headingHeight })
    for (const entry of rows) {
      const note = text.wrap(entry.note, noteSize, noteWidth)
      blocks.push({
        kind: 'row',
        section: section.title,
        win: entry.win,
        mac: entry.mac,
        note: note.slice(0, 6),
        height: Math.max(14, note.slice(0, 6).length * noteLeading + 4),
      })
    }
  }

  const writer = new Writer(doc, content, text, { columns, columnWidth, keyWidth })
  writer.newPage()
  writer.drawHeading()
  writer.drawBlocks(blocks)
  writer.drawClosing()
  writer.drawFooters()
  return doc.save()
}

/* Alle tekst gaat door deze klasse. Een eigen kaart mag elk teken bevatten, ook
   een teken dat het lettertype niet kent; dat zou `drawText` laten vastlopen.
   Per teken wordt daarom één keer geprobeerd of het kan, en zo niet wordt het
   een vraagteken. */
class Text {
  private known = new Map<string, boolean>()
  readonly regular: PDFFont
  readonly bold: PDFFont

  constructor(regular: PDFFont, bold: PDFFont) {
    this.regular = regular
    this.bold = bold
  }

  clean(value: string): string {
    let out = ''
    for (const character of value) {
      if (character === '\n') {
        out += ' '
        continue
      }
      out += this.fits(character) ? character : '?'
    }
    return out
  }

  private fits(character: string): boolean {
    const cached = this.known.get(character)
    if (cached !== undefined) return cached
    let ok = true
    try {
      this.regular.widthOfTextAtSize(character, noteSize)
    } catch {
      ok = false
    }
    this.known.set(character, ok)
    return ok
  }

  width(value: string, font: PDFFont, size: number): number {
    return font.widthOfTextAtSize(this.clean(value), size)
  }

  wrap(value: string, size: number, maxWidth: number): string[] {
    const words = this.clean(value).split(/\s+/).filter(Boolean)
    if (words.length === 0) return ['']
    const lines: string[] = []
    let current = ''
    for (const word of words) {
      const next = current ? `${current} ${word}` : word
      if (this.width(next, this.regular, size) <= maxWidth) {
        current = next
        continue
      }
      if (current) lines.push(current)
      /* Een woord dat op zichzelf al te breed is, wordt afgebroken in stukken. */
      if (this.width(word, this.regular, size) > maxWidth) {
        let piece = ''
        for (const character of word) {
          if (piece && this.width(piece + character, this.regular, size) > maxWidth) {
            lines.push(piece)
            piece = character
          } else piece += character
        }
        current = piece
      } else current = word
    }
    if (current) lines.push(current)
    return lines
  }

  cut(value: string, font: PDFFont, size: number, maxWidth: number): string {
    const clean = this.clean(value)
    if (this.width(clean, font, size) <= maxWidth) return clean
    let cut = clean
    while (cut.length > 0 && this.width(`${cut}...`, font, size) > maxWidth) cut = cut.slice(0, -1)
    return cut ? `${cut}...` : ''
  }
}

type Layout = { columns: number; columnWidth: number; keyWidth: number }

class Writer {
  private readonly doc: PDFDocument
  private readonly content: SheetContent
  private readonly text: Text
  private readonly layout: Layout
  private page!: PDFPage
  private column = 0
  private y = 0
  private columnTop = 0
  private readonly pages: PDFPage[] = []

  constructor(doc: PDFDocument, content: SheetContent, text: Text, layout: Layout) {
    this.doc = doc
    this.content = content
    this.text = text
    this.layout = layout
  }

  private get columnBottom() {
    return footerHeight + 12
  }

  private columnX(index = this.column) {
    return margin + index * (this.layout.columnWidth + columnGap)
  }

  newPage() {
    this.page = this.doc.addPage([pageWidth, pageHeight])
    this.pages.push(this.page)
    this.column = 0
    this.drawBand()
    this.y = pageHeight - bandHeight - 26
    this.columnTop = this.y
  }

  /* De blauwe balk met het logo. Op de eerste pagina staat de winkel rechts,
     op de volgende pagina's de titel, zodat een losse tweede pagina ook iets
     over zichzelf zegt. */
  private drawBand() {
    this.page.drawRectangle({
      x: 0,
      y: pageHeight - bandHeight,
      width: pageWidth,
      height: bandHeight,
      color: brand,
    })

    const height = 21
    const scale = height / logoHeight
    /* `drawSvgPath` zet de oorsprong linksboven en tekent daarna naar beneden,
       dus de bovenkant van het vak is de bovenkant van het logo. */
    const top = pageHeight - (bandHeight - height) / 2
    for (const path of logoPaths) {
      this.page.drawSvgPath(path, { x: margin, y: top, scale, color: white })
    }

    const nameX = margin + logoWidth * scale + 9
    this.page.drawText('Pilot Informatie Autonomie', {
      x: nameX,
      y: pageHeight - bandHeight / 2 - 4.2,
      size: 11.5,
      font: this.text.bold,
      color: white,
    })

    const first = this.pages.length === 1
    const aside = first ? 'Appstore voor Ambtenaren' : `Sneltoetsen · ${this.content.title}`
    const size = first ? 8 : 8.5
    const label = this.text.cut(aside, this.text.regular, size, pageWidth - nameX - margin - 50)
    const width = this.text.width(label, this.text.regular, size)
    this.page.drawText(label, {
      x: pageWidth - margin - width,
      y: pageHeight - bandHeight / 2 - 3,
      size,
      font: this.text.regular,
      color: white,
      opacity: 0.86,
    })
  }

  /** De kop boven de kolommen. Zet ook de bovenkant van de kolommen. */
  drawHeading() {
    const room = pageWidth - margin * 2
    this.y -= 8
    this.page.drawText('SNELTOETSEN', {
      x: margin,
      y: this.y,
      size: 7.5,
      font: this.text.bold,
      color: brand,
    })
    this.y -= titleSize + 2
    this.page.drawText(this.text.cut(this.content.title, this.text.bold, titleSize, room), {
      x: margin,
      y: this.y,
      size: titleSize,
      font: this.text.bold,
      color: ink,
    })
    this.y -= 13
    this.page.drawText(this.text.cut(this.metaLine(), this.text.regular, metaSize, room), {
      x: margin,
      y: this.y,
      size: metaSize,
      font: this.text.regular,
      color: muted,
    })

    if (this.content.intro) {
      this.y -= 13
      for (const lineText of this.text.wrap(this.content.intro, introSize, room).slice(0, 2)) {
        this.page.drawText(lineText, { x: margin, y: this.y, size: introSize, font: this.text.regular, color: muted })
        this.y -= introSize + 2.5
      }
    }

    this.y -= 8
    this.page.drawLine({
      start: { x: margin, y: this.y },
      end: { x: pageWidth - margin, y: this.y },
      thickness: 0.7,
      color: line,
    })
    this.y -= 14
    this.columnTop = this.y
  }

  private metaLine() {
    const label = this.content.platform === 'both' ? 'Links Windows, rechts macOS' : this.content.platform === 'mac' ? 'macOS' : 'Windows'
    const count = this.rows()
    return `${label} · ${count === 1 ? '1 sneltoets' : `${count} sneltoetsen`} · ${this.content.created}`
  }

  private rows() {
    return this.content.sections.reduce(
      (total, section) =>
        total +
        section.rows.filter((entry) =>
          this.content.platform === 'both'
            ? entry.win !== null || entry.mac !== null
            : (this.content.platform === 'mac' ? entry.mac : entry.win) !== null,
        ).length,
      0,
    )
  }

  private fits(height: number) {
    return this.y - height >= this.columnBottom
  }

  /** Naar de volgende kolom, of naar een nieuwe pagina met kolom één.
      Geeft terug of er een nieuwe pagina is begonnen. */
  private nextColumn() {
    if (this.column + 1 < this.layout.columns) {
      this.column += 1
      this.y = this.columnTop
      return false
    }
    this.newPage()
    this.drawHeading()
    return true
  }

  /* Hoe hoog elke kolom ongeveer mag worden, zodat de kolommen samen gevuld
     zijn en niet de eerste vol loopt terwijl de tweede leeg blijft. */
  private capacity(blocks: Block[], from: number) {
    let total = 0
    for (let index = from; index < blocks.length; index += 1) total += blocks[index].height
    return Math.max(0, total / this.layout.columns)
  }

  drawBlocks(blocks: Block[]) {
    const columns = this.layout.columns
    let index = 0
    let current = ''
    let filled = 0
    let target = this.capacity(blocks, 0)

    while (index < blocks.length) {
      const block = blocks[index]
      const next = blocks[index + 1]
      const needed = block.kind === 'heading' ? block.height + (next && next.kind === 'row' ? next.height : 0) : block.height

      const balanced = this.column + 1 < columns && filled >= target && this.y - needed >= this.columnBottom
      if (balanced || !this.fits(needed)) {
        const newPage = this.nextColumn()
        filled = 0
        if (newPage) target = this.capacity(blocks, index)
      }

      if (block.kind === 'heading') {
        current = block.title
        this.drawHeadingRow(block.title, false)
      } else {
        /* Een regel die bovenaan een nieuwe kolom begint, houdt de naam van de
           groep erboven, anders staat er een rij losse toetsen. */
        if (current !== block.section) {
          if (!this.fits(headingHeight + block.height)) {
            const newPage = this.nextColumn()
            if (newPage) target = this.capacity(blocks, index)
          }
          this.drawHeadingRow(block.section, true)
          current = block.section
        }
        this.drawRow(block)
      }

      filled += block.height
      index += 1
    }
  }

  private drawHeadingRow(title: string, continuation: boolean) {
    const room = this.layout.columnWidth
    const label = continuation ? `${title} (vervolg)` : title
    this.page.drawText(this.text.cut(label, this.text.bold, sectionSize, room), {
      x: this.columnX(),
      y: this.y - 7,
      size: sectionSize,
      font: this.text.bold,
      color: ink,
    })
    this.page.drawLine({
      start: { x: this.columnX(), y: this.y - 13 },
      end: { x: this.columnX() + room, y: this.y - 13 },
      thickness: 0.6,
      color: line,
    })
    this.y -= headingHeight
  }

  private drawRow(block: Extract<Block, { kind: 'row' }>) {
    const x = this.columnX()
    const baseline = this.y - 4
    const keyWidth = this.layout.keyWidth

    if (this.content.platform === 'both') {
      const half = keyWidth / 2 - 6
      this.drawKeys(block.win, x, baseline, half)
      this.drawKeys(block.mac, x + keyWidth / 2, baseline, half)
    } else {
      this.drawKeys(this.content.platform === 'mac' ? block.mac : block.win, x, baseline, keyWidth - 6)
    }

    const noteX = x + keyWidth + 8
    block.note.forEach((part, index) => {
      this.page.drawText(part, {
        x: noteX,
        y: baseline - index * noteLeading,
        size: noteSize,
        font: this.text.regular,
        color: ink,
      })
    })

    this.y -= block.height
  }

  /* Een toets als een klein vakje, met een plus ertussen. Past de reeks niet,
     dan stopt hij met puntjes in plaats van over de omschrijving te schuiven. */
  private drawKeys(keys: string[] | null, x: number, baseline: number, maxWidth: number) {
    if (!keys || keys.length === 0) return
    let cursor = x
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index] ?? ''
      const chipWidth = Math.max(14, this.text.width(key, this.text.bold, keySize) + chipPadX * 2)
      const plus = index > 0 ? plusWidth : 0
      if (cursor + plus + chipWidth > x + maxWidth) {
        this.page.drawText('...', { x: cursor, y: baseline, size: keySize, font: this.text.bold, color: muted })
        return
      }
      cursor += plus
      if (index > 0) {
        this.page.drawText('+', {
          x: cursor - plusWidth / 2 - 1.6,
          y: baseline,
          size: keySize,
          font: this.text.regular,
          color: muted,
        })
      }
      this.page.drawRectangle({
        x: cursor,
        y: baseline - 3.4,
        width: chipWidth,
        height: chipHeight,
        color: chipFill,
        borderColor: chipLine,
        borderWidth: 0.6,
      })
      const label = this.text.cut(key, this.text.bold, keySize, chipWidth - chipPadX * 2)
      const labelWidth = this.text.width(label, this.text.bold, keySize)
      this.page.drawText(label, {
        x: cursor + (chipWidth - labelWidth) / 2,
        y: baseline,
        size: keySize,
        font: this.text.bold,
        color: ink,
      })
      cursor += chipWidth
    }
  }

  /* De sluitregel onder de laatste kaart. Hij zegt waar de kaart vandaan komt
     en dat de lijst niet volledig is; zonder die regel leest een uitgeprinte
     kaart als een belofte. */
  drawClosing() {
    const room = this.layout.columnWidth
    const lines = this.text.wrap(
      'De meest gebruikte sneltoetsen. Ze kunnen per versie en per instelling verschillen; kijk bij twijfel in het menu van het programma. Deze kaart is gemaakt met de app Sneltoetsen. Er is niets verstuurd.',
      noteSize,
      room,
    )
    const height = lines.length * noteLeading + 12
    if (!this.fits(height)) this.nextColumn()
    this.page.drawLine({
      start: { x: this.columnX(), y: this.y },
      end: { x: this.columnX() + room, y: this.y },
      thickness: 0.6,
      color: line,
    })
    this.y -= 10
    for (const lineText of lines) {
      this.page.drawText(lineText, { x: this.columnX(), y: this.y, size: noteSize, font: this.text.regular, color: muted })
      this.y -= noteLeading
    }
  }

  drawFooters() {
    const total = this.pages.length
    this.pages.forEach((page, index) => {
      page.drawLine({
        start: { x: margin, y: footerHeight },
        end: { x: pageWidth - margin, y: footerHeight },
        thickness: 0.6,
        color: line,
      })
      const left = 'Pilot Informatie Autonomie · Appstore voor Ambtenaren'
      page.drawText(this.text.cut(left, this.text.regular, 7.5, pageWidth - margin * 2 - 70), {
        x: margin,
        y: footerHeight - 14,
        size: 7.5,
        font: this.text.regular,
        color: muted,
      })
      const right = `pagina ${index + 1} van ${total}`
      const width = this.text.width(right, this.text.regular, 7.5)
      page.drawText(right, {
        x: pageWidth - margin - width,
        y: footerHeight - 14,
        size: 7.5,
        font: this.text.regular,
        color: muted,
      })
    })
  }
}
