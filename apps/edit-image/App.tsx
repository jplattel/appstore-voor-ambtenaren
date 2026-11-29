import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  useBatchCancel,
  usePasteFiles,
  useUndoKeys,
  useUnsavedGuard,
  zipFiles,
  type Notice,
} from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff, openInApp } from '@shared/handoff'
import { sampleImage } from '@shared/sampleImage'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import './edit.css'
import {
  aspect,
  defaultBlur,
  defaultInk,
  defaultThickness,
  detectImage,
  exportEdit,
  flipCrop,
  flipMarks,
  flipShapes,
  inks,
  loadImage,
  markFromPoints,
  maxSide,
  neutral,
  outputName,
  outputOf,
  paintEdit,
  previewCopy,
  previewPixels,
  shapeFromPoints,
  sizeError,
  suggestedOutput,
  turnCrop,
  turnMarks,
  turnQuarter,
  turnShapes,
  outputs,
  type Adjustments,
  type ImageKind,
  type Mark,
  type OutputId,
  type Shape,
  type ShapeKind,
} from './edit'

export function App() {
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<ImageKind | null>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null)
  const [edit, setEdit] = useState<Adjustments>(neutral(1, 1))
  const [output, setOutput] = useState<OutputId>('png')
  const [quality, setQuality] = useState(92)
  const [marks, setMarks] = useState<Mark[]>([])
  const [shapes, setShapes] = useState<Shape[]>([])
  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [tool, setTool] = useState<Tool>('blur')
  const [cropRatio, setCropRatio] = useState<number | null>(null)
  const [blurStrength, setBlurStrength] = useState(defaultBlur)
  const [ink, setInk] = useState<string>(defaultInk)
  const [thickness, setThickness] = useState(defaultThickness)
  const [label, setLabel] = useState('Tekst')
  const [batchFiles, setBatchFiles] = useState<File[]>([])
  const [batchProgress, setBatchProgress] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const undoRef = useRef<Snapshot[]>([])
  const redoRef = useRef<Snapshot[]>([])
  const stateRef = useRef<Snapshot | null>(null)
  // De stand zoals het bestand binnenkwam. Zolang de bewerking daarmee
  // overeenkomt, valt er niets te verliezen en vraagt herladen niets.
  const baselineRef = useRef<Snapshot | null>(null)
  const [, setHistoryTick] = useState(0)
  busyRef.current = busy
  stateRef.current = { edit, marks, shapes, blurStrength, thickness, ink, label, output, quality }
  const dirty = baselineRef.current !== null && !sameSnapshot(stateRef.current, baselineRef.current)
  useUndoKeys(undo, redo)
  useUnsavedGuard(dirty)
  const cancel = useBatchCancel()
  usePasteFiles((incoming) => void loadFile(asFileList(...incoming)))
  /* Een andere app kan deze openen en meteen een of meer afbeeldingen meegeven.
     De eerste komt in het werkvlak, de rest staat klaar voor het recept. */
  useEffect(
    () =>
      acceptHandoff((files) => {
        const [first, ...rest] = files
        if (!first) return
        void loadFile(asFileList(first)).then((loaded) => {
          if (loaded && rest.length > 0) setBatchFiles(rest)
        })
      }),
    [],
  )
  const selected = outputOf(output)
  const problem = image ? sizeError(edit.width, edit.height) : null
  const draftMark =
    draft && isCover(tool) ? markFromPoints({ x: draft.x1, y: draft.y1 }, { x: draft.x2, y: draft.y2 }, tool) : null
  const visibleMarks = draftMark && draftMark.w > 0 && draftMark.h > 0 ? [...marks, draftMark] : marks
  const draftShape =
    draft && !isCover(tool) && tool !== 'crop'
      ? shapeFromPoints({ x: draft.x1, y: draft.y1 }, { x: draft.x2, y: draft.y2 }, tool, ink, label.trim() || 'Tekst')
      : null
  const visibleShapes = draftShape ? [...shapes, draftShape] : shapes
  // Het sleepkader van het bijsnijden staat op het voorbeeld zelf, bovenop het
  // beeld dat er dan al bijgesneden uitziet.
  const cropOverlay = tool === 'crop' && draft ? draft : null

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !preview || problem) return
    const pixels = previewPixels(edit.width, edit.height)
    paintEdit(
      canvas,
      preview,
      edit,
      pixels.width,
      pixels.height,
      output === 'jpeg',
      visibleMarks,
      blurStrength,
      true,
      visibleShapes,
      thickness,
      cropOverlay,
    )
  }, [preview, edit, output, problem, visibleMarks, blurStrength, visibleShapes, thickness, cropOverlay])

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        const paint = (context: CanvasRenderingContext2D) => {
          context.fillStyle = '#8ecae6'
          context.fillRect(0, 0, 960, 360)
          context.fillStyle = '#7cb342'
          context.fillRect(0, 360, 960, 280)
          context.fillStyle = '#154273'
          context.fillRect(80, 180, 220, 280)
          context.fillStyle = '#f4c430'
          context.beginPath()
          context.arc(760, 120, 70, 0, Math.PI * 2)
          context.fill()
          context.fillStyle = '#1c1917'
          context.font = 'bold 72px sans-serif'
          context.fillText('FOTO', 380, 430)
        }
        void sampleImage('foto.jpg', 'image/jpeg', 960, 640, paint)
          .then(async (sample) => {
            const loaded = await loadFile(asFileList(sample))
            if (!loaded) return
            setEdit({ ...neutral(960, 640), width: 480, height: 320, contrast: 140 })
            setMarks([{ x: 360 / 960, y: 350 / 640, w: 280 / 960, h: 120 / 640, kind: 'blur' }])
            setShapes([shapeFromPoints({ x: 0.5, y: 0.36 }, { x: 0.74, y: 0.2 }, 'arrow', '#b42318', '')])
            setBlurStrength(defaultBlur)
            setNotice({
              kind: 'info',
              text: 'foto.jpg is 960 × 640. Contrast staat op 140%, de breedte op 480, FOTO is vervaagd en een pijl wijst naar de zon.',
            })
          })
          .catch((cause: unknown) => {
            setNotice({
              kind: 'error',
              text: cause instanceof Error ? cause.message : 'Kon het voorbeeld niet laden.',
            })
          })
        return true
      }),
    [],
  )

  async function loadFile(list: FileList | null) {
    const next = list?.[0]
    if (!next || busyRef.current) return false
    baselineRef.current = null
    const detected = detectImage(next)
    if (!detected) {
      setFile(null)
      setKind(null)
      setImage(null)
      setPreview(null)
      clearDrawings()
      clearHistory()
      setNotice({ kind: 'error', text: `${next.name} is geen PNG, JPEG, WebP of GIF.` })
      return false
    }
    setBusy(true)
    try {
      const loaded = await loadImage(next)
      setFile(next)
      setKind(detected)
      setImage(loaded)
      setPreview(previewCopy(loaded, loaded.naturalWidth, loaded.naturalHeight))
      setEdit(neutral(loaded.naturalWidth, loaded.naturalHeight))
      clearDrawings()
      clearHistory()
      setBlurStrength(defaultBlur)
      setOutput(suggestedOutput(detected))
      setQuality(92)
      // De pijldikte, inktkleur en tekst hieronder gelden voor de vólgende
      // vorm en tellen niet mee voor de vraag bij het sluiten; ze staan er
      // alleen omdat een Snapshot ze nu eenmaal draagt.
      baselineRef.current = {
        edit: neutral(loaded.naturalWidth, loaded.naturalHeight),
        marks: [],
        shapes: [],
        blurStrength: defaultBlur,
        thickness: defaultThickness,
        ink: defaultInk,
        label: 'Tekst',
        output: suggestedOutput(detected),
        quality: 92,
      }
      const extra = list && list.length > 1 ? ' Alleen het eerste bestand wordt gebruikt.' : ''
      setNotice(
        detected === 'gif'
          ? { kind: 'warning', text: `Een GIF wordt een stilstaand beeld van het eerste frame.${extra}` }
          : extra
            ? { kind: 'info', text: extra.trim() }
            : null,
      )
      return true
    } catch (cause) {
      setFile(null)
      setKind(null)
      setImage(null)
      setPreview(null)
      clearDrawings()
      clearHistory()
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de afbeelding niet lezen.',
      })
      return false
    } finally {
      setBusy(false)
    }
  }

  function changeWidth(value: number) {
    if (!image || !Number.isFinite(value)) return
    setEdit((current) => ({
      ...current,
      width: value,
      height: current.lock
        ? Math.max(1, Math.round(value / aspect(image.naturalWidth, image.naturalHeight, current.quarter)))
        : current.height,
    }))
  }

  function changeHeight(value: number) {
    if (!image || !Number.isFinite(value)) return
    setEdit((current) => ({
      ...current,
      height: value,
      width: current.lock
        ? Math.max(1, Math.round(value * aspect(image.naturalWidth, image.naturalHeight, current.quarter)))
        : current.width,
    }))
  }

  function turn(direction: 1 | -1) {
    remember()
    setEdit((current) => ({
      ...current,
      quarter: turnQuarter(current.quarter, direction),
      width: current.height,
      height: current.width,
      crop: turnCrop(current.crop, direction),
    }))
    setMarks((current) => turnMarks(current, direction))
    setShapes((current) => turnShapes(current, direction))
    setDraft(null)
  }

  function flip(axis: 'x' | 'y') {
    remember()
    setEdit((current) =>
      axis === 'x'
        ? { ...current, flipX: !current.flipX, crop: flipCrop(current.crop, axis) }
        : { ...current, flipY: !current.flipY, crop: flipCrop(current.crop, axis) },
    )
    setMarks((current) => flipMarks(current, axis))
    setShapes((current) => flipShapes(current, axis))
    setDraft(null)
  }

  function restore() {
    if (!image || !kind) return
    remember()
    setEdit(neutral(image.naturalWidth, image.naturalHeight))
    clearDrawings()
    setBlurStrength(defaultBlur)
    setThickness(defaultThickness)
    setInk(defaultInk)
    setLabel('Tekst')
    setOutput(suggestedOutput(kind))
    setQuality(92)
    setNotice(
      kind === 'gif' ? { kind: 'warning', text: 'Een GIF wordt een stilstaand beeld van het eerste frame.' } : null,
    )
  }

  async function save() {
    if (!file || !image || busyRef.current) return
    if (problem) {
      setNotice({ kind: 'error', text: problem })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      let blob = await exportEdit(image, edit, selected.mime, quality / 100, marks, blurStrength, shapes, thickness)
      let extension = selected.extension
      if (selected.id === 'webp' && blob.type !== 'image/webp') {
        blob = await exportEdit(image, edit, 'image/png', 1, marks, blurStrength, shapes, thickness)
        extension = 'png'
      }
      const name = outputName(file.name, extension)
      downloadBlob(blob, name)
      baselineRef.current = stateRef.current
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de afbeelding niet opslaan.',
      })
    } finally {
      setBusy(false)
    }
  }

  function clearDrawings() {
    setMarks([])
    setShapes([])
    setDraft(null)
    setTool('blur')
  }

  /* De bewerkte afbeelding aan PDF bewerken geven, die er een pagina van
     maakt. Zo voeg je een bewerkte foto of scan bij een document zonder eerst
     op te slaan en weer te kiezen. */
  async function handOffPdf() {
    if (!file || !image || busyRef.current) return
    if (problem) {
      setNotice({ kind: 'error', text: problem })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const blob = await exportEdit(image, edit, 'image/png', 1, marks, blurStrength, shapes, thickness)
      const name = outputName(file.name, 'png')
      const outcome = await openInApp('edit-pdf', [new File([blob], name, { type: 'image/png' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar PDF bewerken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de afbeelding niet doorgeven. Open PDF bewerken zelf en kies de afbeelding daar.',
        })
      }
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de afbeelding niet doorgeven.',
      })
    } finally {
      setBusy(false)
    }
  }

  /* Hetzelfde recept op meer afbeeldingen: draaien, kleur, vlakken, tekenen en
     het kader. De breedte en hoogte schalen mee met de foto, zodat een recept
     van een grote foto ook op een kleine past. */
  async function applyBatch() {
    if (!file || !image || busyRef.current || batchFiles.length === 0) return
    if (problem) {
      setNotice({ kind: 'error', text: problem })
      return
    }
    cancel.begin()
    setBusy(true)
    setNotice(null)
    const results: { name: string; blob: Blob }[] = []
    const failed: string[] = []
    try {
      for (let index = 0; index < batchFiles.length; index += 1) {
        if (cancel.shouldStop()) break
        const item = batchFiles[index]
        setBatchProgress(`Afbeelding ${index + 1} van ${batchFiles.length}…`)
        if (!detectImage(item)) {
          failed.push(item.name)
          continue
        }
        try {
          const loaded = await loadImage(item)
          const width = Math.max(
            1,
            Math.min(maxSide, Math.round((loaded.naturalWidth * edit.width) / image.naturalWidth)),
          )
          const height = Math.max(
            1,
            Math.min(maxSide, Math.round((loaded.naturalHeight * edit.height) / image.naturalHeight)),
          )
          const scaled = { ...edit, width, height }
          let blob = await exportEdit(loaded, scaled, selected.mime, quality / 100, marks, blurStrength, shapes, thickness)
          let extension = selected.extension
          if (selected.id === 'webp' && blob.type !== 'image/webp') {
            blob = await exportEdit(loaded, scaled, 'image/png', 1, marks, blurStrength, shapes, thickness)
            extension = 'png'
          }
          results.push({ name: outputName(item.name, extension), blob })
        } catch {
          failed.push(item.name)
        }
      }
      if (results.length === 0) {
        setNotice({ kind: 'error', text: 'Kon geen van de gekozen afbeeldingen bewerken.' })
        return
      }
      const stem = file.name.replace(/\.[^.]+$/, '') || 'afbeelding'
      const zipName = `${stem}-bewerkt.zip`
      downloadBlob(await zipFiles(results), zipName)
      setNotice({
        kind: failed.length ? 'warning' : 'success',
        text: `${zipName} opgeslagen, met ${results.length} ${results.length === 1 ? 'afbeelding' : 'afbeeldingen'}.${failed.length ? ` Niet gelukt: ${failed.join(', ')}.` : ''}${cancel.shouldStop() ? ' Gestopt; de rest is niet verwerkt.' : ''}`,
      })
      setBatchFiles([])
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de afbeeldingen niet bewerken.',
      })
    } finally {
      setBatchProgress('')
      setBusy(false)
    }
  }

  function remember() {
    const current = stateRef.current
    if (!current) return
    undoRef.current.push(current)
    if (undoRef.current.length > 50) undoRef.current.shift()
    redoRef.current = []
    setHistoryTick((value) => value + 1)
  }

  function apply(next: Snapshot) {
    setEdit(next.edit)
    setMarks(next.marks)
    setShapes(next.shapes)
    setBlurStrength(next.blurStrength)
    setThickness(next.thickness)
    setInk(next.ink)
    setLabel(next.label)
    setOutput(next.output)
    setQuality(next.quality)
    setDraft(null)
  }

  function undo() {
    const current = stateRef.current
    const previous = undoRef.current.pop()
    if (!current || !previous) return
    redoRef.current.push(current)
    apply(previous)
    stateRef.current = previous
    setHistoryTick((value) => value + 1)
  }

  function redo() {
    const current = stateRef.current
    const next = redoRef.current.pop()
    if (!current || !next) return
    undoRef.current.push(current)
    apply(next)
    stateRef.current = next
    setHistoryTick((value) => value + 1)
  }

  function clearHistory() {
    undoRef.current = []
    redoRef.current = []
    setHistoryTick((value) => value + 1)
  }

  function removeMark(index: number) {
    remember()
    setMarks((current) => current.filter((_, item) => item !== index))
  }

  function removeShape(index: number) {
    remember()
    setShapes((current) => current.filter((_, item) => item !== index))
  }

  function updateShapeText(index: number, text: string) {
    setShapes((current) => current.map((shape, item) => (item === index ? { ...shape, text } : shape)))
  }

  function startDrag(event: PointerEvent) {
    if (busy || problem) return
    const canvas = canvasRef.current
    if (!canvas) return
    const start = pointOf(event, canvas)
    if (!start) return
    event.preventDefault()
    dragRef.current = start
    setDraft({ x1: start.x, y1: start.y, x2: start.x, y2: start.y })
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // A pointer that is already gone can still be dragged while it stays over the photo.
    }
  }

  function moveDrag(event: PointerEvent) {
    const start = dragRef.current
    const canvas = canvasRef.current
    if (!start || !canvas) return
    const end = pointOf(event, canvas)
    if (!end) return
    if (tool === 'crop' && cropRatio) {
      const box = canvas.getBoundingClientRect()
      setDraft({ x1: start.x, y1: start.y, ...snapCorner(start, end, cropRatio, box.width, box.height) })
      return
    }
    setDraft({ x1: start.x, y1: start.y, x2: end.x, y2: end.y })
  }

  function endDrag(event: PointerEvent) {
    const start = dragRef.current
    dragRef.current = null
    const canvas = canvasRef.current
    if (tool === 'crop') {
      // Het kader blijft staan tot je op Toepassen of Annuleren kiest.
      if (!start || !canvas) {
        setDraft(null)
        return
      }
      const end = pointOf(event, canvas)
      if (!end) return
      const box = canvas.getBoundingClientRect()
      setDraft(
        cropRatio
          ? { x1: start.x, y1: start.y, ...snapCorner(start, end, cropRatio, box.width, box.height) }
          : { x1: start.x, y1: start.y, x2: end.x, y2: end.y },
      )
      return
    }
    setDraft(null)
    if (!start || !canvas) return
    const end = pointOf(event, canvas)
    if (!end) return
    const box = canvas.getBoundingClientRect()
    if (isCover(tool)) {
      const mark = markFromPoints(start, end, tool)
      if (mark.w * box.width < 6 || mark.h * box.height < 6) return
      remember()
      setMarks((current) => [...current, mark])
      return
    }
    const shape = shapeFromPoints(start, end, tool, ink, label.trim() || 'Tekst')
    const width = Math.abs(shape.x2 - shape.x1) * box.width
    const height = Math.abs(shape.y2 - shape.y1) * box.height
    if (tool === 'arrow' ? Math.hypot(width, height) < 6 : width < 6 || height < 6) return
    remember()
    setShapes((current) => [...current, shape])
  }

  function cancelDrag() {
    dragRef.current = null
    setDraft(null)
  }

  function applyCrop() {
    const box = cropBoxOf(draft)
    if (!box) return
    remember()
    setEdit((current) => {
      // Bovenop een eerder kader: het nieuwe kader valt binnen wat je nu ziet.
      const base = current.crop ?? { x: 0, y: 0, w: 1, h: 1 }
      return {
        ...current,
        crop: {
          x: base.x + box.x * base.w,
          y: base.y + box.y * base.h,
          w: box.w * base.w,
          h: box.h * base.h,
        },
        width: Math.max(1, Math.min(maxSide, Math.round(current.width * box.w))),
        height: Math.max(1, Math.min(maxSide, Math.round(current.height * box.h))),
      }
    })
    setDraft(null)
  }

  function clearCrop() {
    if (!edit.crop) return
    remember()
    setEdit((current) => {
      if (!current.crop) return current
      return {
        ...current,
        crop: null,
        width: Math.max(1, Math.min(maxSide, Math.round(current.width / current.crop.w))),
        height: Math.max(1, Math.min(maxSide, Math.round(current.height / current.crop.h))),
      }
    })
    setDraft(null)
  }

  const shown = problem ? { kind: 'error' as const, text: problem } : notice

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een afbeelding neer, of kies een bestand."
        label="Kies een afbeelding"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        onFiles={(files) => void loadFile(files)}
      />
      {file && image && preview ? (
        <div class="sidebar-layout">
          <div class="sidebar-main">
            <section class="panel">
              <p>{caption(file.name, image, edit, marks.length, shapes.length)}</p>
              <div class="stage">
                <canvas
                  ref={canvasRef}
                  class="preview"
                  aria-label="Voorbeeld. Sleep om af te dekken of te tekenen."
                  onPointerDown={startDrag}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={cancelDrag}
                />
              </div>
            </section>
          </div>
          <Sidebar title="Bewerken" description="Sleep over de foto om af te dekken of te tekenen.">
            <SidebarSection title="Geschiedenis">
              <div class="actions">
                <button
                  type="button"
                  class="secondary"
                  disabled={busy || undoRef.current.length === 0}
                  onClick={() => undo()}
                >
                  Terug
                </button>
                <button
                  type="button"
                  class="secondary"
                  disabled={busy || redoRef.current.length === 0}
                  onClick={() => redo()}
                >
                  Vooruit
                </button>
              </div>
              <p class="meta">
                Ctrl+Z gaat terug, Ctrl+Shift+Z vooruit. Draaien, spiegelen, vlakken en tekenen staan in de
                geschiedenis.
              </p>
            </SidebarSection>
            <SidebarSection title="Afdekken">
              <div class="actions" role="group" aria-label="Soort afdekking">
                <button
                  type="button"
                  aria-pressed={tool === 'blur'}
                  class={tool === 'blur' ? undefined : 'secondary'}
                  onClick={() => setTool('blur')}
                >
                  Vervagen
                </button>
                <button
                  type="button"
                  aria-pressed={tool === 'black'}
                  class={tool === 'black' ? undefined : 'secondary'}
                  onClick={() => setTool('black')}
                >
                  Zwart
                </button>
              </div>
              <p class="meta">Sleep een vlak over de foto. Draaien en spiegelen nemen het mee.</p>
              {tool === 'blur' ? (
                <Slider label="Sterkte" min={2} max={30} value={blurStrength} unit="" onChange={setBlurStrength} />
              ) : null}
              {marks.length > 0 ? (
                <>
                  <ul class="marks">
                    {marks.map((mark, index) => (
                      <li key={`${mark.kind}-${index}-${mark.x}-${mark.y}`}>
                        <span>
                          {mark.kind === 'blur' ? 'Vervagen' : 'Zwart'} {index + 1}
                        </span>
                        <button type="button" class="secondary" onClick={() => removeMark(index)}>
                          Weg
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div class="actions">
                    <button
                      type="button"
                      class="secondary"
                      onClick={() => {
                        remember()
                        setMarks([])
                      }}
                    >
                      Vlakken wissen
                    </button>
                  </div>
                </>
              ) : null}
            </SidebarSection>
            <SidebarSection title="Tekenen">
              <div class="actions" role="group" aria-label="Tekengereedschap">
                {drawTools.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={tool === item.id}
                    class={tool === item.id ? undefined : 'secondary'}
                    onClick={() => setTool(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p class="meta">Sleep over de foto voor een vorm, pijl of tekstvak.</p>
              {!isCover(tool) ? (
                <>
                  <div class="swatches" role="group" aria-label="Kleur van de tekening">
                    {inks.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        class="swatch"
                        aria-label={item.label}
                        aria-pressed={ink === item.value}
                        style={{ background: item.value }}
                        onClick={() => setInk(item.value)}
                      />
                    ))}
                  </div>
                  <Slider label="Lijndikte" min={2} max={16} value={thickness} unit="" onChange={setThickness} />
                  {tool === 'text' ? (
                    <label class="field">
                      Tekst
                      <input value={label} onInput={(event) => setLabel(event.currentTarget.value)} />
                    </label>
                  ) : null}
                </>
              ) : null}
              {shapes.length > 0 ? (
                <>
                  <ul class="marks">
                    {shapes.map((shape, index) => (
                      <li key={`${shape.kind}-${index}-${shape.x1}-${shape.y1}`}>
                        {shape.kind === 'text' ? (
                          <input
                            aria-label={`Tekst ${index + 1}`}
                            value={shape.text}
                            onInput={(event) => updateShapeText(index, event.currentTarget.value)}
                          />
                        ) : (
                          <span>
                            {shapeLabel(shape.kind)} {index + 1}
                          </span>
                        )}
                        <button type="button" class="secondary" onClick={() => removeShape(index)}>
                          Weg
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div class="actions">
                    <button
                      type="button"
                      class="secondary"
                      onClick={() => {
                        remember()
                        setShapes([])
                      }}
                    >
                      Tekeningen wissen
                    </button>
                  </div>
                </>
              ) : null}
            </SidebarSection>
            <SidebarSection title="Bijsnijden">
              <div class="actions" role="group" aria-label="Verhouding van het kader">
                {cropRatios.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={tool === 'crop' && cropRatio === item.value}
                    class={tool === 'crop' && cropRatio === item.value ? undefined : 'secondary'}
                    onClick={() => {
                      setTool('crop')
                      setCropRatio(item.value)
                      setDraft(null)
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p class="meta">
                {tool === 'crop' && draft
                  ? 'Kies Toepassen om dit deel te bewaren.'
                  : 'Sleep een kader over de foto. Met een vaste verhouding blijft het kader vierkant of breed.'}
              </p>
              <div class="actions">
                <button type="button" disabled={tool !== 'crop' || !cropBoxOf(draft)} onClick={applyCrop}>
                  Toepassen
                </button>
                <button
                  type="button"
                  class="secondary"
                  disabled={tool !== 'crop' || !draft}
                  onClick={() => setDraft(null)}
                >
                  Annuleren
                </button>
                <button type="button" class="secondary" disabled={!edit.crop} onClick={clearCrop}>
                  Hele foto
                </button>
              </div>
              {edit.crop ? (
                <p class="meta">
                  Bijgesneden: {Math.round(edit.crop.w * 100)}% breed en {Math.round(edit.crop.h * 100)}% hoog van het
                  kader.
                </p>
              ) : null}
            </SidebarSection>
            <SidebarSection title="Draaien en spiegelen">
              <div class="actions" role="group" aria-label="Draaien en spiegelen">
                <button type="button" class="secondary" disabled={busy} onClick={() => turn(-1)}>
                  Linksom
                </button>
                <button type="button" class="secondary" disabled={busy} onClick={() => turn(1)}>
                  Rechtsom
                </button>
                <button
                  type="button"
                  aria-pressed={edit.flipX}
                  class={edit.flipX ? undefined : 'secondary'}
                  disabled={busy}
                  onClick={() => flip('x')}
                >
                  Spiegel horizontaal
                </button>
                <button
                  type="button"
                  aria-pressed={edit.flipY}
                  class={edit.flipY ? undefined : 'secondary'}
                  disabled={busy}
                  onClick={() => flip('y')}
                >
                  Spiegel verticaal
                </button>
              </div>
              <Slider
                label="Rechtzetten"
                min={-45}
                max={45}
                value={edit.straighten}
                unit="°"
                onChange={(straighten) => setEdit((current) => ({ ...current, straighten }))}
              />
              {edit.straighten !== 0 ? <p class="meta">De hoeken vallen weg zodat de foto het kader vult.</p> : null}
            </SidebarSection>
            <SidebarSection title="Formaat">
              <div class="sizes">
                <label class="field">
                  Breedte
                  <input
                    type="number"
                    min={1}
                    max={8000}
                    step={1}
                    value={edit.width}
                    onInput={(event) => changeWidth(Number(event.currentTarget.value))}
                  />
                </label>
                <label class="field">
                  Hoogte
                  <input
                    type="number"
                    min={1}
                    max={8000}
                    step={1}
                    value={edit.height}
                    onInput={(event) => changeHeight(Number(event.currentTarget.value))}
                  />
                </label>
              </div>
              <label class="choice">
                <input
                  type="checkbox"
                  checked={edit.lock}
                  onChange={(event) => {
                    const lock = event.currentTarget.checked
                    setEdit((current) => {
                      if (!lock) return { ...current, lock }
                      const height = Math.max(
                        1,
                        Math.round(current.width / aspect(image.naturalWidth, image.naturalHeight, current.quarter)),
                      )
                      return { ...current, lock, height }
                    })
                  }}
                />
                Verhouding behouden
              </label>
            </SidebarSection>
            <SidebarSection title="Kleur">
              <Slider
                label="Helderheid"
                min={0}
                max={200}
                value={edit.brightness}
                unit="%"
                onChange={(brightness) => setEdit((current) => ({ ...current, brightness }))}
              />
              <Slider
                label="Contrast"
                min={0}
                max={200}
                value={edit.contrast}
                unit="%"
                onChange={(contrast) => setEdit((current) => ({ ...current, contrast }))}
              />
              <Slider
                label="Verzadiging"
                min={0}
                max={200}
                value={edit.saturation}
                unit="%"
                onChange={(saturation) => setEdit((current) => ({ ...current, saturation }))}
              />
              <div class="actions" role="group" aria-label="Kleur of zwart-wit">
                <button
                  type="button"
                  aria-pressed={!edit.grayscale}
                  class={edit.grayscale ? 'secondary' : undefined}
                  onClick={() => setEdit((current) => ({ ...current, grayscale: false }))}
                >
                  In kleur
                </button>
                <button
                  type="button"
                  aria-pressed={edit.grayscale}
                  class={edit.grayscale ? undefined : 'secondary'}
                  onClick={() => setEdit((current) => ({ ...current, grayscale: true }))}
                >
                  Zwart-wit
                </button>
              </div>
            </SidebarSection>
            <SidebarSection title="Opslaan als">
              <div class="actions" role="group" aria-label="Bestandsformaat">
                {outputs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={output === item.id}
                    class={output === item.id ? undefined : 'secondary'}
                    onClick={() => setOutput(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p class="meta">{selected.detail}</p>
              {output !== 'png' ? (
                <Slider label="Kwaliteit" min={50} max={100} value={quality} unit="%" onChange={setQuality} />
              ) : null}
              <p class="meta">Wordt opgeslagen als {outputName(file.name, selected.extension)}</p>
              <div class="actions">
                <button type="button" disabled={busy || !!problem} onClick={() => void save()}>
                  {busy ? 'Bezig…' : 'Opslaan'}
                </button>
                <button type="button" class="secondary" disabled={busy} onClick={restore}>
                  Herstel
                </button>
              </div>
            </SidebarSection>
            <SidebarSection title="Doorgeven">
              <p class="actions">
                <button type="button" class="secondary" disabled={busy || !!problem} onClick={() => void handOffPdf()}>
                  Naar PDF
                </button>
              </p>
              <p class="meta">Opent PDF bewerken en zet deze afbeelding op een pagina, zonder eerst op te slaan.</p>
            </SidebarSection>
            <SidebarSection title="Op meer afbeeldingen">
              <p class="meta">
                Dezelfde draai, kleur, vlakken, tekening en hetzelfde kader op andere foto's. Breedte en hoogte schalen
                mee met elke foto.
              </p>
              <div class="actions">
                <FileButton
                  secondary
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
                  onFiles={(files) => setBatchFiles([...(files ?? [])])}
                >
                  Kies afbeeldingen
                </FileButton>
                <button
                  type="button"
                  disabled={busy || batchFiles.length === 0 || !!problem}
                  onClick={() => void applyBatch()}
                >
                  Recept toepassen
                </button>
                {batchProgress ? (
                  <button type="button" class="secondary" disabled={cancel.stopping} onClick={cancel.stop}>
                    {cancel.stopping ? 'Stoppen…' : 'Stop'}
                  </button>
                ) : null}
              </div>
              {batchFiles.length > 0 ? (
                <p class="meta">
                  {batchFiles.length} gekozen: {batchFiles.map((item) => item.name).join(', ')}.
                </p>
              ) : null}
              {batchProgress ? <p class="meta">{batchProgress}</p> : null}
              <p class="meta">Het resultaat gaat als zip met -bewerkt in de naam.</p>
            </SidebarSection>
          </Sidebar>
        </div>
      ) : null}
      <Status notice={shown} />
    </div>
  )
}

function Slider({
  label,
  min,
  max,
  value,
  unit,
  onChange,
}: {
  label: string
  min: number
  max: number
  value: number
  unit: string
  onChange: (value: number) => void
}) {
  return (
    <label class="field">
      <span class="slider-label">
        <span>{label}</span>
        <span>
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onInput={(event) => onChange(Number(event.currentTarget.value))}
      />
    </label>
  )
}

type Tool = 'blur' | 'black' | ShapeKind | 'crop'

const cropRatios: { id: string; label: string; value: number | null }[] = [
  { id: 'free', label: 'Vrij', value: null },
  { id: 'square', label: '1:1', value: 1 },
  { id: 'four', label: '4:3', value: 4 / 3 },
  { id: 'wide', label: '16:9', value: 16 / 9 },
]

/* Het sleepkader omzetten naar een deel van het beeld. Een streepje van twee
   procent telt niet: dan was het een klik en geen sleep. */
function cropBoxOf(draft: { x1: number; y1: number; x2: number; y2: number } | null) {
  if (!draft) return null
  const x = Math.min(draft.x1, draft.x2)
  const y = Math.min(draft.y1, draft.y2)
  const w = Math.abs(draft.x2 - draft.x1)
  const h = Math.abs(draft.y2 - draft.y1)
  if (w < 0.02 || h < 0.02) return null
  return { x, y, w, h }
}

/* Met een vaste verhouding groeit het kader mee met de kant die je het verst
   sleept, in pixels gemeten zodat 1:1 ook echt vierkant is. Aan de rand van de
   foto krimpt het geheel mee in plaats van uit verhouding te raken. */
function snapCorner(
  start: { x: number; y: number },
  end: { x: number; y: number },
  ratio: number,
  boxWidth: number,
  boxHeight: number,
) {
  if (boxWidth < 1 || boxHeight < 1) return { x2: end.x, y2: end.y }
  const dx = (end.x - start.x) * boxWidth
  const dy = (end.y - start.y) * boxHeight
  const signX = dx < 0 ? -1 : 1
  const signY = dy < 0 ? -1 : 1
  let width = Math.abs(dx)
  let height = Math.abs(dy)
  if (width < 2 || height < 2) return { x2: end.x, y2: end.y }
  if (width / height > ratio) height = width / ratio
  else width = height * ratio
  const roomX = (signX > 0 ? 1 - start.x : start.x) * boxWidth
  const roomY = (signY > 0 ? 1 - start.y : start.y) * boxHeight
  if (width > roomX) {
    width = roomX
    height = width / ratio
  }
  if (height > roomY) {
    height = roomY
    width = height * ratio
  }
  return {
    x2: start.x + (signX * width) / boxWidth,
    y2: start.y + (signY * height) / boxHeight,
  }
}

type Snapshot = {
  edit: Adjustments
  marks: Mark[]
  shapes: Shape[]
  blurStrength: number
  thickness: number
  ink: string
  label: string
  output: OutputId
  quality: number
}

/* Dezelfde stand? Een kleine bewerking verandert een paar getallen; JSON is
   hier snel genoeg en scheelt een veld voor veld vergelijking die kan
   vergeten worden als er een instelling bij komt. */
/* Alleen wat in het opgeslagen bestand terechtkomt telt: de bewerking zelf, de
   vlakken en vormen (met hun eigen kleur en tekst), de sterkte van het vervagen,
   het formaat en de kwaliteit. De gekozen pijldikte, inktkleur en tekst voor de
   volgende vorm veranderen niets aan de foto en horen dus geen waarschuwing bij
   het sluiten op te leveren. */
function sameSnapshot(a: Snapshot | null, b: Snapshot | null) {
  if (a === null || b === null) return false
  const pick = (snapshot: Snapshot) =>
    JSON.stringify({
      edit: snapshot.edit,
      marks: snapshot.marks,
      shapes: snapshot.shapes,
      blurStrength: snapshot.blurStrength,
      output: snapshot.output,
      quality: snapshot.quality,
    })
  return pick(a) === pick(b)
}

const drawTools: { id: ShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rechthoek' },
  { id: 'ellipse', label: 'Cirkel' },
  { id: 'arrow', label: 'Pijl' },
  { id: 'text', label: 'Tekst' },
]

function isCover(tool: Tool): tool is 'blur' | 'black' {
  return tool === 'blur' || tool === 'black'
}

function shapeLabel(kind: ShapeKind) {
  return drawTools.find((item) => item.id === kind)?.label ?? 'Tekening'
}

function caption(name: string, image: HTMLImageElement, edit: Adjustments, markCount: number, shapeCount: number) {
  const notes = []
  if (edit.quarter) notes.push(`stand ${edit.quarter * 90}°`)
  if (edit.flipX) notes.push('horizontaal gespiegeld')
  if (edit.flipY) notes.push('verticaal gespiegeld')
  if (markCount === 1) notes.push('1 vlak afgedekt')
  if (markCount > 1) notes.push(`${markCount} vlakken afgedekt`)
  if (edit.crop) notes.push('bijgesneden')
  if (shapeCount === 1) notes.push('1 tekening')
  if (shapeCount > 1) notes.push(`${shapeCount} tekeningen`)
  const extra = notes.length ? ` (${notes.join(', ')})` : ''
  return `${name} is ${image.naturalWidth} × ${image.naturalHeight} pixels. Uitvoer is ${edit.width} × ${edit.height} pixels${extra}.`
}

function pointOf(event: { clientX: number; clientY: number }, canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect()
  if (box.width < 1 || box.height < 1) return null
  const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
  const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
  return { x, y }
}
