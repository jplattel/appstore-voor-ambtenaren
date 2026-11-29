import { decodeText, downloadBlob, DropZone, Status, textEncodings, type Notice, type TextEncoding } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './csv.css'
import {
  columnTotal,
  columnValues,
  delimiterLabel,
  detectDelimiter,
  declaredDelimiter,
  matchingRows,
  mergeTables,
  parseTable,
  selectionTable,
  sortRows,
  toDelimited,
  toTextTable,
  type Delimiter,
  type Table,
} from './parse'
import { tablePdf } from './tablePdf'
import { rowsToXlsx } from './xlsx'

const visibleCap = 200
const totalFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 })
const countFormat = new Intl.NumberFormat('nl-NL')
const example = `naam;straat;plaats;telefoon
Jan de Vries;Kerkstraat 12;Utrecht;06-12345678
Marie Bakker;Dam 1;Amsterdam;020-1234567`

type Loaded = { name: string; bytes: Uint8Array }
type Sort = { column: number; direction: 1 | -1 }
type CsvDelimiter = ';' | ',' | '\t'

const csvDelimiters: { value: CsvDelimiter; label: string }[] = [
  { value: ';', label: 'Puntkomma' },
  { value: ',', label: 'Komma' },
  { value: '\t', label: 'Tab' },
]

