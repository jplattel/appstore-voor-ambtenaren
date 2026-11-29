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
import './convert.css'
import {
  convertImage,
  detectInput,
  inputLabels,
  outputName,
  outputs,
  suggestedOutput,
  type InputKind,
  type OutputId,
} from './formats'

export function App() {
  const [file, setFile] = useState<File | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [kind, setKind] = useState<InputKind | null>(null)
  const [choice, setChoice] = useState<OutputId>('png')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [results, setResults] = useState<BatchResult[]>([])
  const [failures, setFailures] = useState<BatchFailure[]>([])
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const cancel = useBatchCancel()
  // Een schermafbeelding of bestand uit het klembord komt net zo binnen als
  // een gesleept bestand.
  usePasteFiles((incoming) => loadFile(asFileList(...incoming)))

  useEffect(() => {
    const paint = (context: CanvasRenderingContext2D) => {
      context.fillStyle = '#e7eef6'
      context.fillRect(0, 0, 320, 200)
      context.fillStyle = '#154273'
      context.fillRect(40, 40, 240, 120)
    }
    const load = (name: string, mime: 'image/png' | 'image/jpeg', output: OutputId) => {
      if (busyRef.current) return false
      void sampleImage(name, mime, 320, 200, paint).then((file) => {
        loadFile(asFileList(file))
        setChoice(output)
        setNotice({ kind: 'info', text: `${name} staat klaar als ${output === 'jpeg' ? 'JPEG' : output.toUpperCase()}.` })
      }).catch((cause: unknown) => {
        setNotice({
          kind: 'error',
          text: cause instanceof Error ? cause.message : 'Kon het voorbeeld niet laden.',
        })
      })
      return true
    }
    const stops = [
      setExampleFiller('png', () => load('foto.jpg', 'image/jpeg', 'png')),
      setExampleFiller('jpeg', () => load('scan.png', 'image/png', 'jpeg')),
      setExampleFiller('webp', () => load('foto.png', 'image/png', 'webp')),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])
  const selected = outputs.find((output) => output.id === choice) ?? outputs[0]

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
    const accepted: { file: File; kind: InputKind }[] = []
    const rejected: string[] = []
    for (const next of incoming) {
      const detected = detectInput(next)
      if (detected) accepted.push({ file: next, kind: detected })
      else rejected.push(next.name)
    }
    if (accepted.length === 0) {
      setFile(null)
      setFiles([])
      setKind(null)
      setSourceUrl(null)
      setPreviewUrl(null)
      setResults([])
      setFailures([])
      setNotice({
        kind: 'error',
        text: `${incoming[0].name} is geen PNG, JPEG, WebP of GIF.`,
      })
      return
    }
    const first = accepted[0]
    setFile(first.file)
    setFiles(accepted.map((item) => item.file))
    setKind(first.kind)
    setChoice(suggestedOutput(first.kind))
    setSourceUrl(URL.createObjectURL(first.file))
    setPreviewUrl(null)
    setResults([])
    setFailures([])
    const gif = accepted.some((item) => item.kind === 'gif')
    const parts: string[] = []
    if (accepted.length > 1) {
      parts.push(`${accepted.length} afbeeldingen klaar. De eerste staat als voorbeeld.`)
    }
    if (gif) parts.push('Van een GIF blijft alleen het eerste frame behouden.')
    if (rejected.length > 0) parts.push(`Geen afbeelding: ${rejected.join(', ')}.`)
    setNotice(
      parts.length === 0
        ? null
        : { kind: gif || rejected.length > 0 ? 'warning' : 'info', text: parts.join(' ') },
    )
  }

  async function download() {
    if (files.length === 0 || !selected) return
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
        try {
          const blob = await convertImage(item, selected.mime)
          nextResults.push({ name: outputName(item.name, selected.extension), blob })
          setResults([...nextResults])
        } catch (cause) {
          nextFailures.push({
            name: item.name,
            message: cause instanceof Error ? cause.message : 'Kon de afbeelding niet omzetten.',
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
        setNotice({
          kind: cancel.shouldStop() ? 'warning' : 'error',
          text: cancel.shouldStop() ? 'Gestopt. Geen afbeelding omgezet.' : 'Geen afbeelding omgezet.',
        })
        return
      }
      const stopped = cancel.shouldStop()
      setNotice({
        kind: nextFailures.length > 0 ? 'warning' : stopped ? 'info' : 'success',
        text: `${nextResults.length} van ${files.length} afbeeldingen omgezet.${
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

  const zipName = `${(file?.name ?? 'afbeeldingen').replace(/\.[^.]+$/, '') || 'afbeeldingen'}-${selected.extension}.zip`

  /* Eén omgezet bestand meteen aan Afbeelding bewerken geven, om er nog iets op
     te zetten. De rest van de reeks blijft gewoon in dit paneel staan. */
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
        label="Kies een of meer bestanden"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        multiple
        onFiles={loadFile}
      />
      {file && kind ? (
        <section class="panel">
          <p>
            {file.name} · {inputLabels[kind]}
            {files.length > 1 ? ` · ${files.length} afbeeldingen` : ''}
          </p>
          <p>Kies een uitvoer.</p>
          <p class="actions">
            {outputs.map((output) => (
              <button
                key={output.id}
                type="button"
                class={choice === output.id ? undefined : 'secondary'}
                onClick={() => {
                  setChoice(output.id)
                  setPreviewUrl(null)
                  setResults([])
                  setFailures([])
                  setNotice(null)
                }}
              >
                {output.label}
              </button>
            ))}
          </p>
          <p>{selected.detail}</p>
          <p class="meta">
            {files.length > 1
              ? `Elke afbeelding wordt opgeslagen als ${selected.extension.toUpperCase()}.`
              : `Wordt opgeslagen als ${outputName(file.name, selected.extension)}`}
          </p>
          <button type="button" disabled={busy} onClick={() => void download()}>
            {busy
              ? 'Omzetten…'
              : files.length > 1
                ? `Alles omzetten (${files.length})`
                : `Downloaden ${outputName(file.name, selected.extension)}`}
          </button>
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
            <p>
              <img
                class="preview"
                src={previewUrl ?? sourceUrl ?? ''}
                alt={previewUrl ? 'Omgezette afbeelding' : file.name}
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
