export type Table = {
  delimiter: Delimiter
  header: string[]
  rows: string[][]
}

export type Delimiter = ',' | ';' | '\t'

const labels: Record<Delimiter, string> = {
  ',': 'Komma',
  ';': 'Puntkomma',
  '\t': 'Tab',
}

export function delimiterLabel(delimiter: Delimiter) {
  return labels[delimiter]
}

export function parseTable(text: string, header: boolean, delimiter = detectDelimiter(text)): Table {
  const grid = parseCsv(stripSepLine(text).replace(/^\uFEFF/, ''), delimiter)
  if (grid.length === 0) return { delimiter, header: [], rows: [] }
  const width = Math.max(...grid.map((row) => row.length))
  const padded = grid.map((row) => {
    const next = row.slice()
    while (next.length < width) next.push('')
    return next
  })
  if (!header) {
    return {
      delimiter,
      header: padded[0].map((_, index) => `Kolom ${index + 1}`),
      rows: padded,
    }
  }
  return { delimiter, header: padded[0], rows: padded.slice(1) }
}

export function detectDelimiter(text: string): Delimiter {
  const sample = stripSepLine(text).replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  const counts: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  for (let index = 0; index < sample.length; index += 1) {
    const char = sample[index]
    if (char === '"') {
      if (quoted && sample[index + 1] === '"') index += 1
      else quoted = !quoted
      continue
    }
    if (!quoted && (char === ',' || char === ';' || char === '\t')) counts[char] += 1
  }
  const order: Delimiter[] = [';', '\t', ',']
  return order.sort((left, right) => counts[right] - counts[left])[0]
}

/* Excel schrijft bij een Nederlandse export soms `sep=;` als eerste regel. Die
   regel is een aanwijzing voor de lezer, geen rij met gegevens, en hoort dus
   niet in de tabel te belanden. */
export function stripSepLine(text: string): string {
  return text.replace(/^\uFEFF?sep=[,;\t]\r?\n/i, '')
}

/** De scheiding die het bestand zelf noemt in een `sep=`-regel, als die er is. */
export function declaredDelimiter(text: string): Delimiter | null {
  const match = /^\uFEFF?sep=([,;\t])\r?\n/i.exec(text)
  return match ? (match[1] as Delimiter) : null
}

export function normalizeForSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/* De zoekopdracht per kolom is een stuk tekst dat in de cel moet staan. Leeg
   laat de kolom meetellen. Zonder accenten en hoofdletters zoekt het makkelijker.
   Daarnaast kan per kolom één waarde gekozen zijn uit de lijst met waarden die
   in het bestand voorkomen; die moet dan precies gelijk zijn. */
export function matchingRows(table: Table, filters: string[], values: string[] = []): number[] {
  const needles = filters.map((filter) => normalizeForSearch(filter.trim()))
  const allEmpty = needles.every((needle) => needle === '') && values.every((value) => !value)
  if (allEmpty) return table.rows.map((_, index) => index)
  const found: number[] = []
  table.rows.forEach((row, index) => {
    const ok = needles.every(
      (needle, column) =>
        (needle === '' || normalizeForSearch(row[column] ?? '').includes(needle)) &&
        (!values[column] || (row[column] ?? '') === values[column]),
    )
    if (ok) found.push(index)
  })
  return found
}

/* De waarden die in een kolom voorkomen, voor de keuzelijst. Een kolom met
   honderden verschillende waarden krijgt er geen: dan is typen sneller. */
export function columnValues(table: Table, column: number, cap = 40) {
  const seen = new Set<string>()
  for (const row of table.rows) {
    const value = row[column] ?? ''
    if (value === '') continue
    seen.add(value)
    if (seen.size > cap) return null
  }
  if (seen.size < 2) return null
  const collator = new Intl.Collator('nl', { numeric: true, sensitivity: 'base' })
  return [...seen].sort((left, right) => collator.compare(left, right))
}

/* Een kolom telt als getal als elke niet-lege cel een getal is. Dan pas krijgt
   hij een totaal; een kolom met namen en één getal hoort er geen te hebben. */
export function columnTotal(table: Table, column: number, rows: number[]) {
  let total = 0
  let count = 0
  for (const index of rows) {
    const value = numberOf(table.rows[index]?.[column] ?? '')
    if (value === null) {
      if ((table.rows[index]?.[column] ?? '').trim() !== '') return null
      continue
    }
    total += value
    count += 1
  }
  return count > 0 ? total : null
}

/* Getallen uit een spreadsheet, met punt of komma als decimaalteken en met
   duizendtallen erin. Bij twijfel liever geen getal: een verkeerd totaal is
   erger dan geen totaal. */
