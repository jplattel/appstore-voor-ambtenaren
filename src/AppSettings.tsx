import builtOn from 'virtual:built'
import { useEffect, useRef, useState } from 'preact/hooks'
import { github as storeGithub } from '../site.json'
import { appStage, type AppMeta, type AppStage } from './appMeta'
import { codeFingerprint } from './fingerprint'
import { ThemeSwitch } from './ThemeSwitch'

type Info = Pick<AppMeta, 'stage' | 'version' | 'contributors'>

const stageName: Record<AppStage, string> = { alpha: 'Alpha', beta: 'Beta' }

/**
 * Het tandwiel rechtsonder. Het houdt de schakelaar voor het thema uit de kop,
 * zodat de titel en de omschrijving bovenaan de ruimte houden. In hetzelfde
 * paneel staat welke versie er ligt, wanneer die gebouwd is en een
 * vingerafdruk van de code, voor als iemand wil weten of een kopie klopt.
 */
export function AppSettings({ meta }: { meta?: Info }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cog = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  // Een paneel, geen modaal venster: de pagina blijft bruikbaar. Daarom zelf
  // sluiten bij een klik ernaast of op Escape, en de knop terug de focus geven.
  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      const node = dialog.current
      if (!node) return
      const target = event.target as Node | null
      if (target && (node.contains(target) || cog.current?.contains(target))) return
      close()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function show() {
    const node = dialog.current
    if (!node || node.open) return
    node.show()
    setOpen(true)
    node.focus()
  }

  function close() {
    const node = dialog.current
    if (!node?.open) return
    node.close()
  }

  return (
    <>
      <button
        ref={cog}
        type="button"
        class="settings-cog"
        aria-label="Instellingen en app-info"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Instellingen"
        onClick={open ? close : show}
      >
        <Cog />
      </button>
      <dialog
        class="settings-card"
        ref={dialog}
        tabIndex={-1}
        aria-label="Instellingen en app-info"
        onClose={() => {
          setOpen(false)
          cog.current?.focus()
        }}
      >
        <SettingsInfo meta={meta} />
        <p class="settings-foot">
          <button type="button" class="secondary" onClick={close}>
            Sluiten
          </button>
        </p>
      </dialog>
    </>
  )
}

export function SettingsInfo({ meta }: { meta?: Info }) {
  const [hash, setHash] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const stage = meta ? appStage(meta) : null
  const contributors = meta?.contributors ?? []
  const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard)

  useEffect(() => {
    let alive = true
    void codeFingerprint().then((value) => {
      if (alive) setHash(value)
    })
    return () => {
      alive = false
    }
  }, [])

  async function copy() {
    if (!hash) return
    try {
      await navigator.clipboard.writeText(hash)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <div class="settings-row">
        <span>Donker thema</span>
        <ThemeSwitch compact />
      </div>
      <p class="meta">
        Druk op <kbd>?</kbd> voor het overzicht van de toetsen.
      </p>
      <dl class="settings-list">
        {stage ? (
          <div>
            <dt>Fase</dt>
            <dd>{stageName[stage]}</dd>
          </div>
        ) : null}
        {meta?.version ? (
          <div>
            <dt>Versie</dt>
            <dd>{meta.version}</dd>
          </div>
        ) : null}
        <div>
          <dt>Gebouwd op</dt>
          <dd>{builtOn}</dd>
        </div>
        {hash ? (
          <div>
            <dt>Vingerafdruk van de code</dt>
            <dd>
              <code>{hash}</code>
              {canCopy ? (
                <button type="button" class="settings-copy" onClick={() => void copy()}>
                  {copied ? 'Gekopieerd' : 'Kopieer'}
                </button>
              ) : null}
            </dd>
          </div>
        ) : null}
        {contributors.length > 0 ? (
          <div>
            <dt>Bijdragers</dt>
            <dd>{contributors.join(', ')}</dd>
          </div>
        ) : null}
      </dl>
      {hash ? (
        <p class="meta">
          De vingerafdruk dekt de code in dit bestand. De SHA-256 van het hele bestand staat bij de download op de
          site.
        </p>
      ) : null}
      {storeGithub ? (
        <p class="settings-link">
          <a href={`https://github.com/${storeGithub}`}>Repository</a>
        </p>
      ) : null}
    </>
  )
}

function Cog() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}
