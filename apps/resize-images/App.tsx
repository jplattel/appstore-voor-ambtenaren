import {
  BatchOutputs,
  DropZone,
  previewDownload,
  Status,
  useBatchCancel,
  usePasteFiles,
  type BatchFailure,
  type BatchResult,
  type Notice,
} from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { sampleImage } from '@shared/sampleImage'
import { useEffect, useRef, useState } from 'preact/hooks'
import './resize.css'
import { detectImage, loadImage, outputFor, outputName, resizeImage, type ImageKind } from './resize'

export function App() {
  const [file, setFile] = useState<File | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [kind, setKind] = useState<ImageKind | null>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [width, setWidth] = useState(0)
  const [height, setHeight] = useState(0)
  const [ratio, setRatio] = useState(1)
  const [lock, setLock] = useState(true)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [results, setResults] = useState<BatchResult[]>([])
  const [failures, setFailures] = useState<BatchFailure[]>([])
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const cancel = useBatchCancel()
  usePasteFiles((incoming) => void loadFile(asFileList(...incoming)))

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void sampleImage('foto.jpg', 'image/jpeg', 1200, 800, (context) => {
          context.fillStyle = '#e7eef6'
          context.fillRect(0, 0, 1200, 800)
          context.fillStyle = '#154273'
          context.fillRect(80, 120, 1040, 560)
        }).then(async (file) => {
          await loadFile(asFileList(file))
          setWidth(600)
          setHeight(400)
          setRatio(1200 / 800)
          setNotice({ kind: 'info', text: 'foto.jpg is 1200 × 800. De breedte staat op 600.' })
        })
        return true
      }),
    [],
  )

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  async function loadFile(list: FileList | null) {
    const incoming = Array.from(list ?? [])
    if (incoming.length === 0) return
    const accepted = incoming.filter((item) => detectImage(item) !== null)
    const rejected = incoming.filter((item) => detectImage(item) === null)
    if (accepted.length === 0) {
      setFile(null)
      setFiles([])
      setKind(null)
      setImage(null)
      setPreviewUrl(null)
      setResults([])
      setFailures([])
      setNotice({ kind: 'error', text: `${incoming[0].name} is geen PNG, JPEG, WebP of GIF.` })
      return
    }
    const first = accepted[0]
    const detected = detectImage(first)
    setBusy(true)
    try {
      const loaded = await loadImage(first)
      setFile(first)
      setFiles(accepted)
      setKind(detected)
      setImage(loaded)
      setWidth(loaded.naturalWidth)
      setHeight(loaded.naturalHeight)
      setRatio(loaded.naturalWidth / loaded.naturalHeight || 1)
      setPreviewUrl(null)
      setResults([])
      setFailures([])
      const gif = accepted.some((item) => detectImage(item) === 'gif')
      const parts: string[] = []
      if (accepted.length > 1) {
        parts.push(`${accepted.length} afbeeldingen klaar. De eerste staat in de editor; de breedte geldt voor alle.`)
      }
      if (gif) parts.push('Een GIF wordt een stilstaand PNG van het eerste frame.')
      if (rejected.length > 0) parts.push(`Geen afbeelding: ${rejected.join(', ')}.`)
      setNotice(
        parts.length === 0
          ? null
          : { kind: gif || rejected.length > 0 ? 'warning' : 'info', text: parts.join(' ') },
      )
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de afbeelding niet lezen.',
      })
    } finally {
      setBusy(false)
    }
  }

  function changeWidth(value: number) {
    setWidth(value)
    if (lock) setHeight(Math.max(1, Math.round(value / ratio)))
    setResults([])
    setFailures([])
  }

  function changeHeight(value: number) {
    setHeight(value)
    if (lock) setWidth(Math.max(1, Math.round(value * ratio)))
    setResults([])
    setFailures([])
  }

  async function save() {
    if (files.length > 1) {
      await saveAll()
      return
    }
    if (!file || !kind || !image) return
    setBusy(true)
    setNotice(null)
    try {
      const output = outputFor(kind)
      let blob = await resizeImage(image, width, height, output.mime)
      let extension = output.extension
      if (kind === 'webp' && blob.type !== 'image/webp') {
        blob = await resizeImage(image, width, height, 'image/png')
        extension = 'png'
      }
      const name = outputName(file.name, extension, width, height)
      setPreviewUrl(previewDownload(blob, name))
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

  /* Bij meerdere foto's geldt de gekozen breedte voor alle. Met de verhouding
     aan volgt de hoogte de verhouding van elke foto apart; zonder de
     verhouding krijgt elke foto dezelfde breedte en hoogte. */
  async function saveAll() {
    cancel.begin()
    setBusy(true)
    setNotice(null)
    setResults([])
    setFailures([])
    const nextResults: BatchResult[] = []
    const nextFailures: BatchFailure[] = []
    try {
      for (const item of files) {
        if (cancel.shouldStop()) break
        const detected = detectImage(item)
        try {
          if (!detected) throw new Error('Geen PNG, JPEG, WebP of GIF.')
          const loaded = await loadImage(item)
          const output = outputFor(detected)
          const shape = loaded.naturalWidth / loaded.naturalHeight || 1
          const targetHeight = lock ? Math.max(1, Math.round(width / shape)) : height
          let blob = await resizeImage(loaded, width, targetHeight, output.mime)
          let extension = output.extension
          if (detected === 'webp' && blob.type !== 'image/webp') {
            blob = await resizeImage(loaded, width, targetHeight, 'image/png')
            extension = 'png'
          }
          nextResults.push({ name: outputName(item.name, extension, width, targetHeight), blob })
          setResults([...nextResults])
        } catch (cause) {
          nextFailures.push({
            name: item.name,
            message: cause instanceof Error ? cause.message : 'Kon de afbeelding niet opslaan.',
          })
          setFailures([...nextFailures])
        }
      }
      if (nextResults.length === 0) {
        setNotice({
          kind: cancel.shouldStop() ? 'warning' : 'error',
          text: cancel.shouldStop() ? 'Gestopt. Geen afbeelding opgeslagen.' : 'Geen afbeelding opgeslagen.',
        })
        return
      }
      const stopped = cancel.shouldStop()
      setNotice({
        kind: nextFailures.length > 0 ? 'warning' : stopped ? 'info' : 'success',
        text: `${nextResults.length} van ${files.length} afbeeldingen opgeslagen.${
          stopped
            ? ' Gestopt; de rest is niet verwerkt.'
            : nextFailures.length > 0
              ? ` Niet gelukt: ${nextFailures.map((item) => item.name).join(', ')}.`
              : ' Bewaar ze los of als één zip.'
        }`,
      })
    } finally {
      setBusy(false)
    }
  }

  const zipName = `${(file?.name ?? 'afbeeldingen').replace(/\.[^.]+$/, '') || 'afbeeldingen'}-${width}x${height}.zip`

  /* Een verkleinde foto meteen aan Afbeelding bewerken geven, om er nog iets op
     te zetten of een deel af te dekken. */
  async function editResult(result: BatchResult) {
    setNotice(null)
    try {
      const type = result.blob.type || 'image/png'
      const outcome = await openInApp('edit-image', [new File([result.blob], result.name, { type })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${result.name} is naar Afbeelding bewerken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de afbeelding niet doorgeven. Open Afbeelding bewerken zelf en kies het bestand daar.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de afbeelding niet doorgeven.' })
    }
  }

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een of meer afbeeldingen neer, of kies bestanden."
        label="Kies een of meer afbeeldingen"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        multiple
        onFiles={(list) => void loadFile(list)}
      />
      {file && image ? (
        <section class="panel">
          <p>
            {file.name} is {image.naturalWidth} × {image.naturalHeight} pixels.
            {files.length > 1 ? ` · ${files.length} afbeeldingen` : ''}
          </p>
          <div class="sizes">
            <label class="field">
              Breedte
              <input
                type="number"
                min={1}
                max={8000}
                value={width}
                onInput={(event) => changeWidth(Number(event.currentTarget.value))}
              />
            </label>
            <label class="field">
              Hoogte
              <input
                type="number"
                min={1}
                max={8000}
                value={height}
                onInput={(event) => changeHeight(Number(event.currentTarget.value))}
              />
            </label>
          </div>
          <label class="choice">
            <input
              type="checkbox"
              checked={lock}
              onChange={(event) => {
                setLock(event.currentTarget.checked)
                setResults([])
                setFailures([])
              }}
            />
            Verhouding behouden
          </label>
          {files.length > 1 ? (
            <p class="meta">
              {lock
                ? `De breedte van ${width} pixels geldt voor alle foto's. De hoogte volgt de verhouding van elke foto.`
                : `Elke foto wordt ${width} × ${height} pixels, ook als dat niet de verhouding van de foto is.`}
            </p>
          ) : null}
          <p class="actions">
            <button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? 'Bezig…' : files.length > 1 ? `Alles opslaan (${files.length})` : 'Opslaan'}
            </button>
          </p>
          <BatchOutputs
            total={files.length}
            results={results}
            failures={failures}
            busy={busy}
            zipName={zipName}
            onStop={cancel.stop}
            stopping={cancel.stopping}
            sendLabel="Bewerken"
            onSend={(result) => void editResult(result)}
          />
          {previewUrl ? <img class="preview" src={previewUrl} alt="Verkleinde afbeelding" /> : null}
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}
