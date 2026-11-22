import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  type Notice,
} from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import JSZip from 'jszip'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './rename.css'
import { filesFromList, filesFromTransfer, type Incoming } from './read'
import { findPattern, renameAll, type RenameOptions } from './rename'

const shownLimit = 200

export function App() {
  const [items, setItems] = useState<Incoming[]>([])
  const [lower, setLower] = useState(true)
  const [dashes, setDashes] = useState(true)
  const [accents, setAccents] = useState(true)
  const [dateFirst, setDateFirst] = useState(true)
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [prefix, setPrefix] = useState('')
  const [suffix, setSuffix] = useState('')
  const [number, setNumber] = useState(false)
  const [start, setStart] = useState('1')
  const [regex, setRegex] = useState(false)
  const [ignoreCase, setIgnoreCase] = useState(false)
  const [withExtension, setWithExtension] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        setItems([
          {
            file: new File(['notulen'], 'Notulen 1 maart 2024.PDF', { type: 'application/pdf' }),
            path: 'Notulen 1 maart 2024.PDF',
          },
          {
            file: new File(['begroting'], 'Begroting_2024 (definitief).docx', {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            }),
            path: 'Begroting_2024 (definitief).docx',
          },
        ])
        setNotice({ kind: 'info', text: 'De voorbeelden staan klaar. De originelen blijven staan.' })
        return true
      }),
    [],
  )

  const options = useMemo<RenameOptions>(
    () => ({
      lower,
      dashes,
      accents,
      dateFirst,
      find,
      replace,
      prefix,
      suffix,
      number,
      start: numberStart(start),
      regex,
      ignoreCase,
      withExtension,
    }),
    [lower, dashes, accents, dateFirst, find, replace, prefix, suffix, number, start, regex, ignoreCase, withExtension],
  )
  const problem = useMemo(() => findPattern(find, regex, ignoreCase).problem, [find, regex, ignoreCase])
  const rows = useMemo(
    () => renameAll(items.map((item) => ({ path: item.path })), options).map((row, index) => ({ ...row, file: items[index].file })),
    [items, options],
  )
  const shown = rows.slice(0, shownLimit)
  const changedCount = rows.filter((row) => row.path !== row.nextPath).length

  function take(next: Incoming[]) {
    if (next.length === 0) {
      setNotice({ kind: 'warning', text: 'Geen bestanden gevonden.' })
      return
    }
    setItems(next)
    setNotice({
      kind: 'info',
      text: `${next.length} ${next.length === 1 ? 'bestand' : 'bestanden'}. De originelen blijven staan.`,
    })
  }

  async function fromTransfer(transfer: DataTransfer) {
    setBusy(true)
    try {
      take(await filesFromTransfer(transfer))
    } catch {
      setNotice({ kind: 'error', text: 'Kon die map niet lezen.' })
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (rows.length === 0) return
    setBusy(true)
    try {
      if (rows.length === 1) {
        const name = fileName(rows[0].nextPath)
        downloadBlob(rows[0].file, name)
        setNotice({ kind: 'success', text: `${name} opgeslagen.` })
        return
      }
      const zip = new JSZip()
      for (const row of rows) zip.file(row.nextPath, row.file)
      const blob = await zip.generateAsync({ type: 'blob' })
      downloadBlob(blob, 'hernoemd.zip')
      setNotice({ kind: 'success', text: `hernoemd.zip opgeslagen, met ${rows.length} bestanden.` })
    } catch {
      setNotice({ kind: 'error', text: 'Kon de bestanden niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <DropZone
            hint="Zet bestanden of een map neer. Je krijgt een kopie met nieuwe namen."
            label="Kies bestanden"
            multiple
            extra={
              <FileButton secondary directory onFiles={(files) => take(filesFromList(files))}>
                Kies een map
              </FileButton>
            }
            onFiles={(files) => take(filesFromList(files))}
            onTransfer={(transfer) => void fromTransfer(transfer)}
          />
          {rows.length > 0 ? (
            <section class="panel">
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Oud</th>
                      <th>Nieuw</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row, index) => (
                      <tr key={`${row.path}-${index}`}>
                        <td>{row.path}</td>
                        <td>{row.nextPath}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > shown.length ? <p class="meta">Alleen de eerste {shown.length} van {rows.length} namen staan hier. Opslaan pakt ze allemaal.</p> : null}
            </section>
          ) : null}
        </div>
        <Sidebar title="Opties" description="Het voorbeeld beweegt mee met elke keuze.">
          <SidebarSection title="Zoeken en vervangen">
            <div class="fields">
              <label class="field">
                {regex ? 'Patroon' : 'Zoek'}
                <input
                  class={regex ? `pattern${problem ? ' invalid' : ''}` : undefined}
                  spellcheck={regex ? false : undefined}
                  autoCapitalize={regex ? 'off' : undefined}
                  placeholder={regex ? 'verslag-(\\d{4})' : undefined}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={problem ? 'regex-problem' : undefined}
                  value={find}
                  onInput={(event) => setFind(event.currentTarget.value)}
                />
              </label>
              <label class="field">
                Vervang door
                <input
                  class={regex ? 'pattern' : undefined}
                  spellcheck={regex ? false : undefined}
                  autoCapitalize={regex ? 'off' : undefined}
                  placeholder={regex ? 'notulen-$1' : undefined}
                  value={replace}
                  onInput={(event) => setReplace(event.currentTarget.value)}
                />
              </label>
            </div>
            <details class="advanced">
              <summary>Geavanceerd</summary>
              <div class="choices">
                <label class="choice">
                  <input type="checkbox" checked={regex} onChange={(event) => setRegex(event.currentTarget.checked)} />
                  Reguliere expressie
                </label>
                {regex ? (
                  <label class="choice">
                    <input type="checkbox" checked={ignoreCase} onChange={(event) => setIgnoreCase(event.currentTarget.checked)} />
                    Hoofdletters negeren
                  </label>
                ) : null}
                {regex ? (
                  <label class="choice">
                    <input
                      type="checkbox"
                      checked={withExtension}
                      onChange={(event) => setWithExtension(event.currentTarget.checked)}
                    />
                    Ook de extensie
                  </label>
                ) : null}
              </div>
              {regex ? (
                <p class="meta">
                  {withExtension
                    ? 'Het patroon zoekt in de hele bestandsnaam, inclusief de extensie.'
                    : 'Het patroon zoekt in de naam, zonder de extensie.'}{' '}
                  Daarna gelden de andere keuzes nog. $1 en $2 vullen een groep in.
                </p>
              ) : (
                <p class="meta">Zoek vervangt de tekst letterlijk. Zet reguliere expressie aan voor een patroon.</p>
              )}
            </details>
            {problem ? (
              <p class="error" id="regex-problem" role="alert">
                {problem}
              </p>
            ) : null}
          </SidebarSection>
          <SidebarSection title="Namen opmaken">
            <div class="fields">
              <label class="field">
                Voorvoegsel
                <input value={prefix} onInput={(event) => setPrefix(event.currentTarget.value)} />
              </label>
              <label class="field">
                Achtervoegsel
                <input value={suffix} onInput={(event) => setSuffix(event.currentTarget.value)} />
              </label>
            </div>
            <div class="choices">
              <label class="choice">
                <input type="checkbox" checked={lower} onChange={(event) => setLower(event.currentTarget.checked)} />
                Kleine letters
              </label>
              <label class="choice">
                <input type="checkbox" checked={dashes} onChange={(event) => setDashes(event.currentTarget.checked)} />
                Spaties naar streepjes
              </label>
              <label class="choice">
                <input type="checkbox" checked={accents} onChange={(event) => setAccents(event.currentTarget.checked)} />
                Accenten weg
              </label>
              <label class="choice">
                <input type="checkbox" checked={dateFirst} onChange={(event) => setDateFirst(event.currentTarget.checked)} />
                Datum vooraan
              </label>
            </div>
          </SidebarSection>
          <SidebarSection title="Nummering">
            <div class="choices">
              <label class="choice">
                <input type="checkbox" checked={number} onChange={(event) => setNumber(event.currentTarget.checked)} />
                Nummeren
              </label>
            </div>
            {number ? (
              <label class="field">
                Eerste nummer
                <input type="number" min={0} value={start} onInput={(event) => setStart(event.currentTarget.value)} />
              </label>
            ) : (
              <p class="meta">Zet nummeren aan om een volgnummer achter elke naam te zetten.</p>
            )}
          </SidebarSection>
          <SidebarSection title="Opslaan">
            <p class="rename-tally" aria-live="polite">
              <strong>{changedCount} van {rows.length} namen</strong> veranderen.
            </p>
            {changedCount === 0 ? (
              <p class="meta">
                {rows.length === 0
                  ? 'Zet eerst bestanden in het werkvlak neer. Daarna pakt opslaan de nieuwe namen.'
                  : 'Geen naam verandert nog. Pas een keuze aan; tot die tijd staat opslaan uit.'}
              </p>
            ) : null}
            <div class="actions">
              <button type="button" disabled={busy || problem !== null || changedCount === 0} onClick={() => void save()}>
                {busy ? 'Bezig…' : rows.length <= 1 ? 'Opslaan' : 'Opslaan als zip'}
              </button>
            </div>
          </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function numberStart(value: string) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) return 1
  return parsed
}

function fileName(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}
