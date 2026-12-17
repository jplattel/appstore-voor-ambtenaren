import { downloadBlob, FileButton, Status, useModelReady, usePasteFiles, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff } from '@shared/handoff'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { findSensitive, preload } from '../verberg-gegevens/guard'
import type { Span } from '../verberg-gegevens/rampart/types'
import { rangesOf, summarize, type GroupId, type GroupSummary } from './findings'
import { cover, paint, type Range } from './paint'
import { readSource } from './read'
import './lak.css'

/* De tekst wordt in stukken van het modelformaat gescand, dus een lang verslag
   kan best. Honderdduizend tekens is ongeveer twintig pagina's: ruim genoeg
   voor een dossier, en met de voortgang per deel blijft het zichtbaar dat de
   app werkt. */
const maxLength = 100_000
const maxLengthLabel = maxLength.toLocaleString('nl-NL')
const example = 'Mail jan.jansen@example.com, BSN 123456782.'
const accept = '.txt,.md,.text,text/plain,text/markdown'

export function App() {
  const sourceRef = useRef<HTMLTextAreaElement>(null)
  const loadRef = useRef<(file: File | undefined) => Promise<void>>(async () => {})
  const lakRef = useRef<() => void>(() => {})
  // Het model nalopen is het trage deel. Dezelfde tekst hoeft niet twee keer.
  const scanRef = useRef<{ text: string; spans: Span[] } | null>(null)
  const [source, setSource] = useState('')
  const [selection, setSelection] = useState<Range | null>(null)
  // Wat het model vond, met de soort erbij, zodat je het kunt nalopen.
  const [found, setFound] = useState<Span[]>([])
  // Soorten die je hebt uitgezet: die blijven staan.
  const [off, setOff] = useState<Set<GroupId>>(new Set())
  const [manual, setManual] = useState<Range[]>([])
  const [output, setOutput] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const modelReady = useModelReady(preload)
  // Een tekstbestand uit het klembord komt net zo binnen als een gesleept
  // bestand. Tekst plakken blijft gewoon in het tekstvak.
  usePasteFiles((files) => {
    const [first] = files
    if (first) void loadRef.current(first)
  })

  useEffect(() => {
    const stops = [
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        setSource(example)
        resetOutput()
        setNotice({
          kind: 'info',
          text: 'Het voorbeeld staat in het tekstvak. Kies bij stap 2 de knop Automatisch persoonlijke gegevens zwart lakken.',
        })
        return true
      }),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])

  /* Een andere app kan deze openen en een tekstbestand meegeven. */
  useEffect(
    () =>
      acceptHandoff((files) => {
        const next = files[0]
        if (!next) return
        // Meerdere bestanden tegelijk kan deze app niet: het eerste telt.
        void loadRef.current(next)
      }),
    [],
  )

  function resetOutput() {
    setFound([])
    setOff(new Set())
    setManual([])
    setSelection(null)
    setOutput('')
  }

  function remember(box: HTMLTextAreaElement) {
    if (box.selectionStart === box.selectionEnd) return
    setSelection({ start: box.selectionStart, end: box.selectionEnd })
  }

  function show(raw: string, ranges: Range[], jump = true) {
    const merged = cover(ranges)
    const painted = paint(raw, merged)
    if (painted.count === 0) {
        setOutput('')
      setNotice({ kind: 'info', text: 'Niets gelakt: alle soorten staan op Laat staan.' })
      return
    }
    setOutput(painted.text)
    const count = painted.count
    setNotice({
      kind: 'info',
      text: `${count} ${count === 1 ? 'plek' : 'plekken'} gemarkeerd in het tekstvoorbeeld. Controleer het resultaat voordat je het deelt.`,
    })
    // Het resultaat staat bij stap 3; daar wil je meteen verder.
    if (jump) goToStep(3)
  }

  /**
   * Laat de vondsten zien en lak ze meteen. Zet je daarna een soort uit, dan
   * roept `toggleGroup` dit opnieuw aan met de rest.
   */
  function applyFound(raw: string, spans: Span[], marks: Range[]) {
    setFound(spans)
    const none = new Set<GroupId>()
    setOff(none)
    if (spans.length === 0 && marks.length === 0) {
        setOutput('')
      setNotice({
        kind: 'info',
        text: 'Geen persoonlijke gegevens gevonden. Lak een stuk zelf met de selectie.',
      })
      return
    }
    show(raw, [...rangesOf(spans, none), ...marks])
  }

  async function loadFile(next: File | undefined) {
    if (!next || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    resetOutput()
    setNotice({ kind: 'info', text: `${next.name} lezen…` })
    try {
      const loaded = await readSource(next)
      setSource(loaded.text)
      resetOutput()
      setNotice({
        kind: 'success',
        text: `${next.name} staat in het vak. Kies bij stap 2 de knop Automatisch persoonlijke gegevens zwart lakken.`,
      })
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon het bestand niet lezen.',
      })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  loadRef.current = loadFile

  async function blackout() {
    if (busyRef.current) return
    if (source.trim() === '') {
      setNotice({ kind: 'error', text: 'Plak eerst een tekst.' })
      return
    }
    if (source.length > maxLength) {
      setNotice({ kind: 'error', text: `Deze tekst is te lang. Plak maximaal ${maxLengthLabel} tekens per keer.` })
      return
    }
    const raw = source
    const marks = manual
    const cached = scanRef.current
    if (cached?.text === raw) {
      applyFound(raw, cached.spans, marks)
      return
    }
    busyRef.current = true
    setBusy(true)
    setNotice({ kind: 'info', text: 'Tekst nalopen…' })
    try {
      const spans = await findSensitive(raw, (done, total) => {
        if (total > 1) setNotice({ kind: 'info', text: `Tekst nalopen… deel ${done + 1} van ${total}.` })
      })
      if (sourceRef.current?.value !== raw) return
      scanRef.current = { text: raw, spans }
      applyFound(raw, spans, marks)
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de tekst niet lakken.',
      })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function lakSelection() {
    if (busyRef.current) return
    const box = sourceRef.current
    const start = box && box.selectionStart !== box.selectionEnd ? box.selectionStart : selection?.start
    const end = box && box.selectionStart !== box.selectionEnd ? box.selectionEnd : selection?.end
    if (start === undefined || end === undefined || start === end) {
      setNotice({ kind: 'error', text: 'Selecteer eerst een stuk tekst.' })
      return
    }
    if (source.length > maxLength) {
      setNotice({ kind: 'error', text: `Deze tekst is te lang. Plak maximaal ${maxLengthLabel} tekens per keer.` })
      return
    }
    const next = cover([...manual, { start, end }])
    setManual(next)
    show(source, [...rangesOf(found, off), ...next])
  }
  lakRef.current = lakSelection

  /** Zet een soort vondsten uit of weer aan; het resultaat past zich aan. */
  function toggleGroup(id: GroupId) {
    if (busyRef.current) return
    const next = new Set(off)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setOff(next)
    if (source === '') return
    show(source, [...rangesOf(found, next), ...manual], false)
  }

  // De toets x lak het stuk dat in het tekstvak geselecteerd staat, ook als de
  // cursor daar nog staat. Staat er niets geselecteerd, dan typt x gewoon de
  // letter, zodat je x kunt blijven gebruiken in de tekst.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'x') return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const box = sourceRef.current
      if (!box) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target !== null && target !== box && isTyping(target)) return
      if (box.selectionStart === box.selectionEnd) return
      event.preventDefault()
      lakRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(output)
      setNotice({ kind: 'success', text: 'De gelakte tekst staat op het klembord.' })
    } catch {
      setNotice({
        kind: 'warning',
        text: 'Selecteer de gelakte tekst en kopieer die zelf. Het klembord is hier niet beschikbaar.',
      })
    }
  }

  function save() {
    downloadBlob(new Blob([output], { type: 'text/plain;charset=utf-8' }), 'gelakt.txt')
    setNotice({ kind: 'success', text: 'Download van gelakt.txt gestart.' })
  }

  const ready = source.trim() !== ''
  // Een scan zonder balken is ook een resultaat: het overzicht moet te zien zijn.
  const hasResult = output !== '' || found.length > 0
  const foundGroups = summarize(found)
  // De stap waar je nu bent volgt de inhoud: eerst een bron, dan lakken, dan
  // het resultaat. Zo staat de kop nooit op een stap waar niets te doen is.
  const step = hasResult ? 3 : ready ? 2 : 1
  const stepItems = [
    { id: 1, label: 'Tekst', open: true },
    { id: 2, label: 'Lakken', open: ready },
    { id: 3, label: 'Controleren', open: hasResult },
  ]

  return (
    <div class="stack">
      <nav class="steps" aria-label="Stappen">
        {stepItems.map((item, index) => (
          <Fragment key={item.id}>
            {index > 0 ? <span class="step-line" aria-hidden="true" /> : null}
            <button
              type="button"
              class={`step${step === item.id ? ' current' : ''}${step > item.id ? ' done' : ''}`}
              disabled={!item.open}
              aria-current={step === item.id ? 'step' : undefined}
              onClick={() => goToStep(item.id)}
            >
              <span class="step-dot" aria-hidden="true">
                {item.id}
              </span>
              {item.label}
            </button>
          </Fragment>
        ))}
      </nav>

      <section
        class="panel step-panel"
        id="stap-1"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void loadFile(event.dataTransfer?.files?.[0])
        }}
      >
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            1
          </span>
          <div>
            <h2>Tekst</h2>
            <p class="meta">Plak de tekst hieronder, of kies een tekstbestand (.txt of .md).</p>
          </div>
        </div>
        <div class="drop-line">
          <FileButton accept={accept} onFiles={(files) => void loadFile(files?.[0])}>
            Kies tekstbestand
          </FileButton>
          <p class="meta">Of zet hier een tekstbestand (.txt of .md) neer.</p>
        </div>
        <label class="field">
          Tekst
          <textarea
            ref={sourceRef}
            rows={8}
            value={source}
            disabled={busy}
            onInput={(event) => {
              setSource(event.currentTarget.value)
              resetOutput()
            }}
            onSelect={(event) => remember(event.currentTarget)}
            onKeyUp={(event) => remember(event.currentTarget)}
            onMouseUp={(event) => remember(event.currentTarget)}
          />
        </label>
        <p class="meta">Nog geen bestand gekozen. Je kunt ook alleen tekst plakken.</p>
      </section>

      <section class="panel step-panel" id="stap-2">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            2
          </span>
          <div>
            <h2>Lakken</h2>
            <p class="meta">
              De app zoekt zelf namen, e-mailadressen, telefoonnummers, BSN’s en rekeningnummers. Een extra stuk lak je
              met de selectie.
            </p>
          </div>
        </div>
        <p class="actions">
          <button
            type="button"
            class="lak-main"
            disabled={busy || !modelReady || !ready}
            onClick={() => void blackout()}
          >
            {busy ? 'Bezig…' : modelReady ? 'Automatisch persoonlijke gegevens zwart lakken' : 'Model laden…'}
          </button>
          <button
            type="button"
            class="secondary"
            disabled={busy || !ready}
            aria-keyshortcuts="x"
            title="Sneltoets: x"
            onMouseDown={(event) => event.preventDefault()}
            onClick={lakSelection}
          >
            Lak selectie
            <kbd class="lak-key">x</kbd>
          </button>
        </p>
        <p class="meta">
          {ready
            ? 'Selecteer in de tekst bij stap 1 een stuk en kies Lak selectie, of druk op x terwijl het stuk geselecteerd is.'
            : 'Plak eerst tekst of kies een bestand bij stap 1.'}
        </p>
      </section>

      <section class="panel step-panel" id="stap-3">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            3
          </span>
          <div>
            <h2>Controleren en opslaan</h2>
            <p class="meta">Loop na wat er gevonden is, lees de gelakte tekst na en kopieer hem of sla hem op.</p>
          </div>
        </div>
        {output !== '' || found.length > 0 ? (
          <>
            <FoundList groups={foundGroups} off={off} busy={busy} onToggle={toggleGroup} />
            {output !== '' ? (
              <>
                <label class="field">
                  Gelakt
                  <textarea rows={8} readOnly value={output} />
                </label>
                <p class="actions">
                  <button type="button" disabled={busy} onClick={() => void copyOutput()}>
                    Kopieer
                  </button>
                  <button type="button" class="secondary" disabled={busy} onClick={save}>
                    Sla op
                  </button>
                </p>
              </>
            ) : (
              // Alles staat op Laat staan. Het overzicht blijft dan staan, zodat
              // je een soort weer aan kunt zetten.
              <p class="meta">
                Alles staat op Laat staan, dus er valt niets te lakken. Zet een soort weer op Lakken, of lak zelf een
                stuk tekst met de selectie.
              </p>
            )}
          </>
        ) : (
          <p class="meta">
            Nog niets gelakt. Kies bij stap 2 de knop Automatisch persoonlijke gegevens zwart lakken, of lak een stuk
            tekst met de selectie.
          </p>
        )}
      </section>
      <Status notice={notice} />
    </div>
  )
}

