/* Markdown voor een presentatie: elke regel met alleen `---` begint een nieuwe
   dia. De eerste dia is het titelblad. Een dia met alleen een kop wordt een
   uitspraakblad, een dia met alleen een citaat een citatenblad; de rest is een
   gewone dia met koplet en tekst.

   De bron is ook te lezen als Marp-Markdown, met de aanvullingen die OciDeck
   gebruikt: YAML-bovenkop, `<!-- _class: ... -->`-sturing, tabellen, formules
   en sprekersnotities tussen commentaar. Wat deze app zelf niet kan tekenen,
   zoals een grafiek of een vraag, wordt zo leesbaar mogelijk neergezet. */

export type Run = {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  strike?: boolean
}

export type ListItem = {
  runs: Run[]
  level: number
  marker: string
  numbered: boolean
  number: number
}

export type TableAlign = 'left' | 'center' | 'right'

export type Block =
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'heading'; runs: Run[] }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; runs: Run[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'table'; header: Run[][]; aligns: TableAlign[]; rows: Run[][][] }
  | { kind: 'math'; lines: string[] }
  | { kind: 'image'; src: string; alt: string; width: number | null }

/** Een achtergrondvlak: `![bg](foto.png)`, `![bg right:40%](foto.png)`. */
export type SlideBackground = {
  src: string
  position: 'full' | 'left' | 'right'
  /** De breedte in procenten van het vel, als de bron die noemt. */
  size: number | null
}

export type SlideKind = 'cover' | 'statement' | 'quote' | 'content'

export type Slide = {
  kind: SlideKind
  title: Run[]
  subtitle: Run[] | null
  blocks: Block[]
  /** Een foto over het hele vel, of aan één kant. */
  background: SlideBackground | null
  /** OciDeck zet tekst en beeld naast elkaar met de klasse `split`. */
  split: boolean
  /** De breedte van het beeld in die tweedeling, in procenten. */
  imageWidth: number | null
  /** Commentaar dat geen sturing is: notities voor de spreker. */
  notes: string
  start: number
  end: number
  chars: number
}

export type Deck = {
  slides: Slide[]
  warnings: string[]
  title: string
  /** Uit de bovenkop van een Marp- of OciDeck-bestand; anders null. */
  author: string | null
  date: string | null
}

export function textOf(runs: Run[]) {
  return runs.map((run) => run.text).join('')
}

/* Alleen de opmaak die op een dia past: geen afbeeldingen. Een schuine streep
   voor een teken houdt dat teken letterlijk. */
export function parseInline(source: string): Run[] {
  return mergeRuns(scan(source, {}))
}

