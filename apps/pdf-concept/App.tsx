import { downloadBlob, DropZone, Sidebar, SidebarSection, Status, usePasteFiles, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import { samplePdf } from '@shared/samplePdf'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import './concept.css'
import { renderPage } from './preview'
import {
  loadPdf,
  previewPdf,
  stampPdf,
  watermarkLabel,
  type WatermarkColor,
  type WatermarkOptions,
  type WatermarkScope,
  type WatermarkStrength,
} from './stamp'

const presets = ['CONCEPT', 'VERTROUWELIJK', 'KOPIE', 'ONTWERP']

const colors: { id: WatermarkColor; label: string }[] = [
  { id: 'red', label: 'Rood' },
  { id: 'gray', label: 'Grijs' },
]

const strengths: { id: WatermarkStrength; label: string }[] = [
  { id: 'light', label: 'Licht' },
  { id: 'normal', label: 'Normaal' },
  { id: 'strong', label: 'Sterk' },
]

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [fileName, setFileName] = useState('document.pdf')
  const [pageCount, setPageCount] = useState(0)
  const [page, setPage] = useState(0)
  const [text, setText] = useState('CONCEPT')
  const [color, setColor] = useState<WatermarkColor>('red')
  const [strength, setStrength] = useState<WatermarkStrength>('normal')
  const [scope, setScope] = useState<WatermarkScope>('all')
  const [image, setImage] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const previewId = useRef(0)
  const openRef = useRef<(file: File, extra?: string) => Promise<void>>(async () => {})
  busyRef.current = busy

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void samplePdf('brief.pdf', ['Gemeentebrief', 'Onderwerp: vergunning']).then((file) => openRef.current(file))
      return true
    })
  }, [])

  useEffect(() => {
    if (!bytes) return
    const request = ++previewId.current
    const options: WatermarkOptions = { text, color, strength, scope, pageIndex: page }
    const current = bytes
    const currentPage = page
    setPreviewing(true)
    const timer = window.setTimeout(() => {
      void pageImage(current, currentPage, options)
        .then((url) => {
          if (previewId.current !== request) return
          setImage(url)
          setNotice((state) => (state?.kind === 'error' ? null : state))
        })
        .catch((cause: unknown) => {
          if (previewId.current !== request) return
          setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het voorbeeld niet maken.' })
        })
        .finally(() => {
          if (previewId.current === request) setPreviewing(false)
        })
    }, 160)
    return () => window.clearTimeout(timer)
  }, [bytes, page, text, color, strength, scope])

  async function openFile(file: File, extra?: string) {
    setBusy(true)
    try {
      const loaded = await loadPdf(file)
      setBytes(loaded.bytes)
      setFileName(file.name)
      setPageCount(loaded.pages)
      setPage(0)
      setImage(null)
      const suffix = extra ? ` ${extra}` : ''
      setNotice({ kind: 'info', text: `${file.name} heeft ${pagePhrase(loaded.pages)}.${suffix}` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze PDF niet openen.' })
    } finally {
      setBusy(false)
    }
  }
  openRef.current = openFile

  /* Een andere app kan deze openen en de PDF meteen meegeven, bijvoorbeeld
     vanuit PDF bewerken: dan stempel je hier het woord CONCEPT erop. */
  useEffect(
    () =>
      acceptHandoff((files) => {
        const first = files[0]
        if (!first) return
        void openRef.current(first, files.length > 1 ? 'Alleen de eerste PDF is geopend.' : undefined)
      }),
    [],
  )

  function openList(list: FileList | null) {
    const files = [...(list ?? [])]
    const pdfs = files.filter(isPdf)
    if (pdfs.length === 0) {
      setNotice({ kind: 'error', text: files.length === 0 ? 'Kies een PDF.' : `${files[0].name} is geen PDF.` })
      return
    }
    const extra = pdfs.length > 1 ? 'Alleen de eerste PDF is geopend.' : undefined
    void openFile(pdfs[0], extra)
  }

  usePasteFiles((files) => {
    if (files.length > 0) openList(asFileList(...files))
  })

  async function save() {
    if (!bytes || watermarkLabel(text) === '') return
    setBusy(true)
    try {
      const stamped = await stampPdf(bytes, { text, color, strength, scope, pageIndex: page })
      const name = pdfName(fileName, '-concept')
      downloadBlob(new Blob([new Uint8Array(stamped)], { type: 'application/pdf' }), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  /* De gestempelde PDF meteen doorgeven, zonder eerst op te slaan. Zwart
     lakken haalt de namen en nummers eruit voordat de PDF de deur uit gaat. */
  async function handOff(slug: string, app: string) {
    if (!bytes || watermarkLabel(text) === '' || busyRef.current) return
    setBusy(true)
    setNotice(null)
    try {
      const stamped = await stampPdf(bytes, { text, color, strength, scope, pageIndex: page })
      const name = pdfName(fileName, '-concept')
      const outcome = await openInApp(slug, [
        new File([new Uint8Array(stamped)], name, { type: 'application/pdf' }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar ${app} gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({ kind: 'warning', text: `Kon de PDF niet doorgeven. Open ${app} zelf en kies de PDF daar.` })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet doorgeven.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="stack">
      <DropZone hint="Zet hier een PDF neer." label="Kies een PDF" accept="application/pdf,.pdf" onFiles={openList} />
      {bytes ? (
        <div class="sidebar-layout">
          <div class="sidebar-main">
            <section class="panel">
              <p>
                {fileName} · {pagePhrase(pageCount)}
              </p>
              <div class="stage">
                {image ? (
                  <img src={image} alt={`Voorbeeld van pagina ${page + 1}`} />
                ) : (
                  <p>{previewing ? 'Voorbeeld maken…' : 'Geen voorbeeld.'}</p>
                )}
              </div>
              <p class="meta">{previewing ? 'Voorbeeld bijwerken…' : 'Het voorbeeld is wat er opgeslagen wordt.'}</p>
            </section>
          </div>
          <Sidebar title="Bewerken" description="Pas de tekst, het watermerk en de pagina aan.">
            <SidebarSection title="Tekst">
              <label class="field">
                Tekst op de pagina
                <input
                  value={text}
                  maxLength={40}
                  placeholder="CONCEPT"
                  onInput={(event) => setText(event.currentTarget.value)}
                />
              </label>
              <p class="actions">
                {presets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    class={text === preset ? undefined : 'secondary'}
                    aria-pressed={text === preset}
                    onClick={() => setText(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </p>
            </SidebarSection>
            <SidebarSection title="Opmaak">
              <Choice label="Kleur">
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
              </Choice>
              <Choice label="Sterkte">
                {strengths.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    class={strength === item.id ? undefined : 'secondary'}
                    aria-pressed={strength === item.id}
                    onClick={() => setStrength(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </Choice>
            </SidebarSection>
            <SidebarSection title="Pagina">
              <Choice label="Welke pagina's">
                <button
                  type="button"
                  class={scope === 'all' ? undefined : 'secondary'}
                  aria-pressed={scope === 'all'}
                  onClick={() => setScope('all')}
                >
                  Alle pagina's
                </button>
                <button
                  type="button"
                  class={scope === 'page' ? undefined : 'secondary'}
                  aria-pressed={scope === 'page'}
                  onClick={() => setScope('page')}
                >
                  Alleen deze pagina
                </button>
              </Choice>
              <p class="pager">
                <button
                  type="button"
                  class="secondary"
                  disabled={page === 0}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Vorige
                </button>
                <span>
                  Pagina {page + 1} van {pageCount}
                </span>
                <button
                  type="button"
                  class="secondary"
                  disabled={page >= pageCount - 1}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Volgende
                </button>
              </p>
            </SidebarSection>
            <SidebarSection title="Opslaan">
              <p class="actions">
                <button type="button" disabled={busy || watermarkLabel(text) === ''} onClick={() => void save()}>
                  {busy ? 'Bezig…' : 'Opslaan'}
                </button>
              </p>
              <p class="meta">Wordt opgeslagen als {pdfName(fileName, '-concept')}.</p>
            </SidebarSection>
            <SidebarSection title="Doorgeven">
              <p class="actions">
                <button
                  type="button"
                  class="secondary"
                  disabled={busy || watermarkLabel(text) === ''}
                  onClick={() => void handOff('zwart-lakken', 'Zwart lakken')}
                >
                  Zwart lakken
                </button>
              </p>
              <p class="meta">
                Opent Zwart lakken en geeft deze PDF met de stempel meteen mee, om namen en nummers eruit te halen
                voordat hij de deur uit gaat.
              </p>
            </SidebarSection>
          </Sidebar>
        </div>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

function Choice({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="choices">
      <p class="choice-label">{label}</p>
      <p class="actions">{children}</p>
    </div>
  )
}

async function pageImage(bytes: Uint8Array, pageIndex: number, options: WatermarkOptions) {
  const stamp = watermarkLabel(options.text) !== '' && (options.scope === 'all' || options.pageIndex === pageIndex)
  if (!stamp) return renderPage(bytes, pageIndex + 1, 1000)
  const stamped = await previewPdf(bytes, pageIndex, options)
  return renderPage(stamped, 1, 1000)
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function pagePhrase(count: number) {
  return `${count} ${count === 1 ? 'pagina' : 'pagina\'s'}`
}

function pdfName(fileName: string, suffix: string) {
  const stem = fileName.replace(/\.pdf$/i, '') || 'document'
  return `${stem}${suffix}.pdf`
}
