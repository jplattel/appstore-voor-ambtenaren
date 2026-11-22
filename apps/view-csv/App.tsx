import { downloadBlob, DropZone, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './csv.css'
import { delimiterLabel, detectDelimiter, parseTable, selectionTable, toDelimited, type Delimiter } from './parse'
import { rowsToXlsx } from './xlsx'

const visibleCap = 200
const example = `naam;straat;plaats;telefoon
Jan de Vries;Kerkstraat 12;Utrecht;06-12345678
Marie Bakker;Dam 1;Amsterdam;020-1234567`

export function App() {
  const [fileName, setFileName] = useState<string | null>(null)
  const [source, setSource] = useState('')
  const [delimiter, setDelimiter] = useState<Delimiter>(';')
  const [header, setHeader] = useState(true)
  const [included, setIncluded] = useState<boolean[]>([])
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
        setSource(example)
        setDelimiter(';')
        setHeader(true)
        setIncluded(next.header.map((_, index) => index !== phone))
        setPicked(next.rows.map((_, index) => index))
        setCopyText(null)
        setNotice({ kind: 'info', text: 'adressen.csv staat klaar. De kolom telefoon staat uit.' })
        return true
      }),
    [],
  )

  const table = useMemo(
    () => (source === '' ? null : parseTable(source, header, delimiter)),
    [source, header, delimiter],
  )
  const pickedSet = useMemo(() => new Set(picked), [picked])

  function openFile(list: FileList | null) {
    const file = list?.[0]
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (extension !== 'csv' && extension !== 'tsv' && extension !== 'txt' && file.type !== 'text/csv' && file.type !== 'text/plain') {
      setNotice({ kind: 'error', text: `${file.name} is geen CSV.` })
      return
    }
    void file.text().then((text) => {
      const nextDelimiter = detectDelimiter(text)
      const next = parseTable(text, true, nextDelimiter)
      if (next.header.length === 0) {
        setNotice({ kind: 'error', text: `${file.name} heeft geen rijen.` })
        return
      }
      setFileName(file.name)
      setSource(text)
      setDelimiter(nextDelimiter)
      setHeader(true)
      setIncluded(next.header.map(() => true))
      setPicked(next.rows.map((_, index) => index))
      setCopyText(null)
      const hidden = next.rows.length > visibleCap ? ` De eerste ${visibleCap} rijen staan in beeld.` : ''
      const extra = list && list.length > 1 ? ' Alleen het eerste bestand wordt gebruikt.' : ''
      setNotice({
        kind: 'info',
        text: `${file.name} gebruikt ${delimiterLabel(nextDelimiter).toLowerCase()} als scheiding.${hidden}${extra}`,
      })
    })
  }

  function changeDelimiter(value: Delimiter) {
    if (!source) return
    const next = parseTable(source, header, value)
    setDelimiter(value)
    setIncluded(next.header.map(() => true))
    setPicked(next.rows.map((_, index) => index))
    setCopyText(null)
  }

  function changeHeader(value: boolean) {
    if (!source) return
    const next = parseTable(source, value, delimiter)
    setHeader(value)
    setIncluded(next.header.map(() => true))
    setPicked(next.rows.map((_, index) => index))
    setCopyText(null)
  }

  function toggleColumn(index: number) {
    setIncluded((current) => current.map((item, itemIndex) => (itemIndex === index ? !item : item)))
  }

  function toggleRow(index: number) {
    setPicked((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index].sort((left, right) => left - right),
    )
  }

  function toggleAll(checked: boolean) {
    setPicked(checked && table ? table.rows.map((_, index) => index) : [])
  }

  function chosenRows() {
    if (!table) return null
    if (picked.length === 0 || included.every((item) => !item)) {
      setNotice({ kind: 'error', text: 'Kies minstens één rij en één kolom.' })
      return null
    }
    return selectionTable(table, picked, included)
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

  const visible = table ? table.rows.slice(0, visibleCap) : []
  const allPicked = table !== null && table.rows.length > 0 && picked.length === table.rows.length
  const columnCount = included.filter(Boolean).length
  const canExport = table !== null && picked.length > 0 && columnCount > 0

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een CSV neer, of kies een bestand."
        label="Kies een CSV"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        onFiles={openFile}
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
                      checked={allPicked}
                      ref={(element) => {
                        if (element) element.indeterminate = picked.length > 0 && !allPicked
                      }}
                      onChange={(event) => toggleAll(event.currentTarget.checked)}
                      aria-label="Alle rijen"
                    />
                  </th>
                  {table.header.map((name, index) =>
                    included[index] ? <th key={index}>{name || `Kolom ${index + 1}`}</th> : null,
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => (
                  <tr key={index}>
                    <td>
                      <input
                        type="checkbox"
                        checked={pickedSet.has(index)}
                        onChange={() => toggleRow(index)}
                        aria-label={`Rij ${index + 1}`}
                      />
                    </td>
                    {row.map((cell, column) => (included[column] ? <td key={column}>{cell}</td> : null))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length > visibleCap ? (
            <p class="meta">
              {table.rows.length} rijen in totaal. Kopiëren en opslaan gebruiken alle aangevinkte rijen, ook de rijen
              buiten beeld.
            </p>
          ) : null}
          <p class="selection-tally" aria-live="polite">
            <strong>{picked.length} van {table.rows.length} rijen</strong> en{' '}
            <strong>{columnCount} van {table.header.length} kolommen</strong> gekozen.
          </p>
          {canExport ? null : (
            <p class="meta">
              Kies minstens één rij en één kolom. Tot die tijd staan kopiëren en opslaan uit.
            </p>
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
