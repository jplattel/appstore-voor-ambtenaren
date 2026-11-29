import { downloadBlob, DropZone, Status, useBatchCancel, usePasteFiles, type Notice } from '@shared/_components'
import { openInApp } from '@shared/handoff'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import JSZip from 'jszip'
import { useEffect, useRef, useState } from 'preact/hooks'
import { kindOf, pullImages, resultNote } from './extract'
import './images.css'
import { canPreview } from './office'
import { sampleList, type SampleKind } from './sample'

type Shown = {
  name: string
  blob: Blob
  url: string | null
  size: number
}

type Group = {
  source: string
  images: Shown[]
  note: string
}

export function App() {
  const [groups, setGroups] = useState<Group[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const busyRef = useRef(false)
  busyRef.current = busy
  const cancel = useBatchCancel()
  usePasteFiles((files) => void openFiles(asFileList(...files)))

  useEffect(() => {
    const load = (kind: SampleKind) => {
      if (busyRef.current) return false
      void sampleList(kind).then((files) => openFiles(files))
      return true
    }
    const stops = [
      setExampleFiller('pdf', () => load('pdf')),
      setExampleFiller('docx', () => load('docx')),
      setExampleFiller('pptx', () => load('pptx')),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])

  function replace(next: Group[]) {
    setGroups((current) => {
      revoke(current)
      return next
    })
  }

  /* Een uitgehaalde afbeelding meteen in Afbeelding bewerken openen, zonder
     eerst op te slaan. Alleen voor de formaten die die app kan lezen. */
  async function editImage(image: Shown) {
    if (busy) return
    setBusy(true)
    try {
      const type = image.blob.type || 'image/png'
      const outcome = await openInApp('edit-image', [new File([image.blob], image.name, { type })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${image.name} is naar Afbeelding bewerken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de afbeelding niet doorgeven. Open Afbeelding bewerken zelf en kies haar daar.',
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

  async function openFiles(list: FileList | null) {
    const files = [...(list ?? [])]
    if (files.length === 0) return
    cancel.begin()
    setBusy(true)
    setNotice(null)
    const next: Group[] = []
    const rejected: string[] = []
    try {
      for (const [index, file] of files.entries()) {
        if (cancel.shouldStop()) break
        setProgress(`Bestand ${index + 1} van ${files.length}…`)
        const kind = kindOf(file)
        if (kind === 'old') {
          rejected.push(`${file.name} is een oud formaat. Gebruik een .docx, .pptx of .pdf.`)
          continue
        }
        if (!kind) {
          rejected.push(`${file.name} is geen PDF, Word- of PowerPoint-bestand.`)
          continue
        }
        try {
          const result = await pullImages(file, kind)
          next.push({
            source: file.name,
            images: result.images.map(show),
            note: resultNote(result),
          })
        } catch (cause) {
          rejected.push(cause instanceof Error ? cause.message : `Kon ${file.name} niet openen.`)
        }
      }
      replace(next)
      const found = next.reduce((total, group) => total + group.images.length, 0)
      if (next.length === 0) {
        setNotice({ kind: 'error', text: rejected.join(' ') })
      } else if (found === 0) {
        setNotice({ kind: 'warning', text: joinNote(rejected, 'Geen afbeeldingen gevonden.') })
      } else if (rejected.length > 0) {
        setNotice({ kind: 'warning', text: rejected.join(' ') })
      }
    } finally {
      setProgress('')
      setBusy(false)
    }
  }

  async function save(images: Shown[], name: string) {
    if (images.length === 0) return
    setBusy(true)
    try {
      if (images.length === 1) {
        downloadBlob(images[0].blob, images[0].name)
        setNotice({ kind: 'success', text: `${images[0].name} opgeslagen.` })
        return
      }
      const zip = new JSZip()
      for (const image of images) zip.file(image.name, image.blob)
      downloadBlob(await zip.generateAsync({ type: 'blob' }), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen, met ${images.length} afbeeldingen.` })
    } catch {
      setNotice({ kind: 'error', text: 'Kon de afbeeldingen niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  const found = groups.reduce((total, group) => total + group.images.length, 0)

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een PDF, Word- of PowerPoint-bestand neer."
        label="Kies een bestand"
        accept=".pdf,.docx,.docm,.pptx,.pptm,application/pdf"
        multiple
        onFiles={(files) => void openFiles(files)}
      />
      {progress ? (
        <p class="actions">
          <span class="meta">{progress}</span>
          <button type="button" class="secondary" disabled={cancel.stopping} onClick={cancel.stop}>
            {cancel.stopping ? 'Stoppen…' : 'Stop'}
          </button>
        </p>
      ) : null}
      {groups.map((group, index) => (
        <section class="panel" key={`${group.source}-${index}`}>
          <p>
            {group.source}: {countLabel(group.images.length)}.
          </p>
          {group.note ? <p class="meta">{group.note}</p> : null}
          {group.images.length > 0 ? (
            <ul class="images">
              {group.images.map((image) => (
                <li key={image.name}>
                  {image.url ? <img src={image.url} alt={image.name} /> : <p class="empty">Geen voorbeeld</p>}
                  <p>
                    {image.name}
                    <span class="meta">{formatSize(image.size)}</span>
                  </p>
                  <p class="actions">
                    <button type="button" class="secondary" disabled={busy} onClick={() => void save([image], image.name)}>
                      Opslaan
                    </button>
                    {editable(image.blob.type) ? (
                      <button type="button" class="secondary" disabled={busy} onClick={() => void editImage(image)}>
                        Bewerken
                      </button>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          {group.images.length > 1 ? (
            <p class="actions">
              <button type="button" disabled={busy} onClick={() => void save(group.images, `${stem(group.source)}-afbeeldingen.zip`)}>
                {busy ? 'Bezig…' : 'Deze afbeeldingen als zip'}
              </button>
            </p>
          ) : null}
        </section>
      ))}
      {found > 1 && groups.length > 1 ? (
        <p class="actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(groups.flatMap((group) => group.images.map((image) => ({ ...image, name: `${stem(group.source)}-${image.name}` }))), 'afbeeldingen.zip')}
          >
            {busy ? 'Bezig…' : 'Alle afbeeldingen als zip'}
          </button>
        </p>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

function show(image: { name: string; type: string; bytes: Uint8Array }): Shown {
  const blob = new Blob([new Uint8Array(image.bytes)], { type: image.type })
  return {
    name: image.name,
    blob,
    url: canPreview(image.type) ? URL.createObjectURL(blob) : null,
    size: image.bytes.length,
  }
}

function revoke(groups: Group[]) {
  for (const group of groups) {
    for (const image of group.images) {
      if (image.url) URL.revokeObjectURL(image.url)
    }
  }
}

function joinNote(rejected: string[], text: string) {
  return rejected.length > 0 ? `${text} ${rejected.join(' ')}` : text
}

/* Afbeelding bewerken leest PNG, JPEG, WebP en GIF. Een BMP of SVG uit een
   Word-bestand houdt daarom alleen de knop Opslaan. */
function editable(type: string) {
  return type === 'image/png' || type === 'image/jpeg' || type === 'image/webp' || type === 'image/gif'
}

function countLabel(count: number) {
  return `${count} ${count === 1 ? 'afbeelding' : 'afbeeldingen'}`
}

function stem(name: string) {
  return name.replace(/\.[^.]+$/, '') || 'document'
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toLocaleString('nl', { maximumFractionDigits: 1 })} MB`
}
