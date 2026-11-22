import { DropZone, previewDownload, Status, useModelReady, type Notice } from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { sampleImage } from '@shared/sampleImage'
import { useEffect, useRef, useState } from 'preact/hooks'
import './remove.css'
import { detectImage, pngName, preload, removeBackground } from './remove'

export function App() {
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const modelReady = useModelReady(preload)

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
    const next = list?.[0]
    if (!next) return
    if (!detectImage(next)) {
      setFile(null)
      setSourceUrl(null)
      setPreviewUrl(null)
      setNotice({ kind: 'error', text: `${next.name} is geen PNG, JPEG, WebP of GIF.` })
      return
    }
    setFile(next)
    setSourceUrl(URL.createObjectURL(next))
    setPreviewUrl(null)
    const extra = list && list.length > 1 ? ' Alleen het eerste bestand wordt gebruikt.' : ''
    setNotice(
      next.type === 'image/gif' || next.name.toLowerCase().endsWith('.gif')
        ? { kind: 'warning', text: `Alleen het eerste frame van ${next.name} wordt gebruikt.${extra}` }
        : extra
          ? { kind: 'info', text: extra.trim() }
          : null,
    )
  }

  async function run() {
    if (!file) return
    setBusy(true)
    setNotice({ kind: 'info', text: 'Achtergrond verwijderen… De eerste keer duurt langer.' })
    try {
      const blob = await removeBackground(file)
      const name = pngName(file.name)
      setPreviewUrl(previewDownload(blob, name))
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setPreviewUrl(null)
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de achtergrond niet verwijderen.',
      })
    } finally {
      setBusy(false)
    }
  }

  const name = file ? pngName(file.name) : ''

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een foto neer, of kies een bestand."
        label="Kies een foto"
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
        onFiles={loadFile}
      />
      {file ? (
        <section class="panel">
          <p>{file.name}</p>
          <p class="meta">Wordt opgeslagen als {name}</p>
          <button type="button" disabled={busy || !modelReady} onClick={() => void run()}>
            {busy ? 'Bezig…' : modelReady ? 'Verwijder de achtergrond en sla op' : 'Model laden…'}
          </button>
          {modelReady ? null : (
            <p class="meta">
              Het model wordt eenmalig klaargezet. Dat duurt even; daarna werkt dit bestand zonder internet.
            </p>
          )}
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