export function App() {
  const [fileName, setFileName] = useState<string | null>(null)
  const [files, setFiles] = useState<Loaded[]>([])
  const [delimiter, setDelimiter] = useState<Delimiter>(';')
  const [header, setHeader] = useState(true)
  const [sort, setSort] = useState<Sort | null>(null)
  const [included, setIncluded] = useState<boolean[]>([])
  const [filters, setFilters] = useState<string[]>([])
  const [valueFilters, setValueFilters] = useState<string[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [copyText, setCopyText] = useState<string | null>(null)
  const [csvDelimiter, setCsvDelimiter] = useState<CsvDelimiter>(';')
  const [encoding, setEncoding] = useState<TextEncoding>('auto')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        const next = parseTable(example, true, ';')
        const phone = next.header.findIndex((name) => name.toLowerCase() === 'telefoon')
        setFileName('adressen.csv')
        setFiles([{ name: 'adressen.csv', bytes: new TextEncoder().encode(example) }])
        setEncoding('auto')
        setDelimiter(';')
        setHeader(true)
        setIncluded(next.header.map((_, index) => index !== phone))
        setFilters(next.header.map(() => ''))
        setValueFilters(next.header.map(() => ''))
        setSort(null)
        setPicked(next.rows.map((_, index) => index))
        setCopyText(null)
        setNotice({ kind: 'info', text: 'adressen.csv staat klaar. De kolom telefoon staat uit.' })
        return true
      }),
    [],
  )

  /* Een andere app kan deze openen en een of meer CSV-bestanden meegeven,
     bijvoorbeeld de lijst uit Bestanden zoeken of de groepen uit Dubbele
     bestanden. Die komen binnen als bij Kies bestanden. */
  useEffect(
    () =>
      acceptHandoff((files) => {
        if (files.length > 0) void openFiles(asFileList(...files))
      }),
    [],
  )

  /* Elk bestand houdt zijn eigen bytes. De tabel ontstaat pas bij het tekenen,
     zodat een andere scheiding, kop of tekenset meteen alle bestanden opnieuw
     leest. De bytes blijven bewaard zodat een verkeerd geraden tekenset met één
     keuze te herstellen is, zonder het bestand opnieuw te kiezen. */
  const merged = useMemo(() => {
    if (files.length === 0) return null
    return mergeTables(
      files.map((file) => ({
        name: file.name,
        table: parseTable(decodeText(file.bytes, encoding), header, delimiter),
      })),
    )
  }, [files, header, delimiter, encoding])
  const table = merged?.table ?? null
  const pickedSet = useMemo(() => new Set(picked), [picked])

  async function openFiles(list: FileList | null) {
    const incoming = Array.from(list ?? [])
    if (incoming.length === 0) return
    const accepted: Loaded[] = []
    const rejected: string[] = []
    for (const file of incoming) {
      if (!isCsv(file)) {
        rejected.push(file.name)
        continue
      }
      accepted.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
    }
    if (accepted.length === 0) {
      setNotice({ kind: 'error', text: `${incoming[0].name} is geen CSV.` })
      return
    }
    const firstText = decodeText(accepted[0].bytes, encoding)
    const nextDelimiter = declaredDelimiter(firstText) ?? detectDelimiter(firstText)
    const next = mergeTables(
      accepted.map((file) => ({
        name: file.name,
        table: parseTable(decodeText(file.bytes, encoding), true, nextDelimiter),
      })),
    )
    if (!next || next.table.rows.length === 0) {
      setNotice({ kind: 'error', text: `${accepted[0].name} heeft geen rijen.` })
      return
    }
    setFileName(accepted[0].name)
    setFiles(accepted)
    setEncoding('auto')
    setDelimiter(nextDelimiter)
    setHeader(true)
    setSort(null)
    setIncluded(next.table.header.map(() => true))
    setFilters(next.table.header.map(() => ''))
    setValueFilters(next.table.header.map(() => ''))
    setPicked(next.table.rows.map((_, index) => index))
    setCopyText(null)
    const parts = [`${accepted[0].name} gebruikt ${delimiterLabel(nextDelimiter).toLowerCase()} als scheiding.`]
    if (accepted.length > 1) {
      parts.push(`${accepted.length} bestanden samengevoegd tot ${next.table.rows.length} rijen.`)
    }
    if (next.skipped.length > 0) {
      parts.push(`Overgeslagen: ${next.skipped.join(', ')} (andere kolommen).`)
    }
    if (rejected.length > 0) parts.push(`Geen CSV: ${rejected.join(', ')}.`)
    if (next.table.rows.length > visibleCap) parts.push(`De eerste ${visibleCap} rijen staan in beeld.`)
    setNotice({ kind: 'info', text: parts.join(' ') })
  }

  function resetSelection(next: Table) {
    setSort(null)
    setIncluded(next.header.map(() => true))
    setFilters(next.header.map(() => ''))
    setValueFilters(next.header.map(() => ''))
    setPicked(next.rows.map((_, index) => index))
    setCopyText(null)
  }

  function changeDelimiter(value: Delimiter) {
    if (files.length === 0) return
    const next = mergeTables(
      files.map((file) => ({
        name: file.name,
        table: parseTable(decodeText(file.bytes, encoding), header, value),
      })),
    )
    if (!next) return
    setDelimiter(value)
    resetSelection(next.table)
  }

  function changeEncoding(value: TextEncoding) {
    if (files.length === 0) {
      setEncoding(value)
      return
    }
    const next = mergeTables(
      files.map((file) => ({
        name: file.name,
        table: parseTable(decodeText(file.bytes, value), header, delimiter),
      })),
    )
    setEncoding(value)
    if (!next) return
    resetSelection(next.table)
    setNotice({
      kind: 'info',
      text:
        value === 'auto'
          ? 'Elk bestand is opnieuw gelezen: UTF-8 als dat lukt, anders Windows-1252.'
          : `Elk bestand is opnieuw gelezen als ${textEncodings.find((item) => item.value === value)?.label ?? value}.`,
    })
  }

  function changeHeader(value: boolean) {
    if (files.length === 0) return
    const next = mergeTables(
      files.map((file) => ({
        name: file.name,
        table: parseTable(decodeText(file.bytes, encoding), value, delimiter),
      })),
    )
    if (!next) return
    setHeader(value)
    resetSelection(next.table)
  }

  function toggleSort(column: number) {
    setSort((current) => {
      if (!current || current.column !== column) return { column, direction: 1 }
      if (current.direction === 1) return { column, direction: -1 }
      return null
    })
  }

  function toggleColumn(index: number) {
    if (included[index]) {
      setFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? '' : item)))
      setValueFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? '' : item)))
    }
    setIncluded((current) => current.map((item, itemIndex) => (itemIndex === index ? !item : item)))
  }

  function setFilter(index: number, value: string) {
    setFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
  }

  function setValueFilter(index: number, value: string) {
    setValueFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
  }

  function clearFilters() {
    setFilters(table ? table.header.map(() => '') : [])
    setValueFilters(table ? table.header.map(() => '') : [])
  }

  function toggleRow(index: number) {
    setPicked((current) =>
      current.includes(index)
        ? current.filter((item) => item !== index)
        : [...current, index].sort((left, right) => left - right),
    )
  }

  function pickFound(checked: boolean) {
    const foundSet = new Set(found)
    setPicked((current) =>
      checked
        ? [...new Set([...current, ...found])].sort((left, right) => left - right)
        : current.filter((index) => !foundSet.has(index)),
    )
  }

  function chosenRows() {
    if (!table) return null
    if (picked.length === 0 || included.every((item) => !item)) {
      setNotice({ kind: 'error', text: 'Kies minstens één rij en één kolom.' })
      return null
    }
    /* De volgorde op het scherm telt: wie op een kolom sorteert, krijgt die
       volgorde ook in het klembord en in het xlsx-bestand. */
    return selectionTable(table, pickedOrdered, included)
  }

  async function copySelection() {
    const rows = chosenRows()
    if (!rows) return
    const text = toDelimited(rows, '\t')
    try {
      await navigator.clipboard.writeText(text)
      setCopyText(null)
      setNotice({ kind: 'success', text: 'De selectie staat op het klembord. Plakken in een spreadsheet zet elke kolom apart.' })
    } catch {
      setCopyText(text)
      setNotice({ kind: 'warning', text: 'Kopieer de tekst hieronder. Een tab scheidt de kolommen.' })
    }
  }

  async function saveXlsx() {
    const rows = chosenRows()
    if (!rows || !fileName) return
    setBusy(true)
    try {
      const blob = await rowsToXlsx(rows)
      const name = `${fileStem(fileName)}.xlsx`
      downloadBlob(blob, name)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de xlsx niet maken.',
      })
    } finally {
      setBusy(false)
    }
  }

  /* Alleen de gekozen rijen en kolommen, in de volgorde van het scherm. De
     kop mee, net als bij het xlsx-bestand: dan is het bestand meteen weer te
     openen als tabel. De BOM laat Excel de é en de ë goed lezen. */
  function saveCsv() {
    const rows = chosenRows()
    if (!rows || !fileName) return
    const text = toDelimited(rows, csvDelimiter)
    const name = `${fileStem(fileName)}-selectie.csv`
    downloadBlob(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }), name)
    setNotice({
      kind: 'success',
      text: `${name} opgeslagen, met ${csvDelimiters.find((item) => item.value === csvDelimiter)?.label.toLowerCase()} als scheiding.`,
    })
  }

  /* De gekozen rijen en kolommen als A4-tabel. Eerst maken, dan kiezen wat
     ermee gebeurt: bewaren of meteen doorgeven. */
  async function buildPdf() {
    const rows = chosenRows()
    if (!rows || !fileName || !table) return null
    setPdfBusy(true)
    setNotice(null)
    try {
      const columns = rows[0]?.length ?? 0
      return await tablePdf({
        title: fileName,
        note: `${countFormat.format(picked.length)} van ${countFormat.format(table.rows.length)} rijen · ${countFormat.format(columns)} ${columns === 1 ? 'kolom' : 'kolommen'}`,
        rows,
      })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet maken.' })
      return null
    } finally {
      setPdfBusy(false)
    }
  }

  async function savePdf() {
    const report = await buildPdf()
    if (!report) return
    const name = `${fileStem(fileName ?? '')}-selectie.pdf`
    downloadBlob(report.blob, name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.${report.note ? ` ${report.note}` : ''}` })
  }

  /* De PDF als pagina in PDF bewerken, om hem bij een brief te leggen of te
     splitsen. Eerst bewaren hoeft niet. */
  async function handOffPdf() {
    const report = await buildPdf()
    if (!report) return
    const name = `${fileStem(fileName ?? '')}-selectie.pdf`
    const outcome = await openInApp('edit-pdf', [new File([report.blob], name, { type: 'application/pdf' })])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `De selectie is naar PDF bewerken gestuurd als ${name}.` })
    } else if (outcome === 'same-tab') {
      // De andere app staat nu in deze tab; een melding is niet meer te zien.
      return
    } else {
      setNotice({
        kind: 'warning',
        text: 'Kon de selectie niet doorgeven. Kies Opslaan als PDF en open het bestand daar.',
      })
    }
  }

  /* De naam van het tekstbestand met de selectie. Zonder bruikbare naam uit
     het CSV-bestand heet het simpelweg selectie.txt. */
  function selectionName() {
    const stem = (fileName ?? '').replace(/\.[^.]+$/, '').trim()
    return stem ? `${stem}-selectie.txt` : 'selectie.txt'
  }

  /* De selectie als platte tekst, met bovenaan de bron en hoeveel rijen en
     kolommen erin staan. Dezelfde tekst gaat naar het tekstbestand en naar een
     andere app, zodat daar te zien is waar hij vandaan komt. */
  function selectionText(rows: string[][]) {
    const columns = rows[0]?.length ?? 0
    const counts = `${countFormat.format(picked.length)} van ${countFormat.format(table?.rows.length ?? 0)} rijen · ${countFormat.format(columns)} ${columns === 1 ? 'kolom' : 'kolommen'}`
    return `${fileName ?? 'selectie'}\n${counts}\n${toTextTable(rows)}\n`
  }

  /* De selectie als platte tekst: één regel per rij, de kolommen uitgelijnd.
     Zo gaat dezelfde inhoud mee naar een tekstvak, een mail of een andere app. */
  function saveText() {
    const rows = chosenRows()
    if (!rows || !fileName) return
    const name = selectionName()
    downloadBlob(new Blob([selectionText(rows)], { type: 'text/plain;charset=utf-8' }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen, één regel per rij.` })
  }

  async function handOffText() {
    const rows = chosenRows()
    if (!rows || !fileName) return
    const name = selectionName()
    const outcome = await openInApp('tekst-niveau-checken', [
      new File([selectionText(rows)], name, { type: 'text/plain;charset=utf-8' }),
    ])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `De selectie is naar Tekstniveau checken gestuurd als ${name}.` })
    } else if (outcome === 'same-tab') {
      return
    } else {
      setNotice({
        kind: 'warning',
        text: 'Kon de selectie niet doorgeven. Kies Opslaan als tekst en open het bestand daar.',
      })
    }
  }

  /* Dezelfde tekst naar Zwart lakken, om telefoonnummers, namen of andere
     persoonsgegevens uit de selectie te halen voordat je hem deelt. */
  async function handOffRedact() {
    const rows = chosenRows()
    if (!rows || !fileName) return
    const name = selectionName()
    const outcome = await openInApp('zwart-lakken', [
      new File([selectionText(rows)], name, { type: 'text/plain;charset=utf-8' }),
    ])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `De selectie is naar Zwart lakken gestuurd als ${name}.` })
    } else if (outcome === 'same-tab') {
      return
    } else {
      setNotice({
        kind: 'warning',
        text: 'Kon de selectie niet doorgeven. Kies Opslaan als tekst en open het bestand daar.',
      })
    }
  }

  const indexes = useMemo(() => (table ? table.rows.map((_, index) => index) : []), [table])
  const ordered = useMemo(
    () => (table && sort ? sortRows(table, indexes, sort.column, sort.direction) : indexes),
    [table, indexes, sort],
  )
  const foundSet = useMemo(
    () => new Set(table ? matchingRows(table, filters, valueFilters) : []),
    [table, filters, valueFilters],
  )
  const found = useMemo(() => ordered.filter((index) => foundSet.has(index)), [ordered, foundSet])
  const pickedOrdered = useMemo(() => ordered.filter((index) => pickedSet.has(index)), [ordered, pickedSet])
  /* Per kolom de keuzelijst met waarden, en het totaal van de rijen die nu
     gevonden zijn. Een kolom zonder getallen krijgt geen totaal. */
  const valueOptions = useMemo(
    () => (table ? table.header.map((_, index) => columnValues(table, index)) : []),
    [table],
  )
  const totals = useMemo(
    () => (table ? table.header.map((_, index) => columnTotal(table, index, found)) : []),
    [table, found],
  )
  const hasTotals = totals.some((total) => total !== null)
  const filtering = filters.some((value) => value.trim() !== '') || valueFilters.some((value) => value !== '')
  const visible = found.slice(0, visibleCap)
  const foundAllPicked = found.length > 0 && found.every((index) => pickedSet.has(index))
  const foundSomePicked = found.some((index) => pickedSet.has(index))
  const columnCount = included.filter(Boolean).length
  const canExport = table !== null && picked.length > 0 && columnCount > 0
  const saving = busy || pdfBusy

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een of meer CSV's neer, of kies bestanden."
        label="Kies een of meer CSV's"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        multiple
        onFiles={(list) => void openFiles(list)}
      />
      {table ? (
        <section class="panel">
          <div class="choices">
            <label class="choice">
              Scheiding
              <select value={delimiter} onChange={(event) => changeDelimiter(event.currentTarget.value as Delimiter)}>
                <option value=";">{delimiterLabel(';')}</option>
                <option value=",">{delimiterLabel(',')}</option>
                <option value="\t">{delimiterLabel('\t')}</option>
              </select>
            </label>
            <label class="choice">
              <input type="checkbox" checked={header} onChange={(event) => changeHeader(event.currentTarget.checked)} />
              Eerste rij is de kop
            </label>
            <label class="choice">
              Tekenset
              <select
                value={encoding}
                onChange={(event) => changeEncoding(event.currentTarget.value as TextEncoding)}
              >
                {textEncodings.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div class="columns">
            {table.header.map((name, index) => (
              <label key={index}>
                <input type="checkbox" checked={included[index] ?? false} onChange={() => toggleColumn(index)} />
                {name || `Kolom ${index + 1}`}
              </label>
            ))}
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={foundAllPicked}
                      ref={(element) => {
                        if (element) element.indeterminate = foundSomePicked && !foundAllPicked
                      }}
                      onChange={(event) => pickFound(event.currentTarget.checked)}
                      aria-label="Alle rijen in beeld"
                    />
                  </th>
                  {table.header.map((name, index) =>
                    included[index] ? (
                      <th
                        key={index}
                        aria-sort={
                          sort && sort.column === index ? (sort.direction === 1 ? 'ascending' : 'descending') : 'none'
                        }
                      >
                        <button
                          type="button"
                          class="sort-button"
                          title="Sorteer op deze kolom"
                          onClick={() => toggleSort(index)}
                        >
                          <span>{name || `Kolom ${index + 1}`}</span>
                          <span class="sort-mark" aria-hidden="true">
                            {sort && sort.column === index ? (sort.direction === 1 ? '↑' : '↓') : ''}
                          </span>
                        </button>
                        <input
                          class="column-search"
                          type="search"
                          value={filters[index] ?? ''}
                          placeholder="Zoek…"
                          spellcheck={false}
                          aria-label={`Zoek in ${name || `kolom ${index + 1}`}`}
                          onInput={(event) => setFilter(index, event.currentTarget.value)}
                        />
                        {valueOptions[index] ? (
                          <select
                            class="column-value"
                            value={valueFilters[index] ?? ''}
                            aria-label={`Kies een waarde in ${name || `kolom ${index + 1}`}`}
                            onChange={(event) => setValueFilter(index, event.currentTarget.value)}
                          >
                            <option value="">Alle waarden</option>
                            {valueOptions[index]?.map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </th>
                    ) : null,
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.map((rowIndex, position) => (
                  <tr key={rowIndex}>
                    <td>
                      <input
                        type="checkbox"
                        checked={pickedSet.has(rowIndex)}
                        onChange={() => toggleRow(rowIndex)}
                        aria-label={`Rij ${position + 1}`}
                      />
                    </td>
                    {table.rows[rowIndex].map((cell, column) => (included[column] ? <td key={column}>{cell}</td> : null))}
                  </tr>
                ))}
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={columnCount + 1} class="meta">
                      Geen rij voldoet aan de zoekopdracht.
                    </td>
                  </tr>
                ) : null}
              </tbody>
              {hasTotals ? (
                <tfoot>
                  <tr class="totals">
                    <td />
                    {table.header.map((name, index) => {
                      if (!included[index]) return null
                      const total = totals[index]
                      return (
                        <td key={index} title={name ? `Totaal van ${name}` : undefined}>
                          {total === null ? '' : totalFormat.format(total)}
                        </td>
                      )
                    })}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          {hasTotals ? (
            <p class="meta">
              Onder de tabel staat het totaal per getalkolom, over {filtering ? 'de gevonden' : 'alle'} rijen.
            </p>
          ) : null}
          {filtering ? (
            <p class="meta" aria-live="polite">
              {found.length === 0
                ? 'Geen rij voldoet aan de zoekopdracht.'
                : `${found.length} van ${table.rows.length} rijen gevonden.`}
              {found.length > visibleCap ? ` De eerste ${visibleCap} staan in beeld.` : ''}
            </p>
          ) : found.length > visibleCap ? (
            <p class="meta">
              {found.length} rijen in totaal. Kopiëren en opslaan gebruiken alle aangevinkte rijen, ook de rijen buiten
              beeld.
            </p>
          ) : null}
          {filtering ? (
            <p class="actions">
              <button type="button" class="secondary" disabled={found.length === 0} onClick={() => pickFound(true)}>
                Voeg gevonden rijen toe
              </button>
              <button type="button" class="secondary" disabled={found.length === 0} onClick={() => pickFound(false)}>
                Laat gevonden rijen los
              </button>
              <button type="button" class="secondary" onClick={clearFilters}>
                Wis de zoekopdracht
              </button>
            </p>
          ) : null}
          <p class="selection-tally" aria-live="polite">
            <strong>
              {picked.length} van {table.rows.length} rijen
            </strong>{' '}
            en{' '}
            <strong>
              {columnCount} van {table.header.length} kolommen
            </strong>{' '}
            gekozen.
          </p>
          {canExport ? null : (
            <p class="meta">Kies minstens één rij en één kolom. Tot die tijd staan kopiëren en opslaan uit.</p>
          )}
          <p class="actions">
            <button type="button" disabled={!canExport} onClick={() => void copySelection()}>
              Kopieer selectie
            </button>
            <button type="button" class="secondary" disabled={!canExport || busy} onClick={() => void saveXlsx()}>
              {busy ? 'Bezig…' : 'Opslaan als xlsx'}
            </button>
            <button type="button" class="secondary" disabled={!canExport} onClick={saveCsv}>
              Opslaan als CSV
            </button>
            <label class="choice">
              Scheiding in CSV
              <select
                value={csvDelimiter}
                onChange={(event) => setCsvDelimiter(event.currentTarget.value as CsvDelimiter)}
              >
                {csvDelimiters.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" class="secondary" disabled={!canExport || saving} onClick={() => void savePdf()}>
              {pdfBusy ? 'Bezig…' : 'Opslaan als PDF'}
            </button>
            <button type="button" class="secondary" disabled={!canExport || saving} onClick={saveText}>
              Opslaan als tekst
            </button>
          </p>
          {/* De PDF en de tekst gaan ook rechtstreeks naar een app die ermee
              verder werkt, zonder eerst op te slaan. */}
          <p class="actions handoff">
            <span class="handoff-label">Doorgeven</span>
            <button
              type="button"
              class="secondary"
              disabled={!canExport || saving}
              onClick={() => void handOffPdf()}
            >
              Naar PDF bewerken
            </button>
            <button type="button" class="secondary" disabled={!canExport || saving} onClick={() => void handOffText()}>
              Taalniveau checken
            </button>
            <button type="button" class="secondary" disabled={!canExport || saving} onClick={() => void handOffRedact()}>
              Zwart lakken
            </button>
          </p>
          {copyText ? <textarea rows={6} readOnly value={copyText} /> : null}
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

/* De naam zonder extentie, voor de bestanden die deze app maakt. */
function fileStem(name: string) {
  const stem = name.replace(/\.[^.]+$/, '').trim()
  return stem || 'selectie'
}

function isCsv(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return (
    extension === 'csv' ||
    extension === 'tsv' ||
    extension === 'txt' ||
    file.type === 'text/csv' ||
    file.type === 'text/plain'
  )
}
