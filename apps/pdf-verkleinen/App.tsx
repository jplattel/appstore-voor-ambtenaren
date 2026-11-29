import { downloadBlob, DropZone, FileButton, Sidebar, SidebarSection, Status, usePasteFiles, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import './shrink.css'
import { samplePdf } from './sample'
import { loadPdf, previewPdf, shrinkPdf, type Quality } from './shrink'

const qualities: { id: Quality; label: string; hint: string }[] = [
  { id: 'light', label: 'Licht', hint: 'Kleinst, 96 dpi' },
  { id: 'normal', label: 'Normaal', hint: '144 dpi' },
  { id: 'high', label: 'Hoog', hint: '200 dpi' },
]

const sizeFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 })

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [fileName, setFileName] = useState('document.pdf')
  const [pages, setPages] = useState(0)
  const [originalSize, setOriginalSize] = useState(0)
  const [preview, setPreview] = useState<string | null>(null)
  const [quality, setQuality] = useState<Quality>('normal')
  const [result, setResult] = useState<Uint8Array | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const busyRef = useRef(false)
  const openRef = useRef<(file: File) => Promise<void>>(async () => {})
  busyRef.current = busy

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void samplePdf().then((file) => openRef.current(file))
      return true
    })
  }, [])

  // Een andere app kan deze openen en de PDF meteen meegeven.
  useEffect(() => acceptHandoff((files) => {
    const first = files[0]
    if (first) void openRef.current(first)
  }), [])

  async function openFile(file: File) {
    if (!isPdf(file)) {
      setNotice({ kind: 'error', text: `${file.name} is geen PDF.` })
      return
    }
    setBusy(true)
    setNotice(null)
    setResult(null)
    setPreview(null)
    try {
      const loaded = await loadPdf(file)
      setBytes(loaded.bytes)
      setFileName(file.name)
      setPages(loaded.pages)
      setOriginalSize(file.size)
      setNotice({ kind: 'info', text: `${file.name} heeft ${pagePhrase(loaded.pages)} en is ${size(file.size)}.` })
      const image = await previewPdf(loaded.bytes, 900)
      setPreview(image)
    } catch (cause) {
      setBytes(null)
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze PDF niet openen.' })
    } finally {
      setBusy(false)
    }
  }
  openRef.current = openFile

  function openList(list: FileList | null) {
    const file = [...(list ?? [])][0]
    if (file) void openFile(file)
  }

  usePasteFiles((files) => {
    const [first] = files
    if (first) void openFile(first)
  })

  async function shrink() {
    if (!bytes || busy) return
    setBusy(true)
    setResult(null)
    setNotice(null)
    setProgress('Bezig…')
    try {
      const smaller = await shrinkPdf(bytes, quality, (page, total, percent) => {
        setProgress(`Pagina ${page} van ${total} · ${percent}%`)
      })
      setResult(smaller)
      setProgress('')
      const word = smaller.byteLength < originalSize ? 'kleiner' : 'niet kleiner'
      setNotice({
        kind: smaller.byteLength < originalSize ? 'success' : 'warning',
        text: `Klaar: ${size(originalSize)} naar ${size(smaller.byteLength)}. Het resultaat is ${word} dan het origineel.`,
      })
    } catch (cause) {
      setProgress('')
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze PDF niet verkleinen.' })
    } finally {
      setBusy(false)
    }
  }

  function changeQuality(next: Quality) {
    setQuality(next)
    setResult(null)
  }

  function save() {
    if (!result) return
    const name = outputName(fileName)
    downloadBlob(new Blob([new Uint8Array(result)], { type: 'application/pdf' }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.` })
  }

  /* Doorgeven aan PDF naar afbeeldingen: het verkleinde bestand als dat er is,
     anders het origineel. Zo kun je na het verkleinen meteen de pagina's als
     afbeeldingen gebruiken. */
  async function handOff() {
    if (!bytes || busy) return
    setBusy(true)
    try {
      const out = result ?? bytes
      const name = result ? outputName(fileName) : fileName
      const outcome = await openInApp('pdf-naar-afbeelding', [
        new File([new Uint8Array(out)], name, { type: 'application/pdf' }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar PDF naar afbeeldingen gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de PDF niet doorgeven. Open PDF naar afbeeldingen zelf en kies de PDF daar.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet doorgeven.' })
    } finally {
      setBusy(false)
    }
  }

  if (!bytes) {
    return (
      <div class="stack">
        <DropZone
          hint="Zet hier een PDF neer die te groot is voor een e-mail of een uploadveld."
          label="Kies een PDF"
          accept="application/pdf,.pdf"
          onFiles={openList}
        />
        <Status notice={notice} />
      </div>
    )
  }

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <section class="panel">
            <p>
              {fileName} · {pagePhrase(pages)} · {size(originalSize)}
            </p>
            <div class="page-preview">
              {preview ? (
                <img src={preview} alt="Voorbeeld van de eerste pagina" />
              ) : (
                <p>{busy ? 'Voorbeeld maken…' : 'Geen voorbeeld.'}</p>
              )}
            </div>
            <p class="meta">Het voorbeeld is de eerste pagina. De rest wordt ook omgezet.</p>
          </section>
        </div>
        <Sidebar title="Verkleinen" description="Elke pagina wordt een afbeelding in de nieuwe PDF.">
          <SidebarSection title="Bestand">
            <p class="meta">
              {pagePhrase(pages)} · {size(originalSize)}
            </p>
            <p class="actions">
              <FileButton accept="application/pdf,.pdf" secondary onFiles={openList}>
                Andere PDF
              </FileButton>
            </p>
          </SidebarSection>
          <SidebarSection title="Kwaliteit">
            <div class="choices">
              {qualities.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class={quality === item.id ? undefined : 'secondary'}
                  aria-pressed={quality === item.id}
                  disabled={busy}
                  onClick={() => changeQuality(item.id)}
                >
                  {item.label} <span class="choice-hint">{item.hint}</span>
                </button>
              ))}
            </div>
          </SidebarSection>
          <SidebarSection title="Omzetten">
            <p class="actions">
              <button type="button" disabled={busy} onClick={() => void shrink()}>
                {busy ? 'Bezig…' : 'Verkleinen'}
              </button>
            </p>
            {progress ? <p class="meta">{progress}</p> : null}
            <p class="meta">Kies Licht als het resultaat nog te groot is.</p>
          </SidebarSection>
            {result ? (
              <SidebarSection title="Resultaat">
                <p class="result-size">
                  {size(result.byteLength)} <span class="meta">was {size(originalSize)}</span>
                </p>
                <p class="actions">
                  <button type="button" onClick={save}>
                    Opslaan
                  </button>
                </p>
                <p class="meta">Wordt opgeslagen als {outputName(fileName)}.</p>
              </SidebarSection>
            ) : null}
            <SidebarSection title="Doorgeven">
              <p class="actions">
                <button type="button" class="secondary" disabled={busy} onClick={() => void handOff()}>
                  Naar afbeeldingen
                </button>
              </p>
              <p class="meta">
                Geeft {result ? 'het verkleinde bestand' : 'deze PDF'} mee aan PDF naar afbeeldingen, zonder eerst op te
                slaan.
              </p>
            </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function pagePhrase(count: number) {
  return `${count} ${count === 1 ? 'pagina' : 'pagina\'s'}`
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} kB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}

function outputName(fileName: string) {
  const stem = fileName.replace(/\.pdf$/i, '') || 'document'
  return `${stem}-kleiner.pdf`
}