type FoundListProps = {
  groups: GroupSummary[]
  off: ReadonlySet<GroupId>
  busy: boolean
  onToggle: (id: GroupId) => void
}

/**
 * Het overzicht van wat de app vond. Zo is de automatische lak na te lopen en
 * kun je een soort die mag blijven staan uitzetten.
 */
function FoundList({ groups, off, busy, onToggle }: FoundListProps) {
  if (groups.length === 0) {
    return (
      <div class="found">
        <h3>Gevonden</h3>
        <p class="meta">De app vond geen namen, adressen of nummers die er als persoonsgegeven uitzien.</p>
      </div>
    )
  }
  const total = groups.reduce((sum, group) => sum + group.total, 0)
  const standing = groups.reduce((sum, group) => sum + (off.has(group.id) ? group.total : 0), 0)
  return (
    <div class="found">
      <h3>
        Gevonden <span class="meta">({total} {total === 1 ? 'plek' : 'plekken'})</span>
      </h3>
      <p class="meta">
        {standing === 0
          ? 'Alles hieronder is gelakt. Zet een soort uit als die mag blijven staan.'
          : `${standing} van de ${total} ${total === 1 ? 'plek blijft' : 'plekken blijven'} staan.`}
      </p>
      <ul class="found-list">
        {groups.map((group) => (
          <li key={group.id} class={off.has(group.id) ? 'found-off' : undefined}>
            <div class="found-head">
              <strong>{group.label}</strong>
              <span class="found-count">{group.total}×</span>
              <button
                type="button"
                class="secondary found-toggle"
                disabled={busy}
                title={group.hint}
                onClick={() => onToggle(group.id)}
              >
                {off.has(group.id) ? 'Lak weer' : 'Laat staan'}
              </button>
            </div>
            <p class="found-values">
              {group.values.slice(0, 6).map((item) => (
                <code key={item.value}>
                  {item.value}
                  {item.count > 1 ? <span class="found-times"> ×{item.count}</span> : null}
                </code>
              ))}
              {group.values.length > 6 ? (
                <span class="meta">en {group.values.length - 6} meer</span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Brengt de stap in beeld, pas nadat het paneel zijn nieuwe hoogte heeft. */function goToStep(id: number) {
  requestAnimationFrame(() => {
    document.getElementById(`stap-${id}`)?.scrollIntoView({ block: 'start' })
  })
}

/** Staat de cursor in een veld waar de letter x gewoon getypt moet worden? */
function isTyping(node: HTMLElement) {
  if (node.isContentEditable) return true
  const tag = node.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}


