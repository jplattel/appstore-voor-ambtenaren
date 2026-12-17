import { downloadBlob, Status, type Notice } from '@shared/_components'
import { useEffect, useRef, useState } from 'preact/hooks'
import { packStore } from './pack'

type DownloadApp = {
  slug: string
  title: string
  description: string
}

export function DownloadDialog({
  open,
  apps,
  completeZip,
  onClose,
}: {
  open: boolean
  apps: DownloadApp[]
  completeZip: boolean
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const allRef = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(apps.map((app) => app.slug)))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const allOn = apps.length > 0 && chosen.size === apps.length
  const useCompleteZip = completeZip && allOn

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open) {
      if (!node.open) node.showModal()
    } else if (node.open) {
      node.close()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    setChosen(new Set(apps.map((app) => app.slug)))
    setNotice(null)
    setBusy(false)
    return () => {
      abort.current?.abort()
      abort.current = null
    }
  }, [open, apps])

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = chosen.size > 0 && !allOn
  }, [chosen, allOn])

  function toggle(slug: string) {
    setNotice(null)
    setChosen((current) => {
      const next = new Set(current)
      if (next.has(slug)) next.delete(slug)
      else next.add(slug)
      return next
    })
  }

  function toggleAll() {
    setNotice(null)
    setChosen(allOn ? new Set() : new Set(apps.map((app) => app.slug)))
  }

  async function onDownload() {
    const selected = apps.filter((app) => chosen.has(app.slug))
    if (selected.length === 0 || useCompleteZip) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setNotice({ kind: 'info', text: 'De zip wordt gemaakt. Dit kan even duren.' })
    try {
      const blob = await packStore(selected, controller.signal)
      if (controller.signal.aborted) return
      downloadBlob(blob, 'appstore-voor-ambtenaren.zip')
      onClose()
    } catch (error) {
      if (controller.signal.aborted) return
      setBusy(false)
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'De zip kon niet worden gemaakt.',
      })
    }
  }

  return (
    <dialog
      class="modal"
      ref={dialog}
      aria-labelledby="download-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <h2 id="download-title">Download alle apps</h2>
      <p>
        Vink aan welke apps in de zip komen. Pak het bestand uit en open index.html. Elke app is één HTML-bestand,
        zonder installatie en daarna zonder internet. Kies je een deel, dan toont de pagina in de zip alleen die
        apps.
      </p>
      <p class="meta">
        De apps worden regelmatig bijgewerkt en er komen nieuwe bij. Kom dus snel terug om te kijken of er een update is.
      </p>
      {apps.length === 0 ? (
        <p>Geen apps om te downloaden.</p>
      ) : (
        <fieldset class="pick" disabled={busy}>
          <legend class="pick-legend">Apps in de zip</legend>
          <ul class="pick-list">
            <li class="pick-all">
              <label>
                <input ref={allRef} type="checkbox" checked={allOn} onChange={toggleAll} />
                Alle apps
              </label>
            </li>
            {apps.map((app) => (
              <li key={app.slug}>
                <label>
                  <input type="checkbox" checked={chosen.has(app.slug)} onChange={() => toggle(app.slug)} />
                  <span class="pick-copy">
                    {app.title}
                    <span class="pick-description">{app.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {apps.length === 0 ? null : (
        <p class="pick-count">
          {chosen.size} van {apps.length} aangevinkt
        </p>
      )}
      <Status notice={notice} />
      <p class="actions">
        {useCompleteZip ? (
          <a class="button" href="./store.zip" download="appstore-voor-ambtenaren.zip" onClick={onClose}>
            Download de zip
          </a>
        ) : (
          <button type="button" disabled={chosen.size === 0 || busy} onClick={() => void onDownload()}>
            {busy ? 'Bezig met de zip…' : downloadLabel(chosen.size)}
          </button>
        )}
        <button type="button" class="secondary" onClick={onClose}>
          Sluiten
        </button>
      </p>
    </dialog>
  )
}

function downloadLabel(count: number) {
  if (count === 1) return 'Download 1 app'
  if (count > 1) return `Download ${count} apps`
  return 'Download de zip'
}
