/* De brug naar OciDeck en Marp. Beide lezen een presentatie als Markdown met
   een YAML-bovenkop en `---` tussen de dia's; dat is precies wat deze app al
   schrijft. Hier staat het lezen van een bestand (.md of .ocideck-pakket) en
   het schrijven van een bron die OciDeck, Marp en andere lezers oppakken. */

import JSZip from 'jszip'
import { readTextFile } from '@shared/_components'
import { imagesFromPackage, type DeckImage } from './assets'
import type { Block, Deck, Run } from './deck'

export const ocideckUrl = 'https://librekat.nl/nl/ocideck/'

export type OpenedDeck = {
  text: string
  name: string
  /** Uit een .ocideck-pakket: de afbeeldingen die er verder in zaten. */
  images: DeckImage[]
}

/** Leest een Marp- of OciDeck-bestand. Een .ocideck is een zip met de bron erin. */
export async function openDeckFile(file: File): Promise<OpenedDeck> {
  if (/\.ocideck$/i.test(file.name)) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const markdown = Object.values(zip.files).filter((entry) => !entry.dir && /\.(md|markdown)$/i.test(entry.name))
    if (markdown.length === 0) {
      throw new Error('In dit pakket zit geen Markdown-bestand. Open het in OciDeck en bewaar het daar opnieuw.')
    }
    // De bron staat in de hoofdmap; anders het grootste bestand.
    const root = markdown.find((entry) => !entry.name.includes('/'))
    const chosen = root ?? markdown.sort((a, b) => b.name.length - a.name.length)[0]
    const pictures = await imagesFromPackage(zip)
    return {
      text: await chosen.async('string'),
      name: chosen.name.replace(/\.[^.]+$/, ''),
      images: pictures.images,
    }
  }

  const text = await readTextFile(file)
  return { text, name: file.name.replace(/\.[^.]+$/, ''), images: [] }
}

type MarpOptions = {
  /** De datum onderaan het titelblad; null laat hem weg. */
  date: string | null
}

/** Schrijft de presentatie als Marp-Markdown, met de bovenkop die OciDeck verwacht. */
export function toMarpMarkdown(deck: Deck, options: MarpOptions): string {
  const lines: string[] = ['---', 'marp: true', 'theme: ocideck', 'paginate: true']
  lines.push(`title: ${yaml(deck.title)}`)
  if (deck.author) lines.push(`author: ${yaml(deck.author)}`)
  if (options.date) lines.push(`date: ${yaml(options.date)}`)
  lines.push('ocideck_format: 1', '---', '')

  deck.slides.forEach((slide, index) => {
    // Lege regels van de vorige dia horen niet bij de scheiding.
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    if (index > 0) lines.push('', '---', '')
    lines.push(`<!-- _class: ${sldeck(slide.kind)} -->`, '')

    if (slide.background) {
      const side =
        slide.background.position === 'full' ? '' : `${slide.background.position}:${slide.background.size ?? 50}%`
      const size = slide.background.position === 'full' && slide.background.size ? ` ${slide.background.size}%` : ''
      lines.push(`![bg${side ? ` ${side}` : size}](${slide.background.src})`, '')
    }

    if (slide.kind === 'cover') {
      if (slide.title.length > 0) lines.push(`# ${inline(slide.title)}`, '')
      if (slide.subtitle) lines.push(inline(slide.subtitle), '')
    } else if (slide.kind === 'quote') {
      const quote = slide.blocks.find((block) => block.kind === 'quote')
      const source = slide.blocks.find((block) => block.kind === 'paragraph')
      if (quote && quote.kind === 'quote') lines.push(`> ${inline(quote.runs)}`, '')
      if (source && source.kind === 'paragraph') lines.push(inline(source.runs), '')
    } else {
      if (slide.title.length > 0) lines.push(`# ${inline(slide.title)}`, '')
      for (const block of slide.blocks) lines.push(...blockLines(block), '')
    }

    if (slide.notes) {
      lines.push('<!--', cleanNote(slide.notes), '-->', '')
    }
  })

  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return `${lines.join('\n')}\n`
}

function sldeck(kind: string) {
  return kind === 'cover' ? 'title no-logo' : 'logo-safe'
}

function blockLines(block: Block): string[] {
  switch (block.kind) {
    case 'paragraph':
      return [guardLineStart(inline(block.runs))]
    case 'heading':
      return [`## ${inline(block.runs)}`]
    case 'list':
      return block.items.map((item) => {
        const indent = '  '.repeat(item.level)
        const marker = item.numbered ? `${item.number || 1}.` : '-'
        return `${indent}${marker} ${inline(item.runs)}`
      })
    case 'quote':
      return [`> ${inline(block.runs)}`]
    case 'code': {
      const fence = '`'.repeat(Math.max(3, longestFence(block.lines) + 1))
      return [fence, ...block.lines, fence]
    }
    case 'math':
      return ['$$', ...block.lines, '$$']
    case 'image':
      return [`![${block.alt || (block.width ? `w:${block.width}` : '')}](${block.src})`]
    case 'table': {
      const width = Math.max(block.header.length, ...block.rows.map((row) => row.length))
      const row = (cells: Run[][]) =>
        `| ${Array.from({ length: width }, (_, index) => inline(cells[index] ?? [], true)).join(' | ')} |`
      const delimiter = Array.from({ length: width }, (_, index) => {
        const align = block.aligns[index] ?? 'left'
        if (align === 'center') return ':---:'
        if (align === 'right') return '---:'
        return ':---'
      })
      return [row(block.header), `| ${delimiter.join(' | ')} |`, ...block.rows.map(row)]
    }
  }
}

function longestFence(lines: string[]) {
  let longest = 0
  for (const line of lines) {
    const match = /^\s*(`{3,})/.exec(line)
    if (match) longest = Math.max(longest, match[1].length)
  }
  return longest
}

function cleanNote(note: string) {
  // Een `-->` in een notitie zou het commentaar hier afsluiten.
  return note.replace(/-->/g, '—>').replace(/\n{3,}/g, '\n\n').trim()
}

/* Opmaak terugschrijven. Wat als gewone tekst is gelezen krijgt een schuine
   streep, zodat de volgende lezer hetzelfde ziet. Een teken dat aan het begin
   van een regel opmaak zou worden (een streepje, een hekje, een pijp) ook. */
function inline(runs: Run[], cell = false) {
  return runs
    .map((run) => {
      if (run.code) {
        const code = cell ? run.text.replaceAll('|', '\\|') : run.text
        return `\`${code.replaceAll('`', '\\`')}\``
      }
      let text = escape(run.text, cell)
      if (run.bold) text = `**${text}**`
      if (run.italic) text = `*${text}*`
      if (run.strike) text = `~~${text}~~`
      return text
    })
    .join('')
}

const specials = /[\\*_`~[\]<]/g

function escape(text: string, cell: boolean) {
  let out = text.replace(specials, '\\$&')
  if (cell) out = out.replaceAll('|', '\\|')
  return out
}

function yaml(value: string) {
  return JSON.stringify(value.replace(/\s+/g, ' ').trim())
}

/** Het begin van een regel mag geen lijst, kop of citaat worden. */
function guardLineStart(text: string) {
  if (/^([#>]|[-+*](?=\s)|\d+[.)](?=\s))/.test(text)) return `\\${text[0]}${text.slice(1)}`
  return text
}
