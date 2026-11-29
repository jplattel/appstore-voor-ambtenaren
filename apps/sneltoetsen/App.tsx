import { FileButton, Sidebar, SidebarSection, Status, downloadBlob, type Notice } from '@shared/_components'
import { useEffect, useMemo, useState } from 'preact/hooks'
import pilotIcon from '../../src/brand/pilot-icon-wit.svg'
import boldBase64 from './fonts/DejaVuSans-Bold.ttf'
import regularBase64 from './fonts/DejaVuSans.ttf'
import { Editor } from './Editor'
import { sheetPdf } from './pdf'
import {
  emptyRow,
  groups,
  keysFor,
  programs,
  rowCount,
  type CustomSheet,
  type Platform,
  type Section,
} from './sheets'
import './sneltoetsen.css'

const storageKey = 'sneltoetsen-sheets-v1'

/* De lettertypen zijn samen ruim een megabyte base64 in het appbestand. Ze
   worden daarom pas bij de eerste download omgezet, en daarna hergebruikt. */
let fonts: { regular: Uint8Array; bold: Uint8Array } | null = null

function readFonts() {
  if (fonts) return fonts
  fonts = { regular: bytesOf(regularBase64), bold: bytesOf(boldBase64) }
  return fonts
}

function bytesOf(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function readSheets(): CustomSheet[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSheet)
  } catch {
    return []
  }
}

function isSheet(value: unknown): value is CustomSheet {
  if (!value || typeof value !== 'object') return false
  const sheet = value as Partial<CustomSheet>
  if (
    typeof sheet.id !== 'string' ||
    typeof sheet.name !== 'string' ||
    (sheet.platform !== 'windows' && sheet.platform !== 'mac') ||
    !Array.isArray(sheet.sections)
  ) {
    return false
  }
  /* Een bestand van iemand anders mag geen halve kaart binnenhalen: elke groep
     heeft een titel en elke regel een omschrijving en toetsen in de vorm die
     de tekenaar verwacht. */
  return sheet.sections.every((section) => {
    if (!section || typeof section.title !== 'string' || !Array.isArray(section.rows)) return false
    return section.rows.every(
      (row) =>
        row &&
        typeof row.note === 'string' &&
        (row.win === null || Array.isArray(row.win)) &&
        (row.mac === null || Array.isArray(row.mac)),
    )
  })
}

function writeSheets(sheets: CustomSheet[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(sheets))
  } catch {
    /* Volle of geblokkeerde opslag mag de app niet laten stoppen; de kaart
       staat dan alleen in dit venster. */
  }
}

function today() {
  return new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
}

function fileStem(value: string) {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sneltoetsen'
  )
}

/** Een nieuwe kaart begint met één groep en één lege regel. */
function newSheet(platform: Platform, name = 'Mijn sneltoetskaart'): CustomSheet {
  return {
    id: `eigen-${Date.now().toString(36)}`,
    name,
    platform,
    intro: '',
    sections: [{ title: 'Mijn sneltoetsen', rows: [emptyRow()] }],
  }
}

