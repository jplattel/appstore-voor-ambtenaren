import { downloadBlob, DropZone, Status, useBatchCancel, usePasteFiles, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { convertDocument, zipFiles } from './convert'
import { sampleDocument } from './samples'
import './documents.css'
import {
  detectInput,
  inputLabels,
  outputName,
  sharedOutputs,
  groups,
  suggestedOutput,
  uniqueName,
  unsupportedMessage,
  type InputKind,
  type OutputId,
  type OutputOption,
} from './formats'

type Item = { file: File; kind: InputKind }

type ConvertedItem = {
  name: string
  blob: Blob
  preview: string
  format: OutputOption
}

type Conversion = {
  items: ConvertedItem[]
  zip: Blob | null
}

const previewLimit = 4000
const zipName = 'documenten.zip'
const textOutputs: OutputId[] = ['html', 'md', 'txt']

export function App() {
  const [items, setItems] = useState<Item[]>([])
  const [choice, setChoice] = useState<OutputId>('html')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [skipped, setSkipped] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Conversion | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const busyRef = useRef(false)
  busyRef.current = busy
  const cancel = useBatchCancel()
  usePasteFiles((files) => loadFiles(asFileList(...files)))

  useEffect(() => {
    const load = (kind: InputKind, output: OutputId) => {
      if (busyRef.current) return false
      void sampleDocument(kind).then((file) => {
        loadFiles(asFileList(file))
        setChoice(output)
        setNotice({ kind: 'info', text: `${file.name} staat klaar. Kies Omzetten.` })
      })
      return true
    }
    const stops = groups.flatMap((group) =>
      group.outputs.map((output) => setExampleFiller(`${group.from}-${output.id}`, () => load(group.from, output.id))),
    )
    return () => {
      for (const stop of stops) stop()
    }
  }, [])

  const options = sharedOutputs(items.map((item) => item.kind))
  const selected = options.find((output) => output.id === choice) ?? options[0]
  const mixed = new Set(items.map((item) => item.kind)).size > 1
  const step = result ? 2 : 1

  function resetResult() {
    setResult(null)
    setSaved(null)
  }

  function loadFiles(list: FileList | null) {
    if (busyRef.current) return
    if (!list || list.length === 0) return
    const accepted: Item[] = []
    const rejected: string[] = []
    for (const file of list) {
      const kind = detectInput(file)
      if (kind) accepted.push({ file, kind })
      else rejected.push(unsupportedMessage(file.name))
    }
    const skippedText = rejected.join(' ')
    resetResult()
    setSkipped(skippedText)
    if (accepted.length === 0) {
      setItems([])
      setNotice({ kind: 'error', text: skippedText })
      return
    }
    const kinds = accepted.map((item) => item.kind)
    const sameKind = kinds.every((kind) => kind === kinds[0])
    setItems(accepted)
    setChoice(sameKind ? suggestedOutput(kinds[0]) : 'md')
    setNotice(skippedText ? { kind: 'warning', text: skippedText } : null)
  }

  function noticeFor(kind: Notice['kind'], text: string): Notice {
    if (!skipped) return { kind, text }
    return { kind: kind === 'error' ? 'error' : 'warning', text: `${text} ${skipped}` }
  }

  async function convert() {
    if (items.length === 0 || !selected) return
    if (busyRef.current) return
    const format = selected
    cancel.begin()
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    resetResult()
    try {
      const used = new Set<string>()
      const converted: ConvertedItem[] = []
      for (const [index, item] of items.entries()) {
        if (cancel.shouldStop()) break
        setProgress(`Bestand ${index + 1} van ${items.length}…`)
        try {
          const outcome = await convertDocument(item.file, item.kind, format.id)
          converted.push({
            name: uniqueName(outputName(item.file.name, format.extension), used),
            blob: outcome.blob,
            preview: outcome.preview,
            format,
          })
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : 'Kon het document niet omzetten.'
          throw new Error(`${item.file.name}: ${message}`)
        }
      }
      if (converted.length === 0) {
        setNotice(cancel.shouldStop() ? { kind: 'info', text: 'Gestopt. Geen document omgezet.' } : null)
        return
      }
      setResult({ items: converted, zip: converted.length > 1 ? await zipFiles(converted) : null })
      if (cancel.shouldStop()) {
        setNotice({
          kind: 'info',
          text: `Gestopt na ${converted.length} van ${items.length} bestanden. Wat klaar is, staat klaar om te bewaren.`,
        })
        return
      }
      setNotice(skipped ? { kind: 'warning', text: skipped } : null)
    } catch (cause) {
      setNotice(noticeFor('error', cause instanceof Error ? cause.message : 'Kon het document niet omzetten.'))
    } finally {
      setProgress('')
      busyRef.current = false
      setBusy(false)
    }
  }

  function save(one?: ConvertedItem) {
    if (!result) return
    const single = one ?? (result.items.length === 1 ? result.items[0] : null)
    const blob = single ? single.blob : result.zip
    if (!blob) return
    const name = single ? single.name : zipName
    downloadBlob(blob, name)
    if (!one) setSaved(name)
    setNotice(
      noticeFor('success', single ? `${name} opgeslagen.` : `${name} opgeslagen met ${result.items.length} bestanden.`),
    )
  }

  function clearFiles() {
    setItems([])
    setSkipped('')
    resetResult()
    setNotice(null)
  }

  /* Een omgezet bestand meteen aan een andere app geven, zonder eerst op te
     slaan. PDF bewerken werkt verder aan de pagina's; Zwart lakken haalt de
     persoonsgegevens eruit voordat het bestand ergens heen gaat. */
  async function handOff(item: ConvertedItem, slug: string, app: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const outcome = await openInApp(slug, [new File([item.blob], item.name, { type: item.format.mime })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${item.name} is naar ${app} gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: `Kon het bestand niet doorgeven. Open ${app} zelf en kies het bestand daar.`,
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bestand niet doorgeven.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function choose(output: OutputId) {
    setChoice(output)
    resetResult()
    setNotice(skipped ? { kind: 'warning', text: skipped } : null)
  }

  const saveName = items.length > 1 ? zipName : items[0] && selected ? outputName(items[0].file.name, selected.extension) : ''

  return (
    <div class="stack">
      <nav class="steps" aria-label="Stappen">
        {[
          { id: 1, label: 'Omzetten' },
          { id: 2, label: 'Controleren en downloaden' },
        ].map((item, index) => (
          <Fragment key={item.id}>
            {index > 0 ? <span class="step-line" aria-hidden="true" /> : null}
            <button
              type="button"
              class={`step${step === item.id ? ' current' : ''}${step > item.id || (item.id === 2 && saved) ? ' done' : ''}`}
              aria-current={step === item.id ? 'step' : undefined}
              onClick={() => document.getElementById(`stap-${item.id}`)?.scrollIntoView({ block: 'start' })}
            >
              <span class="step-dot" aria-hidden="true">
                {item.id}
              </span>
              {item.label}
            </button>
          </Fragment>
        ))}
      </nav>

      <section class="panel step-panel" id="stap-1">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            1
          </span>
          <div>
            <h2>Kies je bestanden en de uitvoer</h2>
            {result ? (
              <p class="step-note">{doneLine(items, result)}</p>
            ) : (
              <p class="meta">Zet je documenten neer en kies waar ze naartoe moeten. Daarna zet de app ze om.</p>
            )}
          </div>
        </div>

        <DropZone
          hint="Zet hier documenten neer, of kies bestanden."
          label="Kies bestanden"
          accept=".docx,.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          multiple
          extra={
            items.length > 0 ? (
              <button type="button" class="secondary" disabled={busy} onClick={clearFiles}>
                Leegmaken
              </button>
            ) : undefined
          }
          onFiles={loadFiles}
        />

        {items.length > 0 && selected ? (
          <>
            <ul class="files">
              {items.map((item, index) => (
                <li key={`${item.file.name}-${index}`}>
                  {item.file.name} · {inputLabels[item.kind]}
                </li>
              ))}
            </ul>
            <h3 class="format-heading">Uitvoerformaat</h3>
            <p class="actions">
              {options.map((output) => (
                <button
                  key={output.id}
                  type="button"
                  class={choice === output.id ? undefined : 'secondary'}
                  aria-pressed={choice === output.id}
                  disabled={busy}
                  onClick={() => choose(output.id)}
                >
                  {output.label}
                </button>
              ))}
            </p>
            <p>{selected.detail}</p>
            {mixed ? (
              <p class="meta">
                Deze bestanden zijn verschillende typen, dus je kunt alleen kiezen uit uitvoer die ze allemaal
                ondersteunen.
              </p>
            ) : null}
            <p class="meta">
              {items.length > 1
                ? `Na het omzetten krijg je ${zipName}, één ${selected.label}-bestand per document.`
                : `Na het omzetten heet het bestand ${saveName}.`}
            </p>
            <p class="actions">
              <button type="button" disabled={busy} onClick={() => void convert()}>
                {busy ? 'Omzetten…' : result ? 'Opnieuw omzetten' : 'Omzetten'}
              </button>
              {progress ? (
                <button type="button" class="secondary" disabled={cancel.stopping} onClick={cancel.stop}>
                  {cancel.stopping ? 'Stoppen…' : 'Stop'}
                </button>
              ) : null}
            </p>
            {progress ? (
              <p class="meta" aria-live="polite">
                {progress}
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      <section class="panel step-panel" id="stap-2">
        <div class="step-head">
          <span class="step-dot" aria-hidden="true">
            2
          </span>
          <div>
            <h2>Controleer en download</h2>
            {saved ? (
              <p class="step-note">Opgeslagen als {saved}.</p>
            ) : result ? (
              <p class="step-note">Het resultaat staat klaar. Download precies wat je hier ziet.</p>
            ) : (
              <p class="meta">Zet eerst je bestand om. Daarna verschijnt hier de tekst of een samenvatting.</p>
            )}
          </div>
        </div>

        {result ? (
          <>
            <p class="meta">
              {result.items.length === 1
                ? 'Eén bestand, klaar om te downloaden.'
                : `${result.items.length} bestanden. Download ze samen als ${zipName}, of één voor één.`}
            </p>
            <ul class="result-list">
              {result.items.map((item, index) => {
                const textual = textOutputs.includes(item.format.id)
                const shown =
                  item.preview.length > previewLimit ? `${item.preview.slice(0, previewLimit)}\n…` : item.preview
                return (
                  <li class="result-item" key={`${item.name}-${index}`}>
                    <div class="result-head">
                      <div>
                        <strong class="result-name">{item.name}</strong>
                        <p class="meta">
                          {item.format.label} · {formatSize(item.blob.size)}
                        </p>
                      </div>
                      {result.items.length > 1 ? (
                        <button type="button" class="secondary" onClick={() => save(item)}>
                          Download dit bestand
                        </button>
                      ) : null}
                      {item.format.id === 'pdf' ? (
                        <button
                          type="button"
                          class="secondary"
                          disabled={busy}
                          onClick={() => void handOff(item, 'edit-pdf', 'PDF bewerken')}
                        >
                          Naar PDF bewerken
                        </button>
                      ) : null}
                      {/* Zwart lakken leest PDF, Word, Markdown en tekst. Een
                          HTML-uitvoer hoort er niet bij. */}
                      {item.format.id !== 'html' ? (
                        <button
                          type="button"
                          class="secondary"
                          disabled={busy}
                          onClick={() => void handOff(item, 'zwart-lakken', 'Zwart lakken')}
                        >
                          Zwart lakken
                        </button>
                      ) : null}
                    </div>
                    {textual ? (
                      <pre class="result">{shown}</pre>
                    ) : (
                      <p class="binary-note">
                        De inhoud is hier niet als gewone tekst te tonen. Download het bestand en open het in{' '}
                        {binaryApp(item.format.id)}.
                      </p>
                    )}
                    {textual && item.format.id === 'html' ? (
                      <p class="meta">
                        De tekst hierboven is de inhoud. Het bestand zelf heeft nog een korte HTML-omhulling.
                      </p>
                    ) : null}
                    {textual && item.preview.length > previewLimit ? (
                      <p class="meta">Alleen het begin staat hier. Het gedownloade bestand bevat de hele tekst.</p>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <p class="actions">
              <button type="button" onClick={() => save()}>
                {result.items.length === 1 ? 'Download het bestand' : `Download ${zipName}`}
              </button>
            </p>
            <p class="meta">
              {saved
                ? `Opgeslagen als ${saved}. De app zet bij het downloaden niets opnieuw om.`
                : result.items.length === 1
                  ? 'Wat je downloadt is precies het bestand hierboven; de app zet het niet opnieuw om.'
                  : `${zipName} bevat de ${result.items.length} bestanden hierboven; de app zet ze niet opnieuw om.`}
            </p>
          </>
        ) : (
          <p class="meta">
            {items.length === 0
              ? 'Kies eerst een bestand en zet het om.'
              : 'Kies Omzetten. Daarna zie je hier de tekst of een samenvatting van het bestand, met de downloadknop.'}
          </p>
        )}
      </section>

      <Status notice={notice} />
    </div>
  )
}

function doneLine(items: Item[], result: Conversion) {
  const format = result.items[0]?.format.label ?? ''
  if (items.length === 1) return `${items[0].file.name} is omgezet naar ${format}.`
  return `${result.items.length} bestanden omgezet naar ${format}.`
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0).replace('.', ',')} kB`
  return `${(kb / 1024).toFixed(1).replace('.', ',')} MB`
}

function binaryApp(output: OutputId) {
  if (output === 'pdf') return 'een PDF-programma'
  if (output === 'docx') return 'Word'
  return 'een programma dat dit bestand opent'
}
