import { downloadBlob, FileButton, Status, useModelReady, usePasteFiles, useUndoKeys, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff } from '@shared/handoff'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { findSensitive, preload } from '../verberg-gegevens/guard'
import type { Span } from '../verberg-gegevens/rampart/types'
import { redactDocx } from './docx'
import { exampleDocx, examplePdf } from './example'
import { rangesOf, summarize, type GroupId, type GroupSummary } from './findings'
import { cover, paint, type Range } from './paint'
import { redactPdf } from './pdf'
import { readSource, type LoadedFile } from './read'
import './lak.css'

/* De tekst wordt in stukken van het modelformaat gescand, dus een lang verslag
   kan best. Honderdduizend tekens is ongeveer twintig pagina's: ruim genoeg
   voor een dossier, en met de voortgang per deel blijft het zichtbaar dat de
   app werkt. */
const maxLength = 100_000
const maxLengthLabel = maxLength.toLocaleString('nl-NL')
const example = 'Mail jan.jansen@example.com, BSN 123456782.'
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const accept = '.pdf,.docx,.docm,.txt,.md,application/pdf,text/plain'

type BoundFile = Extract<LoadedFile, { kind: 'docx' | 'pdf' }>

export function App() {
  const sourceRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<BoundFile | null>(null)
  const loadRef = useRef<(file: File | undefined) => Promise<void>>(async () => {})
  const lakRef = useRef<() => void>(() => {})
  // Het model nalopen is het trage deel. Dezelfde tekst hoeft niet twee keer.
  const scanRef = useRef<{ text: string; spans: Span[] } | null>(null)
  const [source, setSource] = useState('')
  const [file, setFile] = useState<BoundFile | null>(null)
  const [selection, setSelection] = useState<Range | null>(null)
  // Wat het model vond, met de soort erbij, zodat je het kunt nalopen.
  const [found, setFound] = useState<Span[]>([])
  // Soorten die je hebt uitgezet: die blijven staan.
  const [off, setOff] = useState<Set<GroupId>>(new Set())
  const [manual, setManual] = useState<Range[]>([])
  // Elke zelfgetrokken lak is een stap. Zonder deze twee stapels is een stuk
  // dat je per ongeluk lakte niet meer terug te halen: de selectie is dan weg
  // en dezelfde plek opnieuw vinden is gepriegel.
  const [marksPast, setMarksPast] = useState<Range[][]>([])
  const [marksFuture, setMarksFuture] = useState<Range[][]>([])
  const manualRef = useRef<Range[]>([])
  const [applied, setApplied] = useState<Range[]>([])
  const [output, setOutput] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  fileRef.current = file
  manualRef.current = manual
  const modelReady = useModelReady(preload)
  // Een PDF of Word-bestand uit het klembord komt net zo binnen als een
  // gesleept bestand. Tekst plakken blijft gewoon in het tekstvak.
  usePasteFiles((files) => {
    const [first] = files
    if (first) void loadRef.current(first)
  })

  useEffect(() => {
    const stops = [
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        setSource(example)
        setFile(null)
        resetOutput()
        setNotice({
          kind: 'info',
          text: 'Het voorbeeld staat in het tekstvak. Kies bij stap 2 de knop Automatisch persoonlijke gegevens zwart lakken.',
        })
        return true
      }),
      setExampleFiller('docx', () => {
        if (busyRef.current) return false
        void exampleDocx().then((sample) => loadRef.current(sample))
        return true
      }),
      setExampleFiller('pdf', () => {
        if (busyRef.current) return false
        void examplePdf().then((sample) => loadRef.current(sample))
        return true
      }),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])

  /* Een andere app kan deze openen en een document meegeven, bijvoorbeeld een
     PDF uit PDF bewerken. Het komt in stap 1 te staan, net als een zelf
     gekozen bestand, en daarna lak je het zoals altijd. */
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
    manualRef.current = []
    setMarksPast([])
    setMarksFuture([])
    setSelection(null)
    setApplied([])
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
      setApplied([])
      setOutput('')
      setNotice({ kind: 'info', text: 'Niets gelakt: alle soorten staan op Laat staan.' })
      return
    }
    setApplied(merged)
    setOutput(painted.text)
    const count = painted.count
    setNotice({
      kind: 'success',
      text: `${count} ${count === 1 ? 'plek' : 'plekken'} gelakt. Die tekst staat niet meer in het resultaat.`,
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
      setApplied([])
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
      setFile(loaded.kind === 'text' ? null : loaded)
      resetOutput()
      setNotice({
        kind: 'success',
        text:
          loaded.kind === 'text'
            ? `${next.name} staat in het vak.`
            : `${next.name} staat in het vak. Kies bij stap 2 de knop Automatisch persoonlijke gegevens zwart lakken.`,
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
      setNotice({ kind: 'error', text: file ? 'Dit bestand heeft geen tekst.' : 'Plak eerst een tekst.' })
      return
    }
    if (!file && source.length > maxLength) {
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

  /**
   * Een nieuwe stand van de zelfgetrokken lakken, met de stapel erachter.
   * `jump` is alleen waar bij een nieuwe lak: bij terug- en vooruitzetten wil
   * je blijven waar je staat.
   */
  function publishMarks(next: Range[], past: Range[][], future: Range[][], jump: boolean) {
    manualRef.current = next
    setManual(next)
    setMarksPast(past)
    setMarksFuture(future)
    show(sourceRef.current?.value ?? source, [...rangesOf(found, off), ...next], jump)
  }

  function undoMarks() {
    const past = marksPast
    if (past.length === 0) return
    const previous = past[past.length - 1] ?? []
    publishMarks(previous, past.slice(0, -1), [manualRef.current, ...marksFuture], false)
    setNotice({
      kind: 'info',
      text: previous.length === 0 ? 'De laatste lak is teruggedraaid.' : `Terug naar ${previous.length} zelfgetrokken lakken.`,
    })
  }

  function redoMarks() {
    const future = marksFuture
    if (future.length === 0) return
    const [next, ...rest] = future
    publishMarks(next ?? [], [...marksPast, manualRef.current], rest, false)
    setNotice({ kind: 'info', text: 'De lak is teruggezet.' })
  }

  // In dit veld begint het lakken: de selectie staat er, dus de cursor ook.
  // Alleen zolang er een stap terug te zetten is, pakt de app de toetsen daar
  // over; anders houdt het veld zijn eigen undo van het typen.
  useUndoKeys(undoMarks, redoMarks, { inFields: marksPast.length > 0 || marksFuture.length > 0 })

  function lakSelection() {
    if (busyRef.current) return
    const box = sourceRef.current
    const start = box && box.selectionStart !== box.selectionEnd ? box.selectionStart : selection?.start
    const end = box && box.selectionStart !== box.selectionEnd ? box.selectionEnd : selection?.end
    if (start === undefined || end === undefined || start === end) {
      setNotice({ kind: 'error', text: 'Selecteer eerst een stuk tekst.' })
      return
    }
    if (!file && source.length > maxLength) {
      setNotice({ kind: 'error', text: `Deze tekst is te lang. Plak maximaal ${maxLengthLabel} tekens per keer.` })
      return
    }
    const next = cover([...manual, { start, end }])
    // Een selectie die al binnen een bestaande lak valt verandert niets; die
    // hoort geen stap in de geschiedenis te worden.
    if (sameRanges(next, manual)) return
    publishMarks(next, [...marksPast, manual], [], true)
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

  async function save() {
    if (!file) {
      downloadBlob(new Blob([output], { type: 'text/plain;charset=utf-8' }), 'gelakt.txt')
      setNotice({ kind: 'success', text: 'gelakt.txt opgeslagen.' })
      return
    }
    const current = file
    const ranges = applied
    busyRef.current = true
    setBusy(true)
    try {
      if (current.kind === 'docx') {
        const bytes = await redactDocx(current.source, ranges)
        const saved = downloadName(current.name, 'docx')
        downloadBlob(new Blob([new Uint8Array(bytes)], { type: docxType }), saved)
        setNotice({ kind: 'success', text: `${saved} opgeslagen. De gelakte tekst is vervangen door balken.` })
        return
      }
      const bytes = await redactPdf(current.source, ranges, (page, pages) => {
        setNotice({ kind: 'info', text: `Pagina ${page} van ${pages} vastleggen…` })
      })
      const saved = downloadName(current.name, 'pdf')
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), saved)
      setNotice({ kind: 'success', text: `${saved} opgeslagen. De gelakte tekst staat niet meer in de pagina.` })
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon het bestand niet opslaan.',
      })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const ready = source.trim() !== ''
  // Een scan zonder balken is ook een resultaat: het overzicht moet te zien zijn.
  const hasResult = output !== '' || found.length > 0
  const foundGroups = summarize(found)
  // De stap waar je nu bent volgt de inhoud: eerst een bron, dan lakken, dan
  // het resultaat. Zo staat de kop nooit op een stap waar niets te doen is.
  const step = hasResult ? 3 : ready ? 2 : 1
  const stepItems = [
    { id: 1, label: 'Bestand of tekst', open: true },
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
            <h2>Bestand of tekst</h2>
            <p class="meta">Kies een bestand, of plak de tekst hieronder.</p>
          </div>
        </div>
        <div class="drop-line">
          <FileButton accept={accept} onFiles={(files) => void loadFile(files?.[0])}>
            Kies PDF of Word
          </FileButton>
          <p class="meta">Of zet hier een PDF of Word-bestand neer. Een scan wordt niet gelezen.</p>
        </div>
        <label class="field">
          Tekst
          <textarea
            ref={sourceRef}
            rows={8}
            value={source}
            disabled={busy}
            onInput={(event) => {
              const value = event.currentTarget.value
              setSource(value)
              if (fileRef.current && value !== fileRef.current.text) {
                setFile(null)
                setNotice({ kind: 'info', text: 'De tekst is aangepast. Opslaan geeft dan een tekstbestand.' })
              }
              resetOutput()
            }}
            onSelect={(event) => remember(event.currentTarget)}
            onKeyUp={(event) => remember(event.currentTarget)}
            onMouseUp={(event) => remember(event.currentTarget)}
          />
        </label>
        <p class="meta">{fileHint(file)}</p>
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
          <button
            type="button"
            class="secondary"
            disabled={busy || marksPast.length === 0}
            aria-keyshortcuts="Control+Z"
            title="Zet de laatste lak terug (Ctrl+Z)"
            onClick={undoMarks}
          >
            Terug
          </button>
          <button
            type="button"
            class="secondary"
            disabled={busy || marksFuture.length === 0}
            aria-keyshortcuts="Control+Shift+Z"
            title="Zet de lak weer (Ctrl+Shift+Z)"
            onClick={redoMarks}
          >
            Vooruit
          </button>
        </p>
        <p class="meta">
          {ready
            ? 'Selecteer in de tekst bij stap 1 een stuk en kies Lak selectie, of druk op x terwijl het stuk geselecteerd is. Met Ctrl+Z haal je de laatste lak terug.'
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
                  <button type="button" class="secondary" disabled={busy} onClick={() => void save()}>
                    {file?.kind === 'pdf' ? 'Sla PDF op' : file?.kind === 'docx' ? 'Sla Word op' : 'Sla op'}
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

/** Twee standen van de zelfgetrokken lakken zijn gelijk als elke plek gelijk is. */
function sameRanges(left: Range[], right: Range[]) {
  if (left.length !== right.length) return false
  return left.every((range, index) => range.start === right[index]?.start && range.end === right[index]?.end)
}

function fileHint(file: BoundFile | null) {
  if (!file) return 'Nog geen bestand gekozen. Je kunt ook alleen tekst plakken.'
  if (file.kind === 'pdf') return `${file.name}. Opslaan geeft een PDF. Een pagina met een balk wordt een afbeelding.`
  return `${file.name}. Opslaan geeft een Word-bestand waarin de gelakte tekst is vervangen.`
}

function downloadName(name: string, extension: string) {
  const stem = name.replace(/\.[^.]+$/, '')
  return `${stem}-gelakt.${extension}`
}
