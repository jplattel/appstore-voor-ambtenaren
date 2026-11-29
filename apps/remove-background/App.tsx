import {
  BatchOutputs,
  DropZone,
  previewDownload,
  Status,
  useBatchCancel,
  useModelReady,
  usePasteFiles,
  type BatchFailure,
  type BatchResult,
  type Notice,
} from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { sampleImage } from '@shared/sampleImage'
import { useEffect, useRef, useState } from 'preact/hooks'
import './remove.css'
import { detectImage, pngName, preload, removeBackground } from './remove'

export function App() {
  const [file, setFile] = useState<File | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [results, setResults] = useState<BatchResult[]>([])
  const [failures, setFailures] = useState<BatchFailure[]>([])
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const modelReady = useModelReady(preload)
  const cancel = useBatchCancel()
  usePasteFiles((incoming) => loadFile(asFileList(...incoming)))

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void sampleImage('foto.jpg', 'image/jpeg', 320, 240, (context) => {
          context.fillStyle = '#f4f7fb'
          context.fillRect(0, 0, 320, 240)
          context.fillStyle = '#154273'
          context.beginPath()
          context.arc(160, 120, 70, 0, Math.PI * 2)
          context.fill()
        }).then((file) => {
          loadFile(asFileList(file))
          setNotice({ kind: 'info', text: 'foto.jpg staat klaar. Kies Verwijder de achtergrond en sla op.' })
        }).catch((cause: unknown) => {
          setNotice({
            kind: 'error',
            text: cause instanceof Error ? cause.message : 'Kon het voorbeeld niet laden.',
          })
        })
        return true
      }),
    [],
  )

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl)
    }
  }, [sourceUrl])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  function loadFile(list: FileList | null) {
    const incoming = Array.from(list ?? [])
    if (incoming.length === 0) return
    const accepted = incoming.filter((item) => detectImage(item) !== null)
    const rejected = incoming.filter((item) => detectImage(item) === null)
    const first = accepted[0]
    if (!first) {
      setFile(null)
      setFiles([])
      setSourceUrl(null)
      setPreviewUrl(null)
      setResults([])
      setFailures([])
      setNotice({ kind: 'error', text: `${incoming[0].name} is geen PNG, JPEG, WebP of GIF.` })
      return
    }
    setFile(first)
    setFiles(accepted)
    setSourceUrl(URL.createObjectURL(first))
    setPreviewUrl(null)
    setResults([])
    setFailures([])
    const gif = accepted.some((item) => item.type === 'image/gif' || item.name.toLowerCase().endsWith('.gif'))
    const parts: string[] = []
    if (accepted.length > 1) parts.push(`${accepted.length} foto's klaar. De eerste staat als voorbeeld.`)
    if (gif) parts.push('Van een GIF wordt alleen het eerste frame gebruikt.')
    if (rejected.length > 0) parts.push(`Geen foto: ${rejected.join(', ')}.`)
    setNotice(
      parts.length === 0
        ? null
        : { kind: gif || rejected.length > 0 ? 'warning' : 'info', text: parts.join(' ') },
    )
  }

  async function run() {
    if (files.length === 0) return
    cancel.begin()
    setBusy(true)
    setResults([])
    setFailures([])
    setNotice({
      kind: 'info',
      text:
        files.length > 1
          ? `Achtergrond verwijderen… ${files.length} foto's, één voor één. De eerste keer duurt langer.`
          : 'Achtergrond verwijderen… De eerste keer duurt langer.',
    })
    const nextResults: BatchResult[] = []
    const nextFailures: BatchFailure[] = []
    try {
      for (const item of files) {
        if (cancel.shouldStop()) break
        try {
          const blob = await removeBackground(item)
          nextResults.push({ name: pngName(item.name), blob })
          setResults([...nextResults])
        } catch (cause) {
          nextFailures.push({
            name: item.name,
            message: cause instanceof Error ? cause.message : 'Kon de achtergrond niet verwijderen.',
          })
          setFailures([...nextFailures])
        }
      }
      if (files.length === 1 && nextResults.length === 1) {
        setPreviewUrl(previewDownload(nextResults[0].blob, nextResults[0].name))
        setNotice({ kind: 'success', text: `${nextResults[0].name} opgeslagen.` })
        return
      }
      if (nextResults.length === 0) {
        setPreviewUrl(null)
        setNotice({
          kind: cancel.shouldStop() ? 'warning' : 'error',
          text: cancel.shouldStop() ? 'Gestopt. Geen foto verwerkt.' : 'Geen foto verwerkt.',
        })
        return
      }
      const stopped = cancel.shouldStop()
      setNotice({
        kind: nextFailures.length > 0 ? 'warning' : stopped ? 'info' : 'success',
        text: `${nextResults.length} van ${files.length} foto's verwerkt.${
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

  const name = file ? pngName(file.name) : ''
  const zipName = `${(file?.name ?? 'fotos').replace(/\.[^.]+$/, '') || 'fotos'}-zonder-achtergrond.zip`

  /* De foto zonder achtergrond meteen aan Afbeelding bewerken geven, om er een
     andere achtergrond achter te zetten of een tekst bij te plaatsen. */
  async function editResult(result: BatchResult) {
    setNotice(null)
    try {
      const outcome = await openInApp('edit-image', [new File([result.blob], result.name, { type: 'image/png' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${result.name} is naar Afbeelding bewerken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon de foto niet doorgeven. Open Afbeelding bewerken zelf en kies het bestand daar.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de foto niet doorgeven.' })
    }
  }

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een of meer foto's neer, of kies bestanden."
        label="Kies een of meer foto's"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        multiple
        onFiles={loadFile}
      />
      {file ? (
        <section class="panel">
          <p>
            {file.name}
            {files.length > 1 ? ` · ${files.length} foto's` : ''}
          </p>
          <p class="meta">
            {files.length > 1 ? 'Elke foto wordt een PNG.' : `Wordt opgeslagen als ${name}`}
          </p>
          <button type="button" disabled={busy || !modelReady} onClick={() => void run()}>
            {busy
              ? 'Bezig…'
              : modelReady
                ? files.length > 1
                  ? `Verwijder de achtergrond (${files.length})`
                  : 'Verwijder de achtergrond en sla op'
                : 'Model laden…'}
          </button>
          {modelReady ? null : (
            <p class="meta">
              Het model wordt eenmalig klaargezet. Dat duurt even; daarna werkt dit bestand zonder internet.
            </p>
          )}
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
          {previewUrl || sourceUrl ? (
            <p class={previewUrl ? 'preview-frame' : undefined}>
              <img
                class="preview"
                src={previewUrl ?? sourceUrl ?? ''}
                alt={previewUrl ? 'Foto zonder achtergrond' : file.name}
                onError={() => setNotice({ kind: 'error', text: `Kon ${file.name} niet laden.` })}
              />
            </p>
          ) : null}
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}
