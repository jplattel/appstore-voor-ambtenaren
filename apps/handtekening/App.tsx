import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  usePasteFiles,
  useUnsavedGuard,
  type Notice,
} from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import { extract, pngOf, readPhoto, type InkColor } from './ink'
import './ink.css'
import { sampleSignature } from './sample'

const colors: { id: InkColor; label: string }[] = [
  { id: 'black', label: 'Zwart' },
  { id: 'blue', label: 'Blauw' },
]

type Result = { url: string; blob: Blob; width: number; height: number; coverage: number }

const sizeFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 })

export function App() {
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [fileName, setFileName] = useState('handtekening.png')
  const [level, setLevel] = useState(40)
  const [color, setColor] = useState<InkColor>('black')
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [dirty, setDirty] = useState(false)
  const urlRef = useRef<string | null>(null)
  // Elke wijziging vraagt een nieuw beeld aan. Een ouder beeld dat later
  // binnenkomt mag het nieuwere niet overschrijven.
  const requestRef = useRef(0)
  const busyRef = useRef(false)
  const openRef = useRef<(file: File) => Promise<void>>(async () => {})
  busyRef.current = busy
  useUnsavedGuard(dirty)
  // Een schermafbeelding van een handtekening plak je net zo makkelijk als dat
  // je hem sleept.
  usePasteFiles((incoming) => {
    const first = incoming[0]
    if (first) void openFile(first)
  })

  // Elke nieuwe foto of andere instelling is werk dat verloren kan gaan.
  useEffect(() => {
    if (photo) setDirty(true)
  }, [photo, level, color])

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void sampleSignature().then((file) => openRef.current(file))
      return true
    })
  }, [])

  useEffect(() => {
    if (!photo) return
    const timer = window.setTimeout(() => {
      const request = (requestRef.current += 1)
      try {
        const cut = extract(photo, { level, color })
        void pngOf(cut.canvas).then((blob) => {
          if (requestRef.current !== request) return
          const url = URL.createObjectURL(blob)
          if (urlRef.current) URL.revokeObjectURL(urlRef.current)
          urlRef.current = url
          setResult({ url, blob, width: cut.canvas.width, height: cut.canvas.height, coverage: cut.coverage })
        })
      } catch (cause) {
        setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de foto niet verwerken.' })
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [photo, level, color])

  // De tijdelijke adressen van de voorbeelden mogen niet blijven staan.
  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    }
  }, [])

  async function openFile(file: File) {
    if (busyRef.current) return
    if (!isImage(file)) {
      setNotice({ kind: 'error', text: `${file.name} is geen afbeelding. Kies een PNG of JPEG.` })
      return
    }
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const canvas = await readPhoto(file)
      setPhoto(canvas)
      setFileName(file.name)
      setResult(null)
      setNotice({ kind: 'info', text: `${file.name} gelezen. Sleep aan de donkerte als er grijs blijft staan.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze foto niet lezen.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  openRef.current = openFile

  function openList(list: FileList | null) {
    const file = [...(list ?? [])][0]
    if (file) void openFile(file)
  }

  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': result.blob })])
      setDirty(false)
      setNotice({ kind: 'success', text: 'De handtekening staat op het klembord. Plak hem in je document.' })
    } catch {
      setNotice({ kind: 'warning', text: 'Kopiëren lukt hier niet. Sla de PNG op en voeg hem in je document.' })
    }
  }

  function save() {
    if (!result) return
    downloadBlob(result.blob, 'handtekening.png')
    setDirty(false)
    setNotice({ kind: 'success', text: 'handtekening.png opgeslagen.' })
  }

  /* De handtekening aan Afbeelding bewerken geven om hem bij te snijden of
     bij te werken, zonder eerst op te slaan. */
  async function edit() {
    if (!result) return
    setBusy(true)
    try {
      const outcome = await openInApp('edit-image', [
        new File([result.blob], 'handtekening.png', { type: 'image/png' }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: 'handtekening.png is naar Afbeelding bewerken gestuurd.' })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de handtekening niet doorgeven. Open Afbeelding bewerken zelf en kies de PNG daar.',
        })
      }
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de handtekening niet doorgeven.',
      })
    } finally {
      setBusy(false)
    }
  }

  if (!photo) {
    return (
      <div class="stack">
        <DropZone
          hint="Zet hier een foto van je handtekening neer. Een foto met je telefoon op wit papier werkt goed."
          label="Kies een foto"
          accept="image/*"
          onFiles={openList}
        />
        <Status notice={notice} />
      </div>
    )
  }

  const empty = result !== null && result.coverage < 0.0008

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <section class="panel">
            <p>
              {fileName} ·{' '}
              {result ? `${result.width} × ${result.height} px · ${size(result.blob.size)}` : busy ? 'lezen…' : ''}
            </p>
            <div class="ink-stage">
              {result ? (
                <img src={result.url} alt="Je handtekening zonder achtergrond" />
              ) : (
                <p>{busy ? 'Foto lezen…' : 'Bezig…'}</p>
              )}
            </div>
            <p class="meta">
              De ruitjes laten zien wat doorzichtig is. In Word of een PDF komt alleen de streek te staan.
            </p>
          </section>
        </div>
        <Sidebar title="Bewerken" description="Kies de kleur en hoe streng de achtergrond weggaat.">
          <SidebarSection title="Foto">
            <p class="actions">
              <FileButton accept="image/*" secondary onFiles={openList}>
                Andere foto
              </FileButton>
            </p>
            <p class="meta">
              Fotografeer de handtekening op wit papier, met gelijk licht en zonder schaduw van je hand.
            </p>
          </SidebarSection>
          <SidebarSection title="Inkt">
            <div class="choices">
              {colors.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class={color === item.id ? undefined : 'secondary'}
                  aria-pressed={color === item.id}
                  onClick={() => setColor(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </SidebarSection>
          <SidebarSection title="Donkerte">
            <label class="field">
              Alles lichter dan {level} valt weg
              <input
                type="range"
                min="10"
                max="140"
                step="2"
                value={level}
                onInput={(event) => setLevel(Number(event.currentTarget.value))}
              />
            </label>
            <p class="meta">
              Blijft er grijs papier staan, zet de drempel hoger. Vallen dunne streken weg, zet hem lager.
            </p>
            <p class="actions">
              <button type="button" class="secondary" onClick={() => setLevel(40)}>
                Terug naar 40
              </button>
            </p>
          </SidebarSection>
          <SidebarSection title="Opslaan">
            <p class="actions">
              <button type="button" disabled={!result || empty} onClick={() => void copy()}>
                Kopieer
              </button>
              <button type="button" class="secondary" disabled={!result || empty} onClick={save}>
                Sla PNG op
              </button>
            </p>
            <p class="meta">
              {empty
                ? 'Er is bijna niets donker genoeg voor inkt. Zet de drempel lager.'
                : 'handtekening.png heeft een doorzichtige achtergrond.'}
            </p>
          </SidebarSection>
          <SidebarSection title="Doorgeven">
            <p class="actions">
              <button type="button" class="secondary" disabled={!result || empty || busy} onClick={() => void edit()}>
                Bewerken
              </button>
            </p>
            <p class="meta">Opent Afbeelding bewerken met deze PNG, om hem bij te snijden of bij te werken.</p>
          </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function isImage(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} kB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}
