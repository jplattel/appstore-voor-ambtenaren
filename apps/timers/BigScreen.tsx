import { useEffect, useRef } from 'preact/hooks'
import {
  formatClock,
  remainingAt,
  remainingFraction,
  statusLabel,
  type TimerItem,
} from './model'

export function BigScreen({
  timers,
  now,
  onClose,
}: {
  timers: TimerItem[]
  now: number
  onClose: () => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const node = stage.current
    node?.focus({ preventScroll: true })
    if (!node) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      event.preventDefault()
      closeButton.current?.focus()
    }
    node.addEventListener('keydown', onKeyDown)
    return () => node.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div
      class="timer-stage"
      ref={stage}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Timers op groot scherm"
    >
      <header class="timer-stage-head">
        <p class="timer-stage-brand">Timers</p>
        <button
          ref={closeButton}
          type="button"
          class="secondary timer-stage-close"
          onClick={onClose}
        >
          Terug naar overzicht
        </button>
      </header>

      {timers.length === 0 ? (
        <p class="timer-stage-empty">Er staan nog geen timers. Maak er eerst een in het overzicht.</p>
      ) : (
        <div class="timer-stage-grid" data-count={timers.length}>
          {timers.map((timer) => {
            const remaining = remainingAt(timer, now)
            const fraction = remainingFraction(timer, now)
            return (
              <article key={timer.id} class={`timer-stage-card is-${timer.status}`}>
                <h2>{timer.name}</h2>
                <p class="timer-stage-time">{formatClock(remaining)}</p>
                <div class="timer-stage-progress" aria-hidden="true">
                  <span style={{ width: `${Math.round(fraction * 100)}%` }} />
                </div>
                <p class="timer-stage-status">{statusLabel(timer.status)}</p>
              </article>
            )
          })}
        </div>
      )}

      <p class="timer-stage-hint">Druk op Esc of kies Terug naar overzicht om dit scherm te sluiten.</p>
    </div>
  )
}