function scan(source: string, style: Omit<Run, 'text'>): Run[] {
  const runs: Run[] = []
  let buffer = ''
  let index = 0

  const flush = () => {
    if (buffer) runs.push({ text: buffer, ...style })
    buffer = ''
  }
  const add = (run: Run) => {
    if (run.text) runs.push(run)
  }

  while (index < source.length) {
    const rest = source.slice(index)
    const previous = index === 0 ? '' : source[index - 1]

    if (rest[0] === '\\' && rest.length > 1) {
      buffer += rest[1]
      index += 2
      continue
    }

    const image = /^!\[([^\]]*)\]\([^)]*\)/.exec(rest)
    if (image) {
      flush()
      /* `![bg](...)` is een achtergrondvlak, geen beschrijving. Die overslaan,
         anders staat er "bg 100%" op de dia. */
      const description = image[1].trim()
      if (description && !/^bg\b/i.test(description)) add({ text: description, ...style, italic: true })
      index += image[0].length
      continue
    }

    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)
    if (link) {
      flush()
      add({ text: link[1], ...style })
      index += link[0].length
      continue
    }

    const code = /^`([^`]+)`/.exec(rest)
    if (code) {
      flush()
      add({ text: code[1], ...style, code: true })
      index += code[0].length
      continue
    }

    /* Een formule blijft tekst. De dollartekens gaan weg, de inhoud niet. */
    if (rest[0] === '$' && rest[1] !== '$') {
      const end = rest.indexOf('$', 1)
      if (end > 1) {
        flush()
        add({ text: rest.slice(1, end), ...style })
        index += end + 1
        continue
      }
    }

    if (rest.startsWith('**') || rest.startsWith('__')) {
      const mark = rest.slice(0, 2)
      const end = rest.indexOf(mark, 2)
      if (end > 2) {
        flush()
        runs.push(...scan(rest.slice(2, end), { ...style, bold: true }))
        index += end + 2
        continue
      }
    }

    if (rest.startsWith('~~')) {
      const end = rest.indexOf('~~', 2)
      if (end > 2) {
        flush()
        runs.push(...scan(rest.slice(2, end), { ...style, strike: true }))
        index += end + 2
        continue
      }
    }

    if (rest[0] === '*' || rest[0] === '_') {
      const mark = rest[0]
      // Een liggend streepje binnen een woord, zoals in bestandsnamen, is geen
      // opmaak. Een sterretje midden in een woord meestal ook niet.
      const allowed = mark === '*' || previous === '' || /[\s([{“‘-]/.test(previous)
      const end = rest.indexOf(mark, 1)
      if (allowed && end > 1 && rest[end + 1] !== mark) {
        flush()
        runs.push(...scan(rest.slice(1, end), { ...style, italic: true }))
        index += end + 1
        continue
      }
    }

    buffer += rest[0]
    index += 1
  }

  flush()
  return runs
}

function mergeRuns(runs: Run[]): Run[] {
  const merged: Run[] = []
  for (const run of runs) {
    const last = merged[merged.length - 1]
    if (
      last &&
      !last.code === !run.code &&
      !last.bold === !run.bold &&
      !last.italic === !run.italic &&
      !last.strike === !run.strike
    ) {
      last.text += run.text
    } else {
      merged.push({ ...run })
    }
  }
  return merged
}

type Chunk = { text: string; start: number; end: number }

type Frontmatter = {
  values: Record<string, string>
  /** Hoeveel tekens de bovenkop inneemt, zodat de cursorpositie blijft kloppen. */
  length: number
}

/** De YAML-bovenkop van Marp en OciDeck. Zonder bovenkop blijft alles zoals het was. */
export function readFrontmatter(text: string): Frontmatter {
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text)
  if (!match) return { values: {}, length: 0 }
  const values: Record<string, string> = {}
  const lines = match[1].split('\n')
  /* Alleen een bovenkop als elke regel eruitziet als `sleutel: waarde`. Zo
     wordt een dia die toevallig met een streep begint niet als YAML gelezen. */
  for (const line of lines) {
    if (!line.trim()) continue
    const pair = /^\s*([A-Za-z0-9_-]+)\s*:\s*(.*?)\s*$/.exec(line)
    if (!pair) return { values: {}, length: 0 }
    let value = pair[2]
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[pair[1].toLowerCase()] = value
  }
  return { values, length: match[0].length }
}

export function parseDeck(source: string): Deck {
  const text = source.replace(/\r\n?/g, '\n')
  const frontmatter = readFrontmatter(text)
  const chunks = splitSlides(text.slice(frontmatter.length))
  const slides: Slide[] = []
  const warnings: string[] = []

  chunks.forEach((chunk, chunkIndex) => {
    const parsed = parseChunk(chunk.text)
    const last = chunkIndex === chunks.length - 1
    const first = chunkIndex === 0
    if (!parsed.title.length && parsed.blocks.length === 0) {
      if (!first && !last) warnings.push(`Dia ${slides.length + 1} is leeg en overgeslagen.`)
      return
    }

    const blocks = parsed.blocks
    const kind = classify(slides.length, parsed.title, blocks, parsed.classes)
    const subtitle = kind === 'cover' && blocks[0]?.kind === 'paragraph' ? blocks[0].runs : null
    const chars = countChars(parsed.title, blocks)

    slides.push({
      kind,
      title: parsed.title,
      subtitle,
      blocks: kind === 'cover' ? [] : blocks,
      background: parsed.background,
      split: parsed.split && blocks.some((block) => block.kind === 'image'),
      imageWidth: parsed.imageWidth,
      notes: parsed.notes,
      start: chunk.start + frontmatter.length,
      end: chunk.end + frontmatter.length,
      chars,
    })
  })

  slides.forEach((slide, index) => {
    if (slide.chars > 900) {
      warnings.push(`Dia ${index + 1} heeft veel tekst. Maak hem korter of splits hem in twee dia's.`)
    }
  })

  if (slides.length === 1 && countHeadings(text) > 1) {
    warnings.push('Er staat nog maar één dia. Zet een regel met --- tussen de dia’s.')
  }

  const title = frontmatter.values.title?.trim() || deckTitle(slides)
  const date = frontmatter.values.date?.trim() || null
  const author = frontmatter.values.author?.trim() || null
  return { slides, warnings, title, author, date }
}