export function numberOf(cell: string) {
  const text = cell.trim().replace(/[€\s]/g, '')
  if (!/^[-+]?\d[\d.,]*$/.test(text)) return null
  const negative = text.startsWith('-')
  const plain = text.replace(/^[-+]/, '')
  const commas = (plain.match(/,/g) ?? []).length
  const dots = (plain.match(/\./g) ?? []).length
  let normalized: string
  if (commas > 0 && dots > 0) {
    normalized =
      plain.lastIndexOf(',') > plain.lastIndexOf('.')
        ? plain.replace(/\./g, '').replace(',', '.')
        : plain.replace(/,/g, '')
  } else if (commas > 1) {
    normalized = plain.replace(/,/g, '')
  } else if (dots > 1) {
    normalized = plain.replace(/\./g, '')
  } else if (commas === 1) {
    normalized = plain.replace(',', '.')
  } else if (dots === 1) {
    // 1.234 is in Nederlandse stukken duizendtallen; 1.5 is een half.
    normalized = /^\d{1,3}\.\d{3}$/.test(plain) ? plain.replace('.', '') : plain
  } else {
    normalized = plain
  }
  const value = Number(normalized)
  if (!Number.isFinite(value)) return null
  return negative ? -value : value
}


/* Voeg bestanden met dezelfde kolommen samen. De kop van het eerste bestand
   bepaalt de volgorde: staat een kolom in een ander bestand ergens anders, dan
   schuift die mee. Bestanden met andere kolommen gaan niet mee, want die rijen
   zouden onder de verkeerde kop belanden. */
export function mergeTables(files: { name: string; table: Table }[]) {
  if (files.length === 0) return null
  const base = files[0].table
  const baseKeys = keysOf(base.header)
  const baseUnique = uniqueKeys(baseKeys)
  const skipped: string[] = []
  const rows: string[][] = []
  for (const file of files) {
    const fileKeys = keysOf(file.table.header)
    const positional = fileKeys.length === baseKeys.length && fileKeys.every((key, index) => key === baseKeys[index])
    const sameColumns =
      baseUnique &&
      uniqueKeys(fileKeys) &&
      fileKeys.length === baseKeys.length &&
      fileKeys.every((key) => baseKeys.includes(key))
    if (!positional && !sameColumns) {
      skipped.push(file.name)
      continue
    }
    if (positional) {
      for (const row of file.table.rows) rows.push(row)
      continue
    }
    /* Zelfde kolommen, andere volgorde: haal elke cel op bij de kolomnaam. */
    const lookup = new Map(fileKeys.map((key, index) => [key, index]))
    for (const row of file.table.rows) {
      rows.push(baseKeys.map((key) => row[lookup.get(key) ?? 0] ?? ''))
    }
  }
  return { table: { delimiter: base.delimiter, header: base.header, rows }, skipped }
}

function keysOf(header: string[]) {
  return header.map((cell) => cell.trim().toLowerCase())
}

function uniqueKeys(keys: string[]) {
  return new Set(keys).size === keys.length
}

/* Sorteren op kolom, met getallen in hun natuurlijke orde: 2 komt voor 10.
   Bij gelijke cellen blijft de volgorde van het bestand staan. */
export function sortRows(table: Table, rows: number[], column: number, direction: 1 | -1) {
  const collator = new Intl.Collator('nl', { numeric: true, sensitivity: 'base' })
  return [...rows].sort((left, right) => {
    const order = collator.compare(table.rows[left][column] ?? '', table.rows[right][column] ?? '')
    if (order === 0) return left - right
    return order * direction
  })
}

export function selectionTable(table: Table, rowIndexes: number[], columns: boolean[]) {
  const header = table.header.filter((_, index) => columns[index])
  const rows = rowIndexes.map((index) => table.rows[index].filter((_, column) => columns[column]))
  return [header, ...rows]
}

export function toDelimited(rows: string[][], delimiter: string) {
  return rows.map((row) => row.map((cell) => escapeCell(cell, delimiter)).join(delimiter)).join('\n')
}

/* De selectie als platte tekst: elke rij op één regel, de kolommen onder
   elkaar uitgelijnd met twee spaties ertussen. Zo blijft de tabel leesbaar in
   een mail of een tekstvak, en telt hij in een andere app gewoon als tekst. */
export function toTextTable(rows: string[][]) {
  if (rows.length === 0) return ''
  const cells = rows.map((row) => row.map(plainCell))
  const widths: number[] = []
  for (const row of cells) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length)
    })
  }
  return cells
    .map((row) => row.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd())
    .join('\n')
}

/* Een cel op één regel: een regeleinde of een tab uit een gequote CSV zou de
   uitlijning breken. */
function plainCell(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function escapeCell(value: string, delimiter: string) {
  if (value.includes('"') || value.includes('\n') || value.includes('\r') || value.includes(delimiter)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

function parseCsv(text: string, delimiter: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else quoted = false
      } else cell += char
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === delimiter) {
      row.push(cell)
      cell = ''
      continue
    }
    if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      continue
    }
    if (char !== '\r') cell += char
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  if (rows.length > 0 && rows[rows.length - 1].every((value) => value === '')) rows.pop()
  return rows
}
