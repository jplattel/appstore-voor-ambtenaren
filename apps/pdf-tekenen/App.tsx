import { downloadBlob, DropZone, Sidebar, SidebarSection, Status, usePasteFiles, useUnsavedGuard, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { PageViewport } from 'pdfjs-dist'
import {
  burnStrokes,
  hitsStroke,
  markerColor,
  paintStrokes,
  penColors,
  widths,
  type Point,
  type Stroke,
} from './draw'
import { exampleDocument } from './example'
import './draw.css'
import { drawPage, frameSize, loadPdf, openDocument, type PDFDocumentProxy } from './pdf'

type Tool = 'pen' | 'marker' | 'eraser'

const widthNames = ['Dun', 'Normaal', 'Dik']

export function App() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [fileName, setFileName] = useState('document.pdf')
  const [pageCount, setPageCount] = useState(0)
  const [page, setPage] = useState(0)
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState<string>(penColors[0].value)
  const [widthIndex, setWidthIndex] = useState(1)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [dirty, setDirty] = useState(false)
  const [past, setPast] = useState<Stroke[][]>([])
  const [future, setFuture] = useState<Stroke[][]>([])
  const [docReady, setDocReady] = useState(false)
  const [shown, setShown] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const strokesRef = useRef<Stroke[]>([])
  const pastRef = useRef<Stroke[][]>([])
  const futureRef = useRef<Stroke[][]>([])
  const draftRef = useRef<Stroke | null>(null)
  const gestureRef = useRef<Stroke[] | null>(null)
  const pageRef = useRef(0)
  const toolRef = useRef<Tool>('pen')
  const colorRef = useRef<string>(penColors[0].value)
  const widthRef = useRef(1)
  const pdfRef = useRef<PDFDocumentProxy | null>(null)
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewportRef = useRef<PageViewport | null>(null)
  const viewRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const tokenRef = useRef(0)
  const paintRef = useRef<() => void>(() => {})
  const undoRef = useRef<() => void>(() => {})
  const redoRef = useRef<() => void>(() => {})
  const openRef = useRef<(file: File, sample?: Stroke[], extra?: string) => Promise<void>>(async () => {})
  busyRef.current = busy
  pageRef.current = page
  toolRef.current = tool
  colorRef.current = color
  widthRef.current = widthIndex

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      void exampleDocument().then(({ file, strokes: sample }) => openRef.current(file, sample))
      return true
    })
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      if (key === 'y' || (key === 'z' && event.shiftKey)) redoRef.current()
      else undoRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!bytes) return
    let cancelled = false
    setDocReady(false)
    setShown(false)
    const task = openDocument(bytes)
    void task.promise
      .then((pdf) => {
        if (cancelled) {
          void pdf.cleanup()
          return
        }
        pdfRef.current = pdf
        setDocReady(true)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de pagina niet tonen.' })
      })
    return () => {
      cancelled = true
      pdfRef.current = null
      pdfCanvasRef.current = null
      viewportRef.current = null
      void task.destroy()
    }
  }, [bytes])

  useEffect(() => {
    const pdf = pdfRef.current
    const stage = stageRef.current
    if (!docReady || !pdf || !stage) return
    let cancelled = false
    let lastKey = ''
    const render = () => {
      const size = frameSize(stage)
      const key = `${page}:${Math.round(size.width)}x${Math.round(size.height)}`
      if (key === lastKey) return
      lastKey = key
      const token = ++tokenRef.current
      void drawPage(pdf, page + 1, size.width, size.height)
        .then((result) => {
          if (cancelled || token !== tokenRef.current) return
          const view = viewRef.current
          if (!view) return
          view.width = result.canvas.width
          view.height = result.canvas.height
          const dpr = Math.min(window.devicePixelRatio || 1, 2)
          view.style.width = `${Math.round(result.canvas.width / dpr)}px`
          view.style.height = `${Math.round(result.canvas.height / dpr)}px`
          pdfCanvasRef.current = result.canvas
          viewportRef.current = result.viewport
          paintRef.current()
          setShown(true)
        })
        .catch((cause: unknown) => {
          if (cancelled || token !== tokenRef.current) return
          setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de pagina niet tonen.' })
        })
    }
    const observer = new ResizeObserver(() => render())
    observer.observe(stage)
    window.addEventListener('resize', render)
    render()
    return () => {
      cancelled = true
      observer.disconnect()
      window.removeEventListener('resize', render)
    }
  }, [docReady, page])

  function paint() {
    const view = viewRef.current
    const pdfCanvas = pdfCanvasRef.current
    const viewport = viewportRef.current
    if (!view || !pdfCanvas || !viewport) return
    const ctx = view.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.drawImage(pdfCanvas, 0, 0)
    const pageStrokes = strokesRef.current.filter((stroke) => stroke.page === pageRef.current)
    const draft = draftRef.current
    const visible = draft && draft.page === pageRef.current ? [...pageStrokes, draft] : pageStrokes
    paintStrokes(ctx, visible, (point) => project(viewport, point), viewport.scale)
  }
  paintRef.current = paint

  useEffect(() => {
    paintRef.current()
  }, [strokes, page, shown])

  function publish(next: Stroke[], history: Stroke[][], upcoming: Stroke[][]) {
    strokesRef.current = next
    pastRef.current = history
    futureRef.current = upcoming
    setStrokes(next)
    setPast(history)
    setFuture(upcoming)
    setDirty(true)
    paint()
  }

  function undo() {
    const history = pastRef.current
    if (history.length === 0) return
    const previous = history[history.length - 1]
    publish(previous, history.slice(0, -1), [strokesRef.current, ...futureRef.current])
  }

  function redo() {
    const upcoming = futureRef.current
    if (upcoming.length === 0) return
    const [next, ...rest] = upcoming
    if (!next) return
    publish(next, [...pastRef.current, strokesRef.current], rest)
  }
  undoRef.current = undo
  redoRef.current = redo

  function clearAll() {
    if (strokesRef.current.length === 0) return
    publish([], [...pastRef.current, strokesRef.current], [])
  }

  function remember(stroke: Stroke) {
    publish([...strokesRef.current, stroke], [...pastRef.current, strokesRef.current], [])
  }

  function eraseAt(point: Point) {
    const radius = widths.eraser[widthRef.current]
    const next = strokesRef.current.filter((stroke) => stroke.page !== pageRef.current || !hitsStroke(stroke, point, radius))
    if (next.length === strokesRef.current.length) return
    strokesRef.current = next
    paint()
  }

  function finishErase() {
    const before = gestureRef.current
    gestureRef.current = null
    if (!before || before === strokesRef.current) return
    pastRef.current = [...pastRef.current, before]
    futureRef.current = []
    setPast(pastRef.current)
    setFuture([])
    setStrokes(strokesRef.current)
  }

  function eventPoint(event: PointerEvent) {
    const canvas = viewRef.current
    const viewport = viewportRef.current
    if (!canvas || !viewport) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const x = (event.clientX - rect.left) * (canvas.width / rect.width)
    const y = (event.clientY - rect.top) * (canvas.height / rect.height)
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y) as [number, number]
    return { x: pdfX, y: pdfY }
  }

  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return
    viewRef.current?.setPointerCapture(event.pointerId)
    const point = eventPoint(event)
    if (!point) return
    event.preventDefault()
    const active = toolRef.current
    if (active === 'eraser') {
      gestureRef.current = strokesRef.current
      eraseAt(point)
      return
    }
    draftRef.current = {
      page: pageRef.current,
      tool: active,
      color: active === 'marker' ? markerColor : colorRef.current,
      width: widths[active][widthRef.current],
      points: [point],
    }
    paint()
  }

  function pointerMove(event: PointerEvent) {
    const point = eventPoint(event)
    if (!point) return
    if (toolRef.current === 'eraser') {
      if (gestureRef.current) eraseAt(point)
      return
    }
    const draft = draftRef.current
    if (!draft) return
    const last = draft.points[draft.points.length - 1]
    if (Math.hypot(point.x - last.x, point.y - last.y) < 0.7) return
    draft.points.push(point)
    paint()
  }

  function pointerUp(event: PointerEvent) {
    if (toolRef.current === 'eraser') {
      finishErase()
      return
    }
    const draft = draftRef.current
    draftRef.current = null
    if (!draft) return
    const point = eventPoint(event)
    if (point) {
      const last = draft.points[draft.points.length - 1]
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.7) draft.points.push(point)
    }
    remember(draft)
  }

  async function openFile(file: File, sample?: Stroke[], extra?: string) {
    setBusy(true)
    try {
      const loaded = await loadPdf(file)
      const next = sample ?? []
      strokesRef.current = next
      pastRef.current = []
      futureRef.current = []
      draftRef.current = null
      gestureRef.current = null
      setStrokes(next)
      setPast([])
      setFuture([])
      setDirty(false)
      setBytes(loaded.bytes)
      setFileName(file.name)
      setPageCount(loaded.pages)
      setPage(0)
      setShown(false)
      const suffix = extra ? ` ${extra}` : ''
      setNotice({ kind: 'info', text: `${file.name} heeft ${pagePhrase(loaded.pages)}.${suffix}` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze PDF niet openen.' })
    } finally {
      setBusy(false)
    }
  }
  openRef.current = openFile

  function openList(list: FileList | null) {
    const files = [...(list ?? [])]
    const pdfs = files.filter(isPdf)
    if (pdfs.length === 0) {
      setNotice({ kind: 'error', text: files.length === 0 ? 'Kies een PDF.' : `${files[0].name} is geen PDF.` })
      return
    }
    const extra = pdfs.length > 1 ? 'Alleen de eerste PDF is geopend.' : undefined
    void openFile(pdfs[0], undefined, extra)
  }

  // Je tekeningen zijn weg bij een herlaadbeurt; vraag eerst of dat de bedoeling is.
  useUnsavedGuard(strokes.length > 0 && dirty)
  usePasteFiles((files) => {
    if (files.length > 0) openList(asFileList(...files))
  })

  /* Een andere app kan deze openen en de PDF meteen meegeven. */
  useEffect(() => acceptHandoff((files) => {
    const first = files[0]
    if (first) void openRef.current(first)
  }), [])

  /* De PDF met de tekeningen erop doorgeven aan PDF verkleinen. Zonder
     tekeningen gaat het origineel mee, want dan valt er niets te bewaren. */
  async function handOff() {
    if (!bytes || busyRef.current) return
    setBusy(true)
    try {
      const out = strokesRef.current.length > 0 ? await burnStrokes(bytes, strokesRef.current) : bytes
      const name = pdfName(fileName)
      const outcome = await openInApp('pdf-verkleinen', [
        new File([new Uint8Array(out)], name, { type: 'application/pdf' }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar PDF verkleinen gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({ kind: 'warning', text: 'Kon de PDF niet doorgeven. Open PDF verkleinen zelf en kies de PDF daar.' })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet doorgeven.' })
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!bytes || strokesRef.current.length === 0) return
    setBusy(true)
    try {
      const stamped = await burnStrokes(bytes, strokesRef.current)
      const name = pdfName(fileName)
      downloadBlob(new Blob([new Uint8Array(stamped)], { type: 'application/pdf' }), name)
      setDirty(false)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet opslaan.' })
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
              <div class="stage" ref={stageRef}>
                {shown ? null : <p>Pagina laden…</p>}
                <canvas
                  ref={viewRef}
                  class={tool}
                  hidden={!shown}
                  aria-label="Pagina om op te tekenen"
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={pointerUp}
                  onPointerCancel={pointerUp}
                  onContextMenu={(event) => event.preventDefault()}
                />
              </div>
            </section>
          </div>
          <Sidebar title="Tekenen" description="Teken op de pagina en sla het resultaat op.">
            <SidebarSection title="Gereedschap">
              <Choice label="Gereedschap">
                <button
                  type="button"
                  class={tool === 'pen' ? undefined : 'secondary'}
                  aria-pressed={tool === 'pen'}
                  onClick={() => setTool('pen')}
                >
                  Pen
                </button>
                <button
                  type="button"
                  class={tool === 'marker' ? undefined : 'secondary'}
                  aria-pressed={tool === 'marker'}
                  onClick={() => setTool('marker')}
                >
                  Markeerstift
                </button>
                <button
                  type="button"
                  class={tool === 'eraser' ? undefined : 'secondary'}
                  aria-pressed={tool === 'eraser'}
                  onClick={() => setTool('eraser')}
                >
                  Gum
                </button>
              </Choice>
              {tool === 'pen' ? (
                <Choice label="Kleur">
                  {penColors.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      class={color === item.value ? undefined : 'secondary'}
                      aria-pressed={color === item.value}
                      onClick={() => setColor(item.value)}
                    >
                      {item.name}
                    </button>
                  ))}
                </Choice>
              ) : null}
              <Choice label={tool === 'eraser' ? 'Grootte' : 'Dikte'}>
                {widthNames.map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    class={widthIndex === index ? undefined : 'secondary'}
                    aria-pressed={widthIndex === index}
                    onClick={() => setWidthIndex(index)}
                  >
                    {name}
                  </button>
                ))}
              </Choice>
            </SidebarSection>
            <SidebarSection title="Pagina">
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
              <p class="meta">Je tekeningen staan per pagina. Blader om op een andere pagina te tekenen.</p>
            </SidebarSection>
            <SidebarSection title="Geschiedenis">
              <p class="actions">
                <button type="button" class="secondary" disabled={past.length === 0} onClick={undo}>
                  Ongedaan
                </button>
                <button type="button" class="secondary" disabled={future.length === 0} onClick={redo}>
                  Opnieuw
                </button>
                <button type="button" class="secondary" disabled={strokes.length === 0} onClick={clearAll}>
                  Alles wissen
                </button>
              </p>
              <p class="meta">
                Met Ctrl+Z (of ⌘Z) maak je ongedaan, met Ctrl+Y of Ctrl+Shift+Z opnieuw.
              </p>
            </SidebarSection>
            <SidebarSection title="Opslaan">
              <p class="actions">
                <button type="button" disabled={busy || strokes.length === 0} onClick={() => void save()}>
                  {busy ? 'Bezig…' : 'Opslaan'}
                </button>
              </p>
              <p class="meta">Wordt opgeslagen als {pdfName(fileName)}.</p>
            </SidebarSection>
            <SidebarSection title="Doorgeven">
              <p class="actions">
                <button type="button" class="secondary" disabled={busy} onClick={() => void handOff()}>
                  Open in PDF verkleinen
                </button>
              </p>
              <p class="meta">
                Opent die app en geeft deze PDF met de tekeningen meteen mee, zodat hij in een e-mail past.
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

function project(viewport: PageViewport, point: Point) {
  const [x, y] = viewport.convertToViewportPoint(point.x, point.y) as [number, number]
  return { x, y }
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function pagePhrase(count: number) {
  return `${count} ${count === 1 ? 'pagina' : 'pagina\'s'}`
}

function pdfName(fileName: string) {
  const stem = fileName.replace(/\.pdf$/i, '') || 'document'
  return `${stem}-getekend.pdf`
}
