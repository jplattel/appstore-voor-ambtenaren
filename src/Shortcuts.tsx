import { useEffect, useRef, useState } from 'preact/hooks'
import type { RefObject } from 'preact'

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
 *
 * Een app die eigen toetsen heeft, krijgt er linksonder een knopje bij: naast
 * het tandwiel rechts, zodat je de toetsen ziet zonder te weten dat `?`
 * bestaat. Zonder eigen toetsen blijft het weg; dan zou de knop naar een lijst
 * met alleen `?` en `Esc` wijzen.
 */
export function Shortcuts({ extra = [] }: { extra?: Shortcut[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const chip = useRef<HTMLButtonElement>(null)
  // Alleen bij een klik op het knopje gaat de focus terug naar dat knopje.
  // Bij `?` houdt de browser de focus waar hij was.
  const fromChip = useRef(false)
  const [expanded, setExpanded] = useState(false)

  function open(fromChipClick: boolean) {
    const node = dialog.current
    if (!node || node.open) return
    fromChip.current = fromChipClick
    node.showModal()
    setExpanded(true)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLElement && isTyping(event.target)) return
      const node = dialog.current
      if (!node || node.open) return
      // Een ander venster heeft voorrang: `?` hoort daar niets te openen.
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      fromChip.current = false
      node.showModal()
      setExpanded(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      {extra.length > 0 ? (
        <ShortcutsChip rows={extra} expanded={expanded} button={chip} onOpen={() => open(true)} />
      ) : null}
      <dialog
        class="help keys"
        ref={dialog}
        aria-label="Toetsenbord"
        onClose={() => {
          setExpanded(false)
          if (!fromChip.current) return
          fromChip.current = false
          chip.current?.focus()
        }}
      >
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
    </>
  )
}

/**
 * Het knopje linksonder. Het noemt de eerste toets van de app met wat die doet
 * en hoeveel er nog meer zijn; de rest staat achter de klik. Zo blijft het
 * klein genoeg om niet boven de inhoud te hangen, en is het toch te lezen
 * zonder de lijst te openen.
 */
export function ShortcutsChip({
  rows,
  expanded = false,
  button,
  onOpen,
}: {
  rows: Shortcut[]
  expanded?: boolean
  button?: RefObject<HTMLButtonElement | null>
  onOpen: () => void
}) {
  const [first] = rows
  if (!first) return null
  const spoken = rows.map((row) => `${row.keys.join('+')} ${row.text}`).join(', ')
  return (
    <button
      ref={button}
      type="button"
      class="shortcuts-chip"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-label={`Sneltoetsen van deze app: ${spoken}`}
      title="Sneltoetsen van deze app"
      onClick={onOpen}
    >
      <KeyboardIcon />
      <span class="shortcuts-chip-keys">
        {first.keys.map((key, index) => (
          <kbd key={`${key}-${index}`}>{key}</kbd>
        ))}
      </span>
      <span class="shortcuts-chip-text">{first.text}</span>
      {rows.length > 1 ? <span class="shortcuts-chip-more">+{rows.length - 1}</span> : null}
    </button>
  )
}

/* Dezelfde lijnstijl als de andere iconen: 16 bij 16, ronde lijnen, geen
   vulling. */
function KeyboardIcon() {
  return (
    <svg class="shortcuts-chip-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect x="1.6" y="4.1" width="12.8" height="7.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3" />
      <path
        d="M4.1 6.6h.01M6.6 6.6h.01M9.1 6.6h.01M11.6 6.6h.01M4.1 9.2h.01M11.6 9.2h.01M6 9.4h4"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
      />
    </svg>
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
