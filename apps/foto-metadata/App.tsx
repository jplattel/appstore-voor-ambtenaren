import { DropZone, previewDownload, Status, useHandoff, usePasteFiles, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { useEffect, useRef, useState } from 'preact/hooks'
import './foto.css'
import { inspectFile, strippedName, type Inspection } from './metadata'
import { samplePhoto } from './sample'

const groups = ['Camera', 'Opname', 'Locatie', 'Tekst', 'Bestand'] as const

export function App() {
  const [name, setName] = useState('')
  const [report, setReport] = useState<Inspection | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  usePasteFiles((files) => void load(asFileList(...files)))

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void samplePhoto().then((file) => load(asFileList(file)))
        return true
      }),
    [],
  )

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  async function load(list: FileList | null) {
    const file = list?.[0]
    if (!file) return
    setBusy(true)
    setNotice(null)
    setReport(null)
    setPreviewUrl(null)
    try {
      const result = await inspectFile(file)
      setName(file.name)
      setReport(result)
      setPreviewUrl(URL.createObjectURL(file))
      const extra = list && list.length > 1 ? ' Alleen het eerste bestand wordt gebruikt.' : ''
      if (result.fields.some((field) => field.group === 'Locatie')) {
        setNotice({ kind: 'warning', text: `Deze foto bevat een locatie.${extra}` })
      } else if (result.fields.length === 0 && result.removed === 0) {
        setNotice({ kind: 'info', text: `Geen metadata gevonden.${extra}` })
      } else if (extra) {
        setNotice({ kind: 'info', text: extra.trim() })
      }
    } catch (cause) {
      setName('')
      setReport(null)
      setPreviewUrl(null)
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de foto niet lezen.' })
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!report || report.removed === 0) return
    const filename = strippedName(name)
    previewDownload(new Blob([report.stripped.slice()], { type: report.mime }), filename)
    setNotice({
      kind: 'success',
      text: `${filename} opgeslagen. ${report.removed.toLocaleString('nl')} bytes metadata verwijderd.`,
    })
  }

  /* De kaart onderaan geeft de foto zonder metadata aan Afbeelding bewerken,
     om nog iets weg te halen of er een pijl bij te zetten. Zat er metadata in,
     dan gaat de schone kopie mee. */
  useHandoff({
    ready: report !== null && !busy,
    hint: 'Open eerst een foto.',
    send: () => {
      if (!report) return null
      const filename = report.removed > 0 ? strippedName(name) : name
      return [new File([report.stripped.slice()], filename, { type: report.mime })]
    },
  })

  const turned = report?.fields.some((field) => field.label === 'Stand' && field.value !== 'Normaal') ?? false

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een foto neer, of kies een bestand."
        label="Kies een foto"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        onFiles={(files) => void load(files)}
      />
      {report ? (
        <section class="panel">
          <p>{name}</p>
          <p class="meta">
            {report.format}
            {report.width && report.height ? ` · ${report.width} × ${report.height}` : ''}
            {report.removed > 0 ? ` · ${report.removed.toLocaleString('nl')} bytes metadata` : ''}
          </p>
          {previewUrl ? <p><img class="preview" src={previewUrl} alt={name} /></p> : null}
          {turned ? (
            <p class="warning">De stand is niet normaal. Na het wissen kan een viewer de foto anders draaien.</p>
          ) : null}
          {report.fields.length === 0 ? (
            <p>{report.removed > 0 ? 'Geen leesbare velden. Er zat wel verborgen metadata in het bestand.' : 'Geen metadata gevonden.'}</p>
          ) : (
            groups.map((group) => {
              const fields = report.fields.filter((field) => field.group === group)
              if (fields.length === 0) return null
              return (
                <div key={group}>
                  <p><strong>{group}</strong></p>
                  {fields.map((field) => (
                    <p key={`${field.label}:${field.value}`}>
                      {field.label}: {field.value}
                    </p>
                  ))}
                </div>
              )
            })
          )}
          <p class="actions">
            {report.removed > 0 ? (
              <button type="button" disabled={busy} onClick={save}>
                Opslaan zonder metadata
              </button>
            ) : null}
          </p>
          <p class="meta">De pixels blijven gelijk. Een kleurprofiel blijft staan.</p>
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}
