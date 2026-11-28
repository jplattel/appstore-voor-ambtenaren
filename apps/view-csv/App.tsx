import { downloadBlob, DropZone, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './csv.css'
import {
  delimiterLabel,
  detectDelimiter,
  matchingRows,
  mergeTables,
  parseTable,
  selectionTable,
  sortRows,
  toDelimited,
  type Delimiter,
  type Table,
} from './parse'
import { rowsToXlsx } from './xlsx'

const visibleCap = 200
const example = `naam;straat;plaats;telefoon
Jan de Vries;Kerkstraat 12;Utrecht;06-12345678
Marie Bakker;Dam 1;Amsterdam;020-1234567`

type Loaded = { name: string; text: string }
type Sort = { column: number; direction: 1 | -1 }

export function App() {
  const [fileName, setFileName] = useState<string | null>(null)
  const [files, setFiles] = useState<Loaded[]>([])
  const [delimiter, setDelimiter] = useState<Delimiter>(';')
  const [header, setHeader] = useState(true)
  const [sort, setSort] = useState<Sort | null>(null)
  const [included, setIncluded] = useState<boolean[]>([])
  const [filters, setFilters] = useState<string[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [copyText, setCopyText] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        const next = parseTable(example, true, ';')
        const phone = next.header.findIndex((name) => name.toLowerCase() === 'telefoon')
        setFileName('adressen.csv')
        setFiles([{ name: 'adressen.csv', text: example }])
        setDelimiter(';')
        setHeader(true)
        setIncluded(next.header.map((_, index) => index !== phone))
        setFilters(next.header.map(() => ''))
        setSort(null)
        setPicked(next.rows.map((_, index) => index))
        setCopyText(null)
        setNotice({ kind: 'info', text: 'adressen.csv staat klaar. De kolom telefoon staat uit.' })
        return true
      }),
    [],
  )

  /* Elk bestand houdt zijn eigen tekst. De tabel ontstaat pas bij het tekenen,
     zodat een andere scheiding of kop meteen alle bestanden opnieuw leest. */
  const merged = useMemo(() => {
    if (files.length === 0) return null
    return mergeTables(files.map((file) => ({ name: file.name, table: parseTable(file.text, header, delimiter) })))
  }, [files, header, delimiter])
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
      accepted.push({ name: file.name, text: await file.text() })
    }
    if (accepted.length === 0) {
      setNotice({ kind: 'error', text: `${incoming[0].name} is geen CSV.` })
      return
    }
    const nextDelimiter = detectDelimiter(accepted[0].text)
    const next = mergeTables(
      accepted.map((file) => ({ name: file.name, table: parseTable(file.text, true, nextDelimiter) })),
    )
    if (!next || next.table.rows.length === 0) {
      setNotice({ kind: 'error', text: `${accepted[0].name} heeft geen rijen.` })
      return
    }
    setFileName(accepted[0].name)
    setFiles(accepted)
    setDelimiter(nextDelimiter)
    setHeader(true)
    setSort(null)
    setIncluded(next.table.header.map(() => true))
    setFilters(next.table.header.map(() => ''))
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
    setPicked(next.rows.map((_, index) => index))
    setCopyText(null)
  }

  function changeDelimiter(value: Delimiter) {
    if (files.length === 0) return
    const next = mergeTables(files.map((file) => ({ name: file.name, table: parseTable(file.text, header, value) })))
    if (!next) return
    setDelimiter(value)
    resetSelection(next.table)
  }

  function changeHeader(value: boolean) {
    if (files.length === 0) return
    const next = mergeTables(files.map((file) => ({ name: file.name, table: parseTable(file.text, value, delimiter) })))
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
    if (included[index]) setFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? '' : item)))
    setIncluded((current) => current.map((item, itemIndex) => (itemIndex === index ? !item : item)))
  }

  function setFilter(index: number, value: string) {
    setFilters((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
  }

  function clearFilters() {
    setFilters(table ? table.header.map(() => '') : [])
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
      const name = `${fileName.replace(/\.[^.]+$/, '') || 'selectie'}.xlsx`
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

  const indexes = useMemo(() => (table ? table.rows.map((_, index) => index) : []), [table])
  const ordered = useMemo(
    () => (table && sort ? sortRows(table, indexes, sort.column, sort.direction) : indexes),
    [table, indexes, sort],
  )
  const foundSet = useMemo(() => new Set(table ? matchingRows(table, filters) : []), [table, filters])
  const found = useMemo(() => ordered.filter((index) => foundSet.has(index)), [ordered, foundSet])
  const pickedOrdered = useMemo(() => ordered.filter((index) => pickedSet.has(index)), [ordered, pickedSet])
  const filtering = filters.some((value) => value.trim() !== '')
  const visible = found.slice(0, visibleCap)
  const foundAllPicked = found.length > 0 && found.every((index) => pickedSet.has(index))
  const foundSomePicked = found.some((index) => pickedSet.has(index))
  const columnCount = included.filter(Boolean).length
  const canExport = table !== null && picked.length > 0 && columnCount > 0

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
            </table>
          </div>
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
          </p>
          {copyText ? <textarea rows={6} readOnly value={copyText} /> : null}
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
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
