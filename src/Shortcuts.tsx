import { useEffect, useRef } from 'preact/hooks'

/* Eén regel in het toetsenoverzicht. De toetsen staan los, zodat ze elk in een
   eigen `kbd` komen en `Ctrl`+`Shift`+`Z` leesbaar blijft. */
export type Shortcut = { keys: string[]; text: string }

/* De afsluitende regels gelden overal en staan onderaan, zodat de toetsen van
   de app zelf bovenaan staan. */
const shared: Shortcut[] = [
  { keys: ['?'], text: 'Dit overzicht' },
  { keys: ['Esc'], text: 'Sluit een venster of paneel' },
]

/**
 * Het toetsenoverzicht. Het opent met `?` — Shift en de schuine streep — en
 * sluit met Escape, net als de help. Dezelfde lijst staat als specimen in de
 * stijlgids. In een veld of een open venster doet de toets niets, zodat je
 * gewoon een vraagteken kunt typen.
 */
export function Shortcuts({ extra = [] }: { extra?: Shortcut[] }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLElement && isTyping(event.target)) return
      const node = dialog.current
      if (!node || node.open) return
      // Een ander venster heeft voorrang: `?` hoort daar niets te openen.
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      node.showModal()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <dialog class="help keys" ref={dialog} aria-label="Toetsenbord">
      <div class="help-body">
        <div class="help-top">
          <h2>Toetsenbord</h2>
          <button type="button" class="secondary" onClick={() => dialog.current?.close()}>
            Sluiten
          </button>
        </div>
        <ShortcutList rows={[...extra, ...shared]} />
      </div>
    </dialog>
  )
}

export function ShortcutList({ rows }: { rows: Shortcut[] }) {
  return (
    <dl class="shortcut-list">
      {rows.map((row) => (
        <div key={row.text}>
          <dt>
            {row.keys.map((key, index) => (
              <kbd key={`${key}-${index}`}>{key}</kbd>
            ))}
          </dt>
          <dd>{row.text}</dd>
        </div>
      ))}
    </dl>
  )
}

function isTyping(target: HTMLElement) {
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
}
