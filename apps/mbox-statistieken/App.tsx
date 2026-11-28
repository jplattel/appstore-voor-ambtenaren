import {
  downloadBlob,
  DropZone,
  Sidebar,
  SidebarSection,
  Status,
  type Notice,
} from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { BarChart, RankList, WordList } from './charts'
import { bytes, day, duration, number, percent, period } from './format'
import { parseMboxFiles, type ParsedArchive } from './mbox'
import { reportPng } from './report'
import { sampleMbox } from './sample'
import { computeStats, filterMessages, statsCsv, type Filter } from './stats'
import './stats.css'

type Granularity = 'auto' | 'month' | 'year'

const emptyFilter: Filter = { from: '', to: '', person: '', subject: '' }
const maxFileBytes = 300 * 1024 * 1024
const shortMonth = new Intl.DateTimeFormat('nl-NL', { month: 'short', year: 'numeric' })

export function App() {
  const [archive, setArchive] = useState<ParsedArchive | null>(null)
  const [filter, setFilter] = useState<Filter>(emptyFilter)
  const [ownText, setOwnText] = useState('')
  const [granularity, setGranularity] = useState<Granularity>('auto')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void loadFiles([new File([sampleMbox], 'voorbeeld.mbox', { type: 'application/mbox' })])
        return true
      }),
    [],
  )

  const own = useMemo(() => {
    const addresses = ownText
      .split(/[,;\s]+/)
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.includes('@'))
    return new Set(addresses)
  }, [ownText])

  const filtered = useMemo(
    () => (archive ? filterMessages(archive.messages, filter) : []),
    [archive, filter],
  )
  const stats = useMemo(() => computeStats(filtered, own), [filtered, own])

  const bounds = useMemo(() => {
    let min: Date | null = null
    let max: Date | null = null
    for (const mail of archive?.messages ?? []) {
      if (!mail.date) continue
      if (!min || mail.date < min) min = mail.date
      if (!max || mail.date > max) max = mail.date
    }
    return min && max ? { min: dateInput(min), max: dateInput(max) } : null
  }, [archive])

  const monthly = granularity === 'month' || (granularity === 'auto' && stats.monthSpan <= 36)
  const timeline = monthly ? stats.monthBuckets : stats.yearBuckets
  const filterActive =
    filter.from !== '' || filter.to !== '' || filter.person !== '' || filter.subject !== ''

  async function loadFiles(files: File[]) {
    if (files.length === 0 || busyRef.current) return
    const tooBig = files.find((file) => file.size > maxFileBytes)
    if (tooBig) {
      setNotice({
        kind: 'error',
        text: `${tooBig.name} is groter dan 300 MB. Splits het archief en probeer het opnieuw.`,
      })
      return
    }

    busyRef.current = true
    setBusy(true)
    setProgress('Bestand lezen…')
    setNotice(null)
    try {
      const parsed = await parseMboxFiles(files, setProgress)
      if (parsed.messages.length === 0) {
        throw new Error('Geen berichten gevonden. Is dit wel een mbox-bestand?')
      }
      setArchive(parsed)
      setFilter(emptyFilter)
      setOwnText('')
      setGranularity('auto')
      const word = parsed.messages.length === 1 ? 'bericht' : 'berichten'
      const skipped =
        parsed.skipped > 0
          ? ` ${parsed.skipped} ${parsed.skipped === 1 ? 'bericht kon' : 'berichten konden'} niet worden gelezen.`
          : ''
      setNotice({
        kind: skipped ? 'warning' : 'success',
        text: `${parsed.messages.length} ${word} geanalyseerd.${skipped}`,
      })
    } catch (cause) {
      setArchive(null)
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon het archief niet lezen.',
      })
    } finally {
      busyRef.current = false
      setBusy(false)
      setProgress('')
    }
  }

  function updateFilter(patch: Partial<Filter>) {
    setFilter((current) => ({ ...current, ...patch }))
  }

  function clear() {
    if (busyRef.current) return
    setArchive(null)
    setFilter(emptyFilter)
    setOwnText('')
    setGranularity('auto')
    setNotice(null)
  }

  function downloadCsv() {
    if (!archive) return
    const csv = `\ufeff${statsCsv(stats)}`
    const name = `${csvBaseName(archive.fileNames)}-statistieken.csv`
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.` })
  }

  /* Hetzelfde verslag als de panelen hiernaast, maar als één A4 dat PDF
     bewerken op een pagina zet. Zo gaan de cijfers mee in een verslag zonder
     dat je eerst een spreadsheet of een schermafdruk nodig hebt. */
  async function handOffPdf() {
    if (!archive || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const name = `${csvBaseName(archive.fileNames)}-statistieken.png`
      const blob = await reportPng(stats, {
        names: archive.fileNames,
        filterNote: filterActive
          ? `filter: ${number(stats.count)} van ${number(archive.messages.length)} berichten`
          : null,
      })
      const outcome = await openInApp('edit-pdf', [new File([blob], name, { type: 'image/png' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `Het verslag is naar PDF bewerken gestuurd als ${name}.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon het verslag niet doorgeven. Open PDF bewerken zelf en kies daar een afbeelding.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het verslag niet maken.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <div class="stack mbox-stats">
      {archive ? (
        <div class="sidebar-layout">
          <div class="sidebar-main stack">
            <section class="panel">
              <div class="stat-grid">
                <Stat
                  value={number(stats.count)}
                  label="berichten"
                  hint={`${number(stats.activeDays)} actieve dagen`}
                />
                <Stat
                  value={number(stats.senderCount)}
                  label="afzenders"
                  hint={`${number(stats.domainCount)} domeinen`}
                />
                <Stat
                  value={number(stats.recipientCount)}
                  label="ontvangers"
                  hint="in aan en cc"
                />
                <Stat
                  value={number(stats.attachmentCount)}
                  label="bijlagen"
                  hint={stats.attachmentCount > 0 ? bytes(stats.attachmentBytes) : 'geen bijlagen'}
                />
                <Stat
                  value={bytes(stats.bytes)}
                  label="totale grootte"
                  hint={`gemiddeld ${bytes(stats.bytes / Math.max(1, stats.count))}`}
                />
                <Stat
                  value={period(stats.spanDays, stats.monthSpan)}
                  label="periode"
                  hint={
                    stats.first && stats.last
                      ? `${shortMonth.format(stats.first)} – ${shortMonth.format(stats.last)}`
                      : undefined
                  }
                />
                <Stat
                  value={stats.medianResponse !== null ? duration(stats.medianResponse) : '–'}
                  label="mediane reactietijd"
                  hint="binnen dit archief"
                />
                <Stat
                  value={number(stats.replyCount)}
                  label="antwoorden"
                  hint={`${percent(stats.replyCount, stats.count)} van de berichten`}
                />
              </div>
              <p class="meta stat-note">
                {stats.ownKnown
                  ? `Met je eigen adres erbij: ${number(stats.sent)} zelf verstuurd, ${number(
                      stats.received,
                    )} ontvangen.`
                  : 'Vul bij “Mijn adressen” je eigen e-mailadres in om verzonden en ontvangen te scheiden.'}
              </p>
              {filterActive ? (
                <p class="status info">
                  {number(stats.count)} van {number(archive.messages.length)} berichten voldoen aan het
                  filter.
                </p>
              ) : null}
            </section>

            <section class="panel">
              <div class="panel-head">
                <h2>Wanneer</h2>
                <p class="meta">
                  {monthly ? 'Per maand' : 'Per jaar'}
                  {stats.first && stats.last
                    ? ` · ${day(stats.first)} tot ${day(stats.last)}`
                    : ''}
                </p>
              </div>
              {timeline.length > 0 ? (
                <BarChart
                  bars={timeline}
                  unit="berichten"
                  label={`Berichten per ${monthly ? 'maand' : 'jaar'}`}
                  labelEvery={tickEvery(timeline.length)}
                />
              ) : (
                <p class="meta">Geen berichten met een leesbare datum.</p>
              )}
              <div class="chart-split">
                <div>
                  <h3>Per weekdag</h3>
                  <BarChart bars={stats.weekdays} unit="berichten" label="Berichten per weekdag" />
                </div>
                <div>
                  <h3>Per uur van de dag</h3>
                  <BarChart
                    bars={stats.hours}
                    unit="berichten"
                    label="Berichten per uur van de dag"
                    labelEvery={3}
                  />
                </div>
              </div>
              <p class="meta">
                {stats.busiest
                  ? `Drukste dag: ${stats.busiest.label} met ${number(stats.busiest.count)} berichten. `
                  : ''}
                Tijden staan in je eigen tijdzone.
              </p>
            </section>

            <div class="stats-grid">
              <section class="panel">
                <h2>Afzenders</h2>
                <RankList
                  items={stats.topSenders}
                  unit="berichten"
                  empty="Geen afzenders gevonden."
                />
              </section>
              <section class="panel">
                <h2>Ontvangers</h2>
                <p class="meta">Geteld over aan en cc.</p>
                <RankList
                  items={stats.topRecipients}
                  unit="keer ontvangen"
                  empty="Geen ontvangers gevonden."
                />
              </section>
              <section class="panel">
                <h2>Domeinen</h2>
                <p class="meta">Alle deelnemers, afzender en ontvanger samen.</p>
                <RankList
                  items={stats.topDomains}
                  unit="keer"
                  empty="Geen domeinen gevonden."
                />
              </section>
            </div>

            <section class="panel">
              <h2>Waarover</h2>
              <p class="meta">
                De meest gebruikte woorden in de tekst. Aanhef, groet, stopwoorden, links en
                geciteerde regels tellen niet mee.
              </p>
              <WordList words={stats.words} empty="Geen leesbare tekst gevonden." />
            </section>

            <div class="stats-grid two">
              <section class="panel">
                <h2>Gesprekken</h2>
                <p class="meta">Berichten met hetzelfde onderwerp, zonder Re: of Fw: ervoor.</p>
                <RankList
                  items={stats.threads.map((thread) => ({
                    key: thread.subject.toLowerCase(),
                    label: thread.subject,
                    sub: thread.lastText,
                    count: thread.count,
                  }))}
                  unit="berichten"
                  empty="Geen gesprekken gevonden."
                  compact
                />
              </section>
              <section class="panel">
                <h2>Bijlagen</h2>
                <p class="meta">
                  {stats.attachmentCount === 0
                    ? 'Geen bijlagen in deze selectie.'
                    : `${number(stats.attachmentCount)} bijlagen, samen ${bytes(stats.attachmentBytes)}.`}
                </p>
                <RankList
                  items={stats.attachmentGroups.map((group) => ({
                    key: group.label,
                    label: group.label,
                    sub: bytes(group.bytes),
                    count: group.count,
                  }))}
                  unit="bijlagen"
                  empty="Geen bijlagen in deze selectie."
                  compact
                />
              </section>
            </div>

            <section class="panel">
              <h2>Grootste berichten</h2>
              {stats.largest.length > 0 ? (
                <div class="table-wrap">
                  <table class="stats-table">
                    <thead>
                      <tr>
                        <th>Onderwerp</th>
                        <th>Van</th>
                        <th>Datum</th>
                        <th class="right">Grootte</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.largest.map((mail) => (
                        <tr key={mail.id}>
                          <td>{mail.subject}</td>
                          <td>{mail.from.name}</td>
                          <td>{mail.dateText}</td>
                          <td class="right">{bytes(mail.bytes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p class="meta">Geen berichten in deze selectie.</p>
              )}
            </section>
          </div>

          <Sidebar
            title="Filteren en bewaren"
            description={`${number(stats.count)} van ${number(archive.messages.length)} berichten`}
          >
            <SidebarSection title="Periode">
              <label class="field">
                Vanaf
                <input
                  type="date"
                  value={filter.from}
                  min={bounds?.min}
                  max={filter.to || bounds?.max}
                  onInput={(event) => updateFilter({ from: event.currentTarget.value })}
                />
              </label>
              <label class="field">
                Tot en met
                <input
                  type="date"
                  value={filter.to}
                  min={filter.from || bounds?.min}
                  max={bounds?.max}
                  onInput={(event) => updateFilter({ to: event.currentTarget.value })}
                />
              </label>
            </SidebarSection>

            <SidebarSection title="Wie">
              <label class="field">
                Naam of adres
                <input
                  type="search"
                  value={filter.person}
                  placeholder="bijv. sanne of minvws.nl"
                  onInput={(event) => updateFilter({ person: event.currentTarget.value })}
                />
              </label>
              <label class="field">
                Onderwerp bevat
                <input
                  type="search"
                  value={filter.subject}
                  placeholder="bijv. planning"
                  onInput={(event) => updateFilter({ subject: event.currentTarget.value })}
                />
              </label>
              <label class="field">
                Mijn adressen
                <textarea
                  rows={2}
                  value={ownText}
                  placeholder="naam@organisatie.nl"
                  onInput={(event) => setOwnText(event.currentTarget.value)}
                />
              </label>
              <p class="meta">
                Eén of meer eigen adressen, gescheiden door een komma. Daarmee zie je hoeveel je zelf
                stuurde en ontving.
              </p>
              {filterActive ? (
                <div class="actions">
                  <button type="button" class="secondary" onClick={() => setFilter(emptyFilter)}>
                    Filter wissen
                  </button>
                </div>
              ) : null}
            </SidebarSection>

            <SidebarSection title="Tijdlijn">
              <label class="field">
                Groeperen
                <select
                  value={granularity}
                  onChange={(event) => setGranularity(event.currentTarget.value as Granularity)}
                >
                  <option value="auto">Automatisch</option>
                  <option value="month">Per maand</option>
                  <option value="year">Per jaar</option>
                </select>
              </label>
              <p class="meta">
                Automatisch kiest jaar bij een archief van meer dan drie jaar, anders maand.
              </p>
            </SidebarSection>

            <SidebarSection title="Bewaren">
              <div class="actions">
                <button type="button" disabled={busy || stats.count === 0} onClick={downloadCsv}>
                  Download statistieken (CSV)
                </button>
                <button type="button" class="secondary" disabled={busy} onClick={clear}>
                  Ander archief
                </button>
              </div>
              <p class="meta">
                De CSV opent in een spreadsheet en heeft een regel per meetwaarde, met een
                puntkomma als scheiding.
              </p>
            </SidebarSection>

            <SidebarSection title="Doorgeven">
              <div class="actions">
                <button type="button" class="secondary" disabled={busy || stats.count === 0} onClick={() => void handOffPdf()}>
                  Naar PDF
                </button>
              </div>
              <p class="meta">
                Zet de cijfers als één A4 in PDF bewerken, klaar om te bewaren of bij een verslag te doen.
              </p>
            </SidebarSection>
          </Sidebar>
        </div>
      ) : (
        <>
          <DropZone
            hint="Zet een mbox-bestand neer, of kies er een. Het bestand blijft op deze computer."
            label="Kies een mbox-bestand"
            accept=".mbox,.mbx,.txt,application/mbox,message/rfc822"
            multiple
            onFiles={(files) => void loadFiles(files ? [...files] : [])}
          />
          <section class="panel">
            <p>
              Een mbox-bestand bewaart een of meer e-mailberichten in één tekstbestand. Deze app telt
              wat erin zit: hoeveel berichten, wie schrijft en ontvangt, wanneer dat gebeurt, welke
              woorden terugkomen, welke gesprekken er lopen en welke bijlagen erbij zitten.
            </p>
            <p class="meta">
              Er wordt niets verstuurd. Een groot archief kan de browser even bezig houden; splits dan
              in delen van hooguit enkele honderden megabytes.
            </p>
          </section>
        </>
      )}

      {progress ? (
        <p class="status info" aria-live="polite">
          {progress}
        </p>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

function Stat({ value, label, hint }: { value: string; label: string; hint?: string }) {
  return (
    <div class="stat">
      <span class="stat-value">{value}</span>
      <span class="stat-label">{label}</span>
      {hint ? <span class="stat-hint">{hint}</span> : null}
    </div>
  )
}

function tickEvery(count: number) {
  if (count > 30) return Math.ceil(count / 12)
  if (count > 16) return 2
  return 1
}

function dateInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function csvBaseName(fileNames: string[]) {
  if (fileNames.length === 1) {
    const name = fileNames[0].replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')
    if (name !== '') return name
  }
  return 'mbox-archief'
}
