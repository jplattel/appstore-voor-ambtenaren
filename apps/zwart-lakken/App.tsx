import { downloadBlob, FileButton, Status, useModelReady, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { findSensitive, preload } from '../verberg-gegevens/guard'
import { redactDocx } from './docx'
import { exampleDocx, examplePdf } from './example'
import { cover, paint, type Range } from './paint'
import { redactPdf } from './pdf'
import { readSource, type LoadedFile } from './read'
import './lak.css'

const maxLength = 12000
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
  const scanRef = useRef<{ text: string; spans: Range[] } | null>(null)
  const [source, setSource] = useState('')
  const [file, setFile] = useState<BoundFile | null>(null)
  const [selection, setSelection] = useState<Range | null>(null)
  const [auto, setAuto] = useState<Range[]>([])
  const [manual, setManual] = useState<Range[]>([])
  const [applied, setApplied] = useState<Range[]>([])
  const [output, setOutput] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  fileRef.current = file
  const modelReady = useModelReady(preload)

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

  function resetOutput() {
    setAuto([])
    setManual([])
    setSelection(null)
    setApplied([])
    setOutput('')
  }

  function remember(box: HTMLTextAreaElement) {
    if (box.selectionStart === box.selectionEnd) return
    setSelection({ start: box.selectionStart, end: box.selectionEnd })
  }

  function show(raw: string, ranges: Range[]) {
    const merged = cover(ranges)
    const painted = paint(raw, merged)
    if (painted.count === 0) {
      setApplied([])
      setOutput('')
      setNotice({ kind: 'info', text: 'Niets gelakt. Selecteer zelf een stuk, of lees de tekst nog na.' })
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
    goToStep(3)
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
      setNotice({ kind: 'error', text: 'Deze tekst is te lang. Plak maximaal 12.000 tekens per keer.' })
      return
    }
    const raw = source
    const marks = manual
    const cached = scanRef.current
    if (cached?.text === raw) {
      setAuto(cached.spans)
      show(raw, [...cached.spans, ...marks])
      return
    }
    busyRef.current = true
    setBusy(true)
    setNotice({ kind: 'info', text: 'Tekst nalopen…' })
    try {
      const found = (await findSensitive(raw, (done, total) => {
        if (total > 1) setNotice({ kind: 'info', text: `Tekst nalopen… deel ${done + 1} van ${total}.` })
      })).map((span) => ({ start: span.start, end: span.end }))
      if (sourceRef.current?.value !== raw) return
      scanRef.current = { text: raw, spans: found }
      setAuto(found)
      show(raw, [...found, ...marks])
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
    if (!file && source.length > maxLength) {
      setNotice({ kind: 'error', text: 'Deze tekst is te lang. Plak maximaal 12.000 tekens per keer.' })
      return
    }
    const next = cover([...manual, { start, end }])
    setManual(next)
    show(source, [...auto, ...next])
  }
  lakRef.current = lakSelection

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
  const hasResult = output !== ''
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
            <p class="meta">Lees de gelakte tekst na en kopieer hem of sla hem op.</p>
          </div>
        </div>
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

/** Brengt de stap in beeld, pas nadat het paneel zijn nieuwe hoogte heeft. */
function goToStep(id: number) {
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

function fileHint(file: BoundFile | null) {
  if (!file) return 'Nog geen bestand gekozen. Je kunt ook alleen tekst plakken.'
  if (file.kind === 'pdf') return `${file.name}. Opslaan geeft een PDF. Een pagina met een balk wordt een afbeelding.`
  return `${file.name}. Opslaan geeft een Word-bestand waarin de gelakte tekst is vervangen.`
}

function downloadName(name: string, extension: string) {
  const stem = name.replace(/\.[^.]+$/, '')
  return `${stem}-gelakt.${extension}`
}
