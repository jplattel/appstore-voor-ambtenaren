import { downloadBlob, DropZone, FileButton, Sidebar, SidebarSection, Status, usePasteFiles, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import { samplePdf } from '@shared/samplePdf'
import { useEffect, useRef, useState } from 'preact/hooks'
import './images.css'
import {
  formats,
  loadPdf,
  parseRange,
  previewPage,
  renderPages,
  zipImages,
  type Format,
  type Rendered,
} from './render'

const resolutions = [
  { dpi: 72, label: 'Scherm', hint: '72 dpi' },
  { dpi: 150, label: 'Normaal', hint: '150 dpi' },
  { dpi: 300, label: 'Print', hint: '300 dpi' },
]

const sizeFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 })

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [fileName, setFileName] = useState('document.pdf')
  const [pageCount, setPageCount] = useState(0)
  const [preview, setPreview] = useState<string | null>(null)
  const [format, setFormat] = useState<Format>('png')
  const [dpi, setDpi] = useState(150)
  const [range, setRange] = useState('')
  const [results, setResults] = useState<Rendered[]>([])
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const busyRef = useRef(false)
  const openRef = useRef<(file: File) => Promise<void>>(async () => {})
  busyRef.current = busy

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void samplePdf('voorbeeld.pdf', ['Voorbeeldpagina', 'Met twee pagina\'s']).then((file) => openRef.current(file))
      return true
    })
  }, [])

  async function openFile(file: File) {
    if (!isPdf(file)) {
      setNotice({ kind: 'error', text: `${file.name} is geen PDF.` })
      return
    }
    setBusy(true)
    setNotice(null)
    setResults([])
    setPreview(null)
    setProgress('')
    try {
      const loaded = await loadPdf(file)
      setBytes(loaded.bytes)
      setFileName(file.name)
      setPageCount(loaded.pages)
      setRange('')
      setNotice({ kind: 'info', text: `${file.name} heeft ${pagePhrase(loaded.pages)}.` })
      const image = await previewPage(loaded.bytes, 900)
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

  /* Een andere app kan deze openen en de PDF meteen meegeven. */
  useEffect(() => acceptHandoff((files) => {
    const first = files[0]
    if (first) void openRef.current(first)
  }), [])

  function reset(next: () => void) {
    next()
    setResults([])
  }

  async function makeImages() {
    if (!bytes || busy) return
    const parsed = parseRange(range, pageCount)
    if (!parsed.ok) {
      setNotice({ kind: 'error', text: parsed.error })
      return
    }
    setBusy(true)
    setResults([])
    setNotice(null)
    setProgress(`Pagina 1 van ${parsed.pages.length}…`)
    try {
      const images = await renderPages(bytes, parsed.pages, format, dpi, (done, total) => {
        setProgress(`Pagina ${Math.min(done + 1, total)} van ${total}…`)
      })
      setResults(images)
      setProgress('')
      setNotice({
        kind: 'success',
        text: `${images.length} ${images.length === 1 ? 'afbeelding' : 'afbeeldingen'} gemaakt.`,
      })
    } catch (cause) {
      setProgress('')
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de pagina\'s niet omzetten.' })
    } finally {
      setBusy(false)
    }
  }

  /* De afbeelding doorgeven aan Afbeelding bewerken, zonder eerst op te slaan. */
  async function editImage(item: Rendered) {
    const type = item.blob.type || (item.name.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png')
    const outcome = await openInApp('edit-image', [new File([item.blob], item.name, { type })])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `${item.name} is naar Afbeelding bewerken gestuurd.` })
    } else if (outcome === 'same-tab') {
      // De andere app staat nu in deze tab; een melding is niet meer te zien.
      return
    } else {
      setNotice({ kind: 'warning', text: 'Kon de afbeelding niet doorgeven. Open Afbeelding bewerken zelf en kies haar daar.' })
    }
  }

  async function saveAll() {    if (results.length === 0) return
    if (results.length === 1) {
      downloadBlob(results[0].blob, results[0].name)
      setNotice({ kind: 'success', text: `${results[0].name} opgeslagen.` })
      return
    }
    setBusy(true)
    try {
      const zip = await zipImages(results)
      const name = zipName(fileName)
      downloadBlob(zip, name)
      setNotice({ kind: 'success', text: `${name} met ${results.length} afbeeldingen opgeslagen.` })
    } catch {
      setNotice({ kind: 'error', text: 'Kon de zip niet maken.' })
    } finally {
      setBusy(false)
    }
  }

  const totalSize = results.reduce((sum, item) => sum + item.blob.size, 0)

  if (!bytes) {
    return (
      <div class="stack">
        <DropZone
          hint="Zet hier een PDF neer. Elke pagina wordt een losse afbeelding."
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
          {results.length > 0 ? (
            <section class="panel">
              <p>
                {results.length === 1 ? '1 afbeelding' : `${results.length} afbeeldingen`} · {size(totalSize)} ·{' '}
                {formatLabel(format)} op {dpi} dpi
              </p>
              <ul class="thumbs">
                {results.map((item) => (
                  <li key={item.page}>
                    <figure>
                      <img src={item.thumb} alt={`Pagina ${item.page}`} />
                      <figcaption>
                        <span>Pagina {item.page}</span>
                        <span class="meta">{size(item.blob.size)}</span>
                        <button type="button" class="secondary" onClick={() => downloadBlob(item.blob, item.name)}>
                          Opslaan
                        </button>
                        <button type="button" class="secondary" onClick={() => void editImage(item)}>
                          Bewerken
                        </button>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section class="panel">
              <p>
                {fileName} · {pagePhrase(pageCount)}
              </p>
              <div class="page-preview">
                {preview ? (
                  <img src={preview} alt="Voorbeeld van de eerste pagina" />
                ) : (
                  <p>{busy ? 'Voorbeeld maken…' : 'Geen voorbeeld.'}</p>
                )}
              </div>
              <p class="meta">Het voorbeeld is de eerste pagina. Na het omzetten zie je alle gekozen pagina's.</p>
            </section>
          )}
        </div>
        <Sidebar title="Omzetten" description="Kies het formaat, de scherpte en de pagina's.">
          <SidebarSection title="Bestand">
            <p class="meta">
              {pagePhrase(pageCount)}
            </p>
            <p class="actions">
              <FileButton accept="application/pdf,.pdf" secondary onFiles={openList}>
                Andere PDF
              </FileButton>
            </p>
          </SidebarSection>
          <SidebarSection title="Formaat">
            <div class="choices">
              {(Object.keys(formats) as Format[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  class={format === id ? undefined : 'secondary'}
                  aria-pressed={format === id}
                  disabled={busy}
                  onClick={() => reset(() => setFormat(id))}
                >
                  {formats[id].label}
                </button>
              ))}
            </div>
            <p class="meta">{formatHint(format)}</p>
          </SidebarSection>
          <SidebarSection title="Resolutie">
            <div class="choices">
              {resolutions.map((item) => (
                <button
                  key={item.dpi}
                  type="button"
                  class={dpi === item.dpi ? undefined : 'secondary'}
                  aria-pressed={dpi === item.dpi}
                  disabled={busy}
                  onClick={() => reset(() => setDpi(item.dpi))}
                >
                  {item.label} <span class="choice-hint">{item.hint}</span>
                </button>
              ))}
            </div>
          </SidebarSection>
          <SidebarSection title="Pagina's">
            <label class="field">
              Welke pagina's
              <input
                value={range}
                placeholder={`1-${pageCount} (leeg is alles)`}
                disabled={busy}
                onInput={(event) => reset(() => setRange(event.currentTarget.value))}
              />
            </label>
            <p class="actions">
              <button type="button" class="secondary" disabled={busy} onClick={() => reset(() => setRange(''))}>
                Alle pagina's
              </button>
            </p>
            <p class="meta">Gebruik bijvoorbeeld 1-3, 5 of 4.</p>
          </SidebarSection>
          <SidebarSection title="Maken">
            <p class="actions">
              <button type="button" disabled={busy} onClick={() => void makeImages()}>
                {busy ? 'Bezig…' : 'Maak afbeeldingen'}
              </button>
            </p>
            {progress ? <p class="meta">{progress}</p> : null}
          </SidebarSection>
          {results.length > 0 ? (
            <SidebarSection title="Opslaan">
              <p class="meta">
                {results.length === 1 ? '1 afbeelding' : `${results.length} afbeeldingen`} · {size(totalSize)}
              </p>
              <p class="actions">
                <button type="button" disabled={busy} onClick={() => void saveAll()}>
                  {results.length === 1 ? 'Opslaan' : 'Opslaan als zip'}
                </button>
              </p>
              <p class="meta">{results.length === 1 ? results[0].name : zipName(fileName)}</p>
            </SidebarSection>
          ) : null}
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

function formatLabel(format: Format) {
  return formats[format].label
}

function formatHint(format: Format) {
  if (format === 'png') return 'Scherp en verliesvrij, maar vaak het grootst.'
  if (format === 'jpeg') return 'Klein, met lichte kwaliteitsverlies bij scherpe lijnen.'
  return 'Klein en scherp, voor moderne browsers en programma\'s.'
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} kB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}

function zipName(fileName: string) {
  const stem = fileName.replace(/\.pdf$/i, '') || 'document'
  return `${stem}-afbeeldingen.zip`
}