export function App() {
  const [sheets, setSheets] = useState<CustomSheet[]>(readSheets)
  const [selection, setSelection] = useState(`program:${programs[0].id}`)
  const [platform, setPlatform] = useState<Platform | 'both'>('windows')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const program = selection.startsWith('program:')
    ? programs.find((entry) => entry.id === selection.slice('program:'.length))
    : undefined
  const sheet = selection.startsWith('eigen:')
    ? sheets.find((entry) => entry.id === selection.slice('eigen:'.length))
    : undefined

  /* Een eigen kaart is voor één systeem gemaakt; daar volgt de schakelaar die
     kaart, in plaats van hem leeg te trekken. */
  const active: Platform | 'both' = sheet ? sheet.platform : platform
  const title = sheet?.name ?? program?.name ?? ''
  const intro = sheet?.intro ?? program?.intro ?? ''
  const sections = useMemo(() => sheet?.sections ?? program?.sections ?? [], [sheet, program])
  const count = rowCount(sections, active)

  useEffect(() => {
    if (!sheet) return
    setEditing(true)
  }, [sheet?.id])

  function update(get: (current: CustomSheet) => CustomSheet) {
    if (!sheet) return
    const next = sheets.map((entry) => (entry.id === sheet.id ? get(entry) : entry))
    setSheets(next)
    writeSheets(next)
  }

  function addSheet() {
    const created = newSheet(platform === 'both' ? 'windows' : platform)
    const next = [...sheets, created]
    setSheets(next)
    writeSheets(next)
    setSelection(`eigen:${created.id}`)
    setEditing(true)
    setNotice({ kind: 'info', text: 'De nieuwe kaart staat in de lijst. Pas de regels aan en bewaar hem als PDF.' })
  }

  function copySheet() {
    if (!program) return
    const created: CustomSheet = {
      id: `eigen-${Date.now().toString(36)}`,
      name: `${program.name} (eigen versie)`,
      platform: platform === 'both' ? 'windows' : platform,
      intro: program.intro,
      sections: program.sections.map((section) => ({
        title: section.title,
        rows: section.rows.map((entry) => ({ ...entry, win: entry.win?.slice() ?? null, mac: entry.mac?.slice() ?? null })),
      })),
    }
    const next = [...sheets, created]
    setSheets(next)
    writeSheets(next)
    setSelection(`eigen:${created.id}`)
    setEditing(true)
    setNotice({ kind: 'success', text: 'De kaart is gekopieerd. Pas hem gerust helemaal aan.' })
  }

  function removeSheet() {
    if (!sheet) return
    const next = sheets.filter((entry) => entry.id !== sheet.id)
    setSheets(next)
    writeSheets(next)
    setSelection(`program:${programs[0].id}`)
    setNotice({ kind: 'info', text: 'De eigen kaart is verwijderd.' })
  }

  function select(id: string) {
    setSelection(id)
    setNotice(null)
    if (!id.startsWith('program:')) return
    const chosen = programs.find((entry) => entry.id === id.slice('program:'.length))
    if (!chosen || platform === 'both') return
    /* Een kaart die alleen voor Windows is, opent niet leeg op de Mac. */
    if (rowCount(chosen.sections, platform) === 0 && rowCount(chosen.sections, platform === 'windows' ? 'mac' : 'windows') > 0) {
      setPlatform(platform === 'windows' ? 'mac' : 'windows')
    }
  }

  async function save() {
    if (busy || count === 0) return
    setBusy(true)
    setNotice(null)
    try {
      const bytes = await sheetPdf({ title, platform: active, intro, sections, created: today() }, readFonts())
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), `sneltoetsen-${fileStem(title)}.pdf`)
      setNotice({ kind: 'success', text: 'De PDF staat in je map Downloads.' })
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? `De PDF maken lukte niet: ${error.message}` : 'De PDF maken lukte niet.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function exportSheets() {
    if (sheets.length === 0) return
    const blob = new Blob([JSON.stringify({ sheets }, null, 2)], { type: 'application/json' })
    downloadBlob(blob, 'sneltoetskaarten.json')
    setNotice({ kind: 'success', text: 'Je eigen kaarten staan in een bestand in je map Downloads.' })
  }

  async function importSheets(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const found =
        parsed && typeof parsed === 'object' && Array.isArray((parsed as { sheets?: unknown }).sheets)
          ? ((parsed as { sheets: unknown[] }).sheets.filter(isSheet) as CustomSheet[])
          : isSheet(parsed)
            ? [parsed]
            : []
      if (found.length === 0) {
        setNotice({ kind: 'warning', text: 'In dit bestand staan geen sneltoetskaarten.' })
        return
      }
      /* Een nieuwe id voorkomt dat een geïmporteerde kaart een bestaande
         overschrijft of dubbel in de lijst komt. */
      const added = found.map((entry) => ({ ...entry, id: `eigen-${Math.random().toString(36).slice(2, 9)}` }))
      const next = [...sheets, ...added]
      setSheets(next)
      writeSheets(next)
      setSelection(`eigen:${added[0].id}`)
      setNotice({
        kind: 'success',
        text: added.length === 1 ? 'De kaart is toegevoegd.' : `${added.length} kaarten zijn toegevoegd.`,
      })
    } catch {
      setNotice({ kind: 'error', text: 'Dit bestand is geen kaartbestand van deze app.' })
    }
  }

  return (
    <div class="sidebar-layout">
      <main class="sidebar-main">
        <div class="sheet-toolbar">
          {sheet ? (
            <p class="meta sheet-platform-label">Kaart voor {sheet.platform === 'mac' ? 'macOS' : 'Windows'}</p>
          ) : (
            <div class="segmented" role="group" aria-label="Systeem">
              {(
                [
                  ['windows', 'Windows'],
                  ['mac', 'macOS'],
                  ['both', 'Beide'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  class="segmented-button"
                  aria-pressed={platform === value}
                  onClick={() => setPlatform(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div class="sheet-toolbar-actions">
            {sheet ? (
              <button type="button" class="button secondary" onClick={() => setEditing(!editing)}>
                {editing ? 'Naar het voorbeeld' : 'Bewerken'}
              </button>
            ) : (
              <button type="button" class="button secondary" onClick={copySheet}>
                Kopieer en pas aan
              </button>
            )}
            <button type="button" class="button" onClick={save} disabled={busy || count === 0}>
              {busy ? 'Bezig…' : 'Bewaar als PDF'}
            </button>
          </div>
        </div>

        <Status notice={notice} />

        {sheet && editing ? (
          <Editor sheet={sheet} onChange={update} onDelete={removeSheet} />
        ) : (
          <SheetPaper title={title} intro={intro} platform={active} sections={sections} />
        )}
      </main>

      <Sidebar title="Kaarten" description="Kies een programma of een eigen kaart.">
        {groups.map((group) => (
          <SidebarSection key={group} title={group}>
            <div class="sheet-nav">
              {programs
                .filter((entry) => entry.group === group)
                .map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    class="sheet-nav-button"
                    aria-current={selection === `program:${entry.id}` ? 'true' : undefined}
                    onClick={() => select(`program:${entry.id}`)}
                  >
                    {entry.name}
                  </button>
                ))}
            </div>
          </SidebarSection>
        ))}

        <SidebarSection title="Eigen kaarten" description="Zelf gemaakt, of een kopie van een kaart hierboven.">
          {sheets.length > 0 ? (
            <div class="sheet-nav">
              {sheets.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  class="sheet-nav-button"
                  aria-current={selection === `eigen:${entry.id}` ? 'true' : undefined}
                  onClick={() => select(`eigen:${entry.id}`)}
                >
                  {entry.name || 'Naamloze kaart'}
                </button>
              ))}
            </div>
          ) : (
            <p class="meta">Nog geen eigen kaart.</p>
          )}
          <button type="button" class="button secondary" onClick={addSheet}>
            Nieuwe kaart
          </button>
          <p class="actions">
            <button type="button" class="button secondary" onClick={exportSheets} disabled={sheets.length === 0}>
              Bewaar als bestand
            </button>
            <FileButton accept=".json,application/json" secondary onFiles={importSheets}>
              Open een bestand
            </FileButton>
          </p>
        </SidebarSection>
      </Sidebar>
    </div>
  )
}

/* Het voorbeeld op het scherm volgt de indeling van de PDF: dezelfde balk,
   dezelfde titel, dezelfde kolom met toetsen. Zo hoef je niet eerst te
   downloaden om te weten wat er op papier komt. */
function SheetPaper({
  title,
  intro,
  platform,
  sections,
}: {
  title: string
  intro: string
  platform: Platform | 'both'
  sections: Section[]
}) {
  const visible = sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter((entry) =>
        platform === 'both' ? entry.win !== null || entry.mac !== null : keysFor(entry, platform) !== null,
      ),
    }))
    .filter((section) => section.rows.length > 0)
  const count = rowCount(sections, platform)

  return (
    <article class="sheet-paper">
      <div class="sheet-band">
        <img class="sheet-band-icon" src={pilotIcon} alt="" aria-hidden="true" />
        <strong>Pilot Informatie Autonomie</strong>
        <span class="sheet-band-aside">Appstore voor Ambtenaren</span>
      </div>

      <div class="sheet-head">
        <p class="sheet-eyebrow">Sneltoetsen</p>
        <h2>{title}</h2>
        <p class="sheet-meta">
          {platform === 'both' ? 'Links Windows, rechts macOS' : platform === 'mac' ? 'macOS' : 'Windows'} ·{' '}
          {count === 1 ? '1 sneltoets' : `${count} sneltoetsen`}
        </p>
        {intro ? <p class="sheet-intro">{intro}</p> : null}
      </div>

      {count === 0 ? (
        <p class="status info">
          Deze kaart heeft geen sneltoetsen voor {platform === 'mac' ? 'macOS' : 'Windows'}. Kies een ander systeem of een
          andere kaart.
        </p>
      ) : (
        <div class={platform === 'both' ? 'sheet-body is-both' : 'sheet-body'}>
          {visible.map((section) => (
            <section class="sheet-section" key={section.title}>
              <h3>{section.title}</h3>
              <ul>
                {section.rows.map((entry, index) => (
                  <li class="sheet-row" key={`${section.title}-${index}`}>
                    <span class="sheet-keys">
                      <KeyList keys={platform === 'mac' ? entry.mac : entry.win} />
                      {platform === 'both' ? <KeyList keys={entry.mac} muted /> : null}
                    </span>
                    <span class="sheet-note">{entry.note}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </article>
  )
}

function KeyList({ keys, muted }: { keys: string[] | null; muted?: boolean }) {
  if (!keys || keys.length === 0) return <span class="sheet-empty">—</span>
  return (
    <span class={muted ? 'sheet-keyline is-muted' : 'sheet-keyline'}>
      {keys.map((key, index) => (
        <span key={`${key}-${index}`}>
          {index > 0 ? <span class="sheet-plus">+</span> : null}
          <kbd>{key}</kbd>
        </span>
      ))}
    </span>
  )
}