function splitSlides(text: string): Chunk[] {
  const lines = text.split('\n')
  const chunks: Chunk[] = []
  let linesInChunk: string[] = []
  let offset = 0
  let start = 0
  let fence = false

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    if (!fence && /^\s*---+\s*$/.test(line)) {
      chunks.push({ text: linesInChunk.join('\n'), start, end: offset + line.length })
      linesInChunk = []
      start = offset + line.length + 1
    } else {
      linesInChunk.push(line)
    }
    offset += line.length + 1
  }
  chunks.push({ text: linesInChunk.join('\n'), start, end: offset })
  return chunks
}

type ParsedChunk = {
  title: Run[]
  blocks: Block[]
  notes: string
  classes: string
  background: SlideBackground | null
  split: boolean
  imageWidth: number | null
}

/* Commentaar tussen <!-- --> is óf sturing voor Marp en OciDeck, óf een
   notitie voor de spreker. Sturing verdwijnt; een notitie bewaren we, zodat
   hij bij het bewaren als Markdown terugkomt. */
function splitDirectives(chunk: string) {
  const notes: string[] = []
  let classes = ''
  let style = ''
  const body = chunk.replace(/<!--([\s\S]*?)-->/g, (_whole, inner: string) => {
    const text = inner.trim()
    if (!text) return ''
    const directive = /^([a-z0-9_-]+)\s*:\s*([\s\S]*)$/i.exec(text)
    if (!directive) {
      notes.push(text)
      return ''
    }
    const key = directive[1].toLowerCase()
    const isDirective = key.startsWith('_') || key.startsWith('ocideck_') || marpDirectives.has(key)
    if (!isDirective) {
      notes.push(text)
      return ''
    }
    if (key === '_class' || key === 'class') classes = directive[2].trim().toLowerCase()
    if (key === '_style' || key === 'style') style += ` ${directive[2]}`
    return ''
  })
  return { body, notes: notes.join('\n\n'), classes, style }
}

/* Sturing die Marp zelf kent. Die hoort niet als notitie op de dia te belanden. */
const marpDirectives = new Set([
  'theme',
  'paginate',
  'header',
  'footer',
  'class',
  'style',
  'size',
  'math',
  'color',
  'backgroundcolor',
  'backgroundimage',
  'backgroundposition',
  'backgroundsize',
  'backgroundrepeat',
  'transition',
])

/* HTML-vlakken van OciDeck (zoals <div class="split-text">) horen bij de
   opmaak, niet bij de tekst. Alleen bekende tags gaan weg; een losse < in
   gewone tekst blijft staan. */
const htmlTags =
  /<\/?(?:div|span|p|strong|em|b|i|small|center|figure|figcaption|img|hr|ul|ol|li|table|thead|tbody|tr|td|th|a|code|pre|h[1-6]|section|article|blockquote)(?:\s[^>]{0,300})?\/?>/gi

function stripHtml(line: string) {
  return line.replace(/<br\s*\/?>/gi, '\n').replace(htmlTags, '')
}

function parseChunk(chunk: string): ParsedChunk {
  const { body, notes, classes, style } = splitDirectives(chunk)
  const lines = body.split('\n')
  const blocks: Block[] = []
  let title: Run[] = []
  let paragraph: string[] = []
  let list: ListItem[] | null = null
  let quote: string[] | null = null
  let code: string[] | null = null
  let codeLang = ''
  let math: string[] | null = null
  let background: SlideBackground | null = null

  const flushParagraph = () => {
    if (paragraph.length === 0) return
    const runs = parseInline(paragraph.join(' ').trim())
    paragraph = []
    // Een regel die alleen een afbeelding of opmaak was, levert geen tekst op.
    if (textOf(runs).trim().length === 0) return
    blocks.push({ kind: 'paragraph', runs })
  }
  const flushList = () => {
    if (!list || list.length === 0) return
    blocks.push({ kind: 'list', items: list })
    list = null
  }
  const flushQuote = () => {
    if (!quote || quote.length === 0) return
    const runs = parseInline(quote.join(' ').trim())
    quote = null
    if (textOf(runs).trim().length === 0) return
    blocks.push({ kind: 'quote', runs })
  }
  const flush = () => {
    flushParagraph()
    flushList()
    flushQuote()
  }
  const closeCode = () => {
    if (!code) return
    const lines = code
    const lang = codeLang
    code = null
    codeLang = ''
    /* Wat OciDeck zelf tekent (grafiek, cockpit, vraag) heeft hier geen
       tekenaar. De leesbare kern blijft staan; de ruwe JSON niet. */
    const special = lang ? specialBlocks(lang, lines) : null
    if (special) blocks.push(...special)
    else blocks.push({ kind: 'code', lines })
  }

  let index = 0
  while (index < lines.length) {
    const raw = lines[index]
    const line = stripHtml(raw)
    index += 1

    // Een regel die alleen uit HTML bestond valt weg, zonder een lege regel achter te laten.
    if (line !== raw && !line.trim()) continue

    if (math) {
      const trimmed = line.trim()
      if (trimmed.endsWith('$$')) {
        const inside = trimmed.slice(0, -2).trim()
        if (inside) math.push(inside)
        blocks.push({ kind: 'math', lines: math })
        math = null
      } else {
        math.push(line.replace(/\s+$/, ''))
      }
      continue
    }

    if (code) {
      if (/^\s*(```|~~~)/.test(line)) closeCode()
      else code.push(line.replace(/\s+$/, ''))
      continue
    }

    const fence = /^\s*(```|~~~)\s*([^\s`]*)\s*$/.exec(line)
    if (fence) {
      flush()
      code = []
      codeLang = fence[2].toLowerCase()
      continue
    }

    if (!line.trim()) {
      flush()
      continue
    }

    /* Een regel met alleen een afbeelding hoort bij het beeld, niet bij de
       tekst. `![bg](...)` legt hem achter de hele dia. */
    const picture = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(line.trim())
    if (picture) {
      flush()
      const spec = picture[1].trim()
      const bg = /^bg\b/i.exec(spec)
      if (bg) {
        const rest = spec.slice(bg[0].length).trim()
        const side = /^(left|right)\b/i.exec(rest)?.[1].toLowerCase()
        const size = /(\d{1,3})\s*%/.exec(rest)
        background = {
          src: picture[2],
          position: side === 'left' ? 'left' : side === 'right' ? 'right' : 'full',
          size: size ? Math.min(100, Number(size[1])) : null,
        }
      } else {
        const width = /^w:(\d{1,4})$/i.exec(spec)?.[1]
        blocks.push({
          kind: 'image',
          src: picture[2],
          alt: width ? '' : spec,
          width: width ? Number(width) : null,
        })
      }
      continue
    }

    const maths = /^\s*\$\$(.*)$/.exec(line)
    if (maths) {
      flush()
      const inside = maths[1].trim()
      if (inside.endsWith('$$') && inside.length > 2) {
        blocks.push({ kind: 'math', lines: [inside.slice(0, -2).trim()] })
      } else if (inside) {
        math = [inside]
      } else {
        math = []
      }
      continue
    }

    const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      const runs = parseInline(heading[2].replace(/\s+#+\s*$/, '').trim())
      if (title.length === 0) title = runs
      else blocks.push({ kind: 'heading', runs })
      continue
    }

    if (line.trim().startsWith('|') && isDelimiterRow(lines[index] ?? '')) {
      flush()
      const header = splitRow(line)
      const aligns = splitRow(lines[index] ?? '').map(alignOf)
      index += 1
      const rows: Run[][][] = []
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        const cells = splitRow(stripHtml(lines[index]))
        index += 1
        if (cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))) continue
        rows.push(cells.map((cell) => parseInline(cell.trim())))
      }
      blocks.push({
        kind: 'table',
        header: header.map((cell) => parseInline(cell.trim())),
        aligns,
        rows,
      })
      continue
    }

    const ordered = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line)
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line)
    if (ordered || bullet) {
      flushParagraph()
      flushQuote()
      if (!list) list = []
      const text = (ordered ? ordered[3] : bullet![2]).trim()
      const indent = (ordered ? ordered[1] : bullet![1]).replace(/\t/g, '  ').length
      const level = Math.max(0, Math.min(3, Math.floor(indent / 2)))
      const number = ordered ? Number(ordered[2]) : 0
      const task = /^\[([ xX])\]\s+([\s\S]*)$/.exec(text)
      let runs = parseInline(task ? task[2].trim() : text)
      if (textOf(runs).trim().length === 0) continue
      /* OciDeck schrijft een tijdlijn als `- 09:00 :: Het plan :: De uitleg`.
         De dubbele punten worden hier een leesbare regel. */
      const moment = task ? null : /^(\S[^:]*?\d[\d:.\- ]*)\s*::\s*([\s\S]+?)\s*::\s*([\s\S]+)$/.exec(text)
      if (moment && !ordered) {
        runs = [
          { text: moment[1].trim() },
          { text: ' · ' },
          { text: moment[2].trim(), bold: true },
          { text: ' · ' },
          ...parseInline(moment[3].trim()),
        ]
      }
      list.push({
        runs,
        level,
        marker: task ? (task[1].toLowerCase() === 'x' ? '☑' : '☐') : ordered ? `${number}.` : '•',
        numbered: Boolean(ordered),
        number,
      })
      continue
    }

    const quoted = /^\s*>\s?(.*)$/.exec(line)
    if (quoted) {
      flushParagraph()
      flushList()
      if (!quote) quote = []
      quote.push(quoted[1])
      continue
    }

    flushList()
    flushQuote()
    paragraph.push(line.trim())
  }

  closeCode()
  if (math) blocks.push({ kind: 'math', lines: math })
  flush()
  /* OciDeck zet tekst en beeld naast elkaar in twee vlakken. Die structuur
     staat in HTML die we verder weglaten; de klasse verraadt hem. */
  const split = /\bsplit\b/.test(classes) || /class="[^"]*split-(?:text|image)/i.test(chunk)
  const imageWidth = /--image-width\s*:\s*(\d{1,3}(?:\.\d+)?)%/.exec(style)?.[1]
  return {
    title,
    blocks,
    notes,
    classes,
    background,
    split,
    imageWidth: imageWidth ? Number(imageWidth) : null,
  }
}

function isDelimiterRow(line: string) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return false
  const cells = splitRow(trimmed)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

function splitRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
}

function alignOf(cell: string): TableAlign {
  const trimmed = cell.trim()
  if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center'
  if (trimmed.endsWith(':')) return 'right'
  return 'left'
}

/* De blokken die OciDeck zelf tekent, hier als leesbare tekst. Lukt het lezen
   niet, dan blijft het blok gewone code in plaats van te verdwijnen. */
function specialBlocks(lang: string, lines: string[]): Block[] | null {
  if (lang !== 'chart' && lang !== 'cockpit' && lang !== 'question') return null
  let data: unknown
  try {
    data = JSON.parse(lines.join('\n'))
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

  if (lang === 'chart') {
    const title = text(record.title)
    return title ? [{ kind: 'paragraph', runs: [{ text: title, italic: true }] }] : null
  }

  if (lang === 'cockpit') {
    const meters = Array.isArray(record.meters) ? record.meters : []
    const items = meters.flatMap<ListItem>((meter) => {
      if (!meter || typeof meter !== 'object') return []
      const entry = meter as Record<string, unknown>
      const label = text(entry.label)
      if (!label) return []
      const unit = text(entry.unit)
      const value =
        typeof entry.value === 'number'
          ? `${entry.value}`
          : typeof entry.pitch === 'number' && typeof entry.bank === 'number'
            ? `${entry.pitch}° / ${entry.bank}°`
            : ''
      return [
        {
          runs: [{ text: value ? `${label}: ${value}${unit}` : label }],
          level: 0,
          marker: '•',
          numbered: false,
          number: 0,
        },
      ]
    })
    return items.length > 0 ? [{ kind: 'list', items }] : null
  }

  const prompt = text(record.prompt)
  const answers = Array.isArray(record.answers) ? record.answers : []
  const blocks: Block[] = []
  if (prompt) blocks.push({ kind: 'paragraph', runs: [{ text: prompt }] })
  const items = answers.flatMap<ListItem>((answer, position) => {
    if (!answer || typeof answer !== 'object') return []
    const label = text((answer as Record<string, unknown>).text)
    if (!label) return []
    return [{ runs: [{ text: label }], level: 0, marker: `${position + 1}.`, numbered: true, number: position + 1 }]
  })
  if (items.length > 0) blocks.push({ kind: 'list', items })
  return blocks.length > 0 ? blocks : null
}

function classify(index: number, title: Run[], blocks: Block[], classes: string): SlideKind {
  /* Een titelblad is een kop met hooguit een ondertitel. Een beeld op de
     eerste dia (naast de achtergrond) maakt er een gewone dia van, zodat het
     beeld te zien is. */
  const onlyParagraph = blocks.length === 0 || (blocks.length === 1 && blocks[0].kind === 'paragraph')
  if (index === 0 && onlyParagraph) return 'cover'
  // Een OciDeck-titelblad zegt het zelf met `_class: title`.
  if (index === 0 && /\btitle\b/.test(classes) && onlyParagraph) return 'cover'
  if (title.length > 0 && blocks.length === 0) return 'statement'
  if (title.length === 0 && blocks.length === 1 && blocks[0].kind === 'quote') return 'quote'
  if (
    title.length === 0 &&
    blocks.length === 2 &&
    blocks[0].kind === 'quote' &&
    blocks[1].kind === 'paragraph'
  ) {
    return 'quote'
  }
  return 'content'
}

function countChars(title: Run[], blocks: Block[]) {
  let total = textOf(title).length
  for (const block of blocks) {
    if (block.kind === 'list') {
      for (const item of block.items) total += textOf(item.runs).length
    } else if (block.kind === 'code') {
      for (const line of block.lines) total += line.length
    } else if (block.kind === 'table') {
      for (const cell of block.header) total += textOf(cell).length
      for (const row of block.rows) {
        for (const cell of row) total += textOf(cell).length
      }
    } else if (block.kind === 'math') {
      for (const line of block.lines) total += line.length
    } else if (block.kind === 'image') {
      total += block.alt.length
    } else {
      total += textOf(block.runs).length
    }
  }
  return total
}

function countHeadings(text: string) {
  return text.split('\n').filter((line) => /^\s{0,3}#{1,6}\s+/.test(line)).length
}

function deckTitle(slides: Slide[]): string {
  for (const slide of slides) {
    if (slide.title.length > 0) return textOf(slide.title)
    const first = slide.blocks[0]
    if (first && 'runs' in first) return textOf(first.runs)
  }
  return 'Presentatie'
}
