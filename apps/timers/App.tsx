import { Sidebar, SidebarSection, Status, type Notice } from '@shared/_components'
import { useEffect, useRef, useState } from 'preact/hooks'
import { BigScreen } from './BigScreen'
import {
  adjustTimer,
  createTimer,
  dueTimers,
  durationFromParts,
  finishTimer,
  formatClock,
  formatDurationWords,
  parseTimers,
  pauseTimer,
  presets,
  remainingAt,
  remainingFraction,
  resetTimer,
  startTimer,
  statusLabel,
  type TimerItem,
} from './model'
import {
  askNotificationPermission,
  notificationPermission,
  playChime,
  primeAudio,
  sendNotification,
  vibrate,
  type NotifyPermission,
} from './notify'
import './timers.css'

const timersKey = 'timers-v1'
const soundKey = 'timers-sound-v1'

export function App() {
  const [timers, setTimers] = useState(loadTimers)
  const [now, setNow] = useState(() => Date.now())
  const [sound, setSound] = useState(loadSound)
  const [permission, setPermission] = useState<NotifyPermission>(() => notificationPermission())
  const [notice, setNotice] = useState<Notice | null>(null)
  const [bigScreen, setBigScreen] = useState(false)
  const [name, setName] = useState('')
  const [hours, setHours] = useState('')
  const [minutes, setMinutes] = useState('5')
  const [seconds, setSeconds] = useState('0')
  const bigScreenButton = useRef<HTMLButtonElement>(null)
  const bigScreenRef = useRef(false)
  const enteredFullscreen = useRef(false)
  bigScreenRef.current = bigScreen

  const running = timers.some((timer) => timer.status === 'running')

  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [running])

  useEffect(() => {
    const due = dueTimers(timers, now)
    if (due.length === 0) return
    const ids = new Set(due.map((timer) => timer.id))
    setTimers((current) => current.map((timer) => (ids.has(timer.id) ? finishTimer(timer) : timer)))
    announceFinished(due, sound, permission)
    setNotice(finishedNotice(due))
  }, [now, timers, sound, permission])

  useEffect(() => {
    try {
      window.localStorage.setItem(timersKey, JSON.stringify(timers))
    } catch {
      /* Zonder opslag werken de timers nog steeds, alleen niet na het sluiten. */
    }
  }, [timers])

  useEffect(() => {
    try {
      window.localStorage.setItem(soundKey, sound ? '1' : '0')
    } catch {
      /* Geluid aan of uit hoeft niet bewaard te blijven. */
    }
  }, [sound])

  useEffect(() => {
    const wake = () => primeAudio()
    document.addEventListener('pointerdown', wake, { once: true })
    document.addEventListener('keydown', wake, { once: true })
    return () => {
      document.removeEventListener('pointerdown', wake)
      document.removeEventListener('keydown', wake)
    }
  }, [])

  useEffect(() => {
    function sync() {
      setPermission(notificationPermission())
    }
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  useEffect(() => {
    function onFullscreenChange() {
      if (document.fullscreenElement) {
        enteredFullscreen.current = true
        return
      }
      if (enteredFullscreen.current) {
        enteredFullscreen.current = false
        if (bigScreenRef.current) {
          setBigScreen(false)
          window.requestAnimationFrame(() => bigScreenButton.current?.focus({ preventScroll: true }))
        }
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    if (!bigScreen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [bigScreen])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (document.querySelector('dialog[open]')) return
      if (event.key === 'Escape' && bigScreen) {
        event.preventDefault()
        closeBigScreen()
        return
      }
      if ((event.key === 'f' || event.key === 'F') && !isTyping(event.target)) {
        if (!bigScreen && timers.length === 0) return
        event.preventDefault()
        if (bigScreen) closeBigScreen()
        else void openBigScreen()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [bigScreen, timers.length])

  function addTimer(timerName: string, duration: number) {
    if (duration <= 0) {
      setNotice({ kind: 'error', text: 'Vul een tijd in die groter is dan nul.' })
      return
    }
    const timer = createTimer(timerName, duration)
    setTimers((current) => [...current, timer])
    setNotice({
      kind: 'info',
      text: `Timer “${timer.name}” staat klaar: ${formatDurationWords(timer.duration)}. Kies Start om te beginnen.`,
    })
  }

  function submit(event: Event) {
    event.preventDefault()
    const duration = durationFromParts(hours, minutes, seconds)
    if (duration <= 0) {
      setNotice({ kind: 'error', text: 'Vul minstens één seconde in.' })
      return
    }
    addTimer(name, duration)
    setName('')
  }

  function addPreset(value: number) {
    const duration = value * 60_000
    addTimer(formatDurationWords(duration), duration)
  }

  function toggleTimer(id: string) {
    const target = timers.find((timer) => timer.id === id)
    if (!target) return
    const at = Date.now()
    if (target.status !== 'running') primeAudio()
    setNow(at)
    setTimers((current) =>
      current.map((timer) =>
        timer.id !== id ? timer : target.status === 'running' ? pauseTimer(timer, at) : startTimer(timer, at),
      ),
    )
    setNotice(null)
  }

  function resetTimerById(id: string) {
    setNow(Date.now())
    setTimers((current) => current.map((timer) => (timer.id === id ? resetTimer(timer) : timer)))
    setNotice(null)
  }

  function removeTimer(id: string) {
    const target = timers.find((timer) => timer.id === id)
    if (!target) return
    if (
      (target.status === 'running' || target.status === 'paused') &&
      !window.confirm(`Timer “${target.name}” loopt nog. Weet je zeker dat je hem wilt verwijderen?`)
    ) {
      return
    }
    setTimers((current) => current.filter((timer) => timer.id !== id))
    setNotice({ kind: 'info', text: `Timer “${target.name}” is verwijderd.` })
  }

  function adjust(id: string, delta: number) {
    const target = timers.find((timer) => timer.id === id)
    if (!target) return
    const at = Date.now()
    const result = adjustTimer(target, delta, at)
    if (result.timer === target) return
    setNow(at)
    setTimers((current) => current.map((timer) => (timer.id === id ? result.timer : timer)))
    if (result.finished && target.status === 'running') {
      announceFinished([result.timer], sound, permission)
      setNotice(finishedNotice([result.timer]))
    } else {
      setNotice(null)
    }
  }

  async function enableNotifications() {
    const result = await askNotificationPermission()
    setPermission(result)
    if (result === 'granted') {
      setNotice({
        kind: 'success',
        text: 'Meldingen staan aan. Je krijgt een melding van de browser als een timer afloopt.',
      })
    } else if (result === 'denied') {
      setNotice({
        kind: 'warning',
        text: 'De browser heeft meldingen geblokkeerd. Zet ze aan via de site-instellingen; geluid en het grote scherm werken wel.',
      })
    } else if (result === 'unsupported') {
      setNotice({
        kind: 'warning',
        text: 'Deze browser kan geen meldingen tonen. Geluid en het grote scherm werken wel.',
      })
    } else {
      setNotice({
        kind: 'info',
        text: 'Meldingen zijn nog niet aangezet. Kies de knop nog eens en geef toestemming.',
      })
    }
  }

  async function openBigScreen() {
    if (timers.length === 0) {
      setNotice({ kind: 'info', text: 'Maak eerst een timer voordat je hem op een groot scherm zet.' })
      return
    }
    setBigScreen(true)
    if (typeof document.documentElement.requestFullscreen === 'function') {
      try {
        await document.documentElement.requestFullscreen()
      } catch {
        /* Volledig scherm mag geweigerd worden; het grote scherm vult dan nog het venster. */
      }
    }
  }

  function closeBigScreen() {
    setBigScreen(false)
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {
        /* Als de browser al uit volledig scherm is, hoeft er niets meer te gebeuren. */
      })
    }
    window.requestAnimationFrame(() => bigScreenButton.current?.focus({ preventScroll: true }))
  }

  const runningCount = timers.filter((timer) => timer.status === 'running').length
  const doneCount = timers.filter((timer) => timer.status === 'done').length

  return (
    <>
      <div class="sidebar-layout" aria-hidden={bigScreen ? 'true' : undefined} inert={bigScreen}>
        <div class="sidebar-main timer-app">
          <Status notice={notice} />

          <section class="panel timer-board" aria-label="Timers">
            <header class="timer-board-head">
              <div>
                <h2>Overzicht</h2>
                <p class="meta">{summaryText(timers.length, runningCount, doneCount)}</p>
              </div>
              <div class="actions timer-board-actions">
                <button
                  ref={bigScreenButton}
                  type="button"
                  class="secondary"
                  onClick={() => void openBigScreen()}
                  disabled={timers.length === 0}
                >
                  Groot scherm
                </button>
              </div>
            </header>

            {timers.length === 0 ? (
              <div class="timer-empty">
                <p>Nog geen timers.</p>
                <p class="meta">
                  Maak er een in de zijbalk: vul een naam en een tijd in, of kies een snelkeuze.
                </p>
              </div>
            ) : (
              <div class="timer-grid">
                {timers.map((timer) => (
                  <TimerCard
                    key={timer.id}
                    timer={timer}
                    now={now}
                    onToggle={() => toggleTimer(timer.id)}
                    onReset={() => resetTimerById(timer.id)}
                    onAdjust={(delta) => adjust(timer.id, delta)}
                    onRemove={() => removeTimer(timer.id)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <Sidebar title="Timers" description="De timers blijven op dit apparaat staan.">
          <SidebarSection title="Nieuwe timer">
            <form class="timer-form" onSubmit={submit}>
              <label class="field">
                Naam
                <input
                  value={name}
                  placeholder="Bijv. Spreektijd"
                  autocomplete="off"
                  onInput={(event) => setName(event.currentTarget.value)}
                />
              </label>
              <div class="timer-duration">
                <label class="field">
                  Uren
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={hours}
                    onInput={(event) => setHours(event.currentTarget.value)}
                  />
                </label>
                <label class="field">
                  Minuten
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={minutes}
                    onInput={(event) => setMinutes(event.currentTarget.value)}
                  />
                </label>
                <label class="field">
                  Seconden
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={seconds}
                    onInput={(event) => setSeconds(event.currentTarget.value)}
                  />
                </label>
              </div>
              <button type="submit" class="timer-wide">
                Timer toevoegen
              </button>
            </form>

            <p class="timer-presets-label">Snel toevoegen</p>
            <div class="timer-presets">
              {presets.map((value) => (
                <button
                  key={value}
                  type="button"
                  class="secondary"
                  onClick={() => addPreset(value)}
                >
                  {presetLabel(value)}
                </button>
              ))}
            </div>
            <p class="meta">Een nieuwe timer staat stil tot je op Start kiest.</p>
          </SidebarSection>

          <SidebarSection title="Meldingen">
            <p class="meta">{permissionText(permission)}</p>
            {permission === 'default' ? (
              <p class="actions">
                <button type="button" onClick={() => void enableNotifications()}>
                  Meldingen aanzetten
                </button>
              </p>
            ) : null}
            {permission === 'granted' ? <p class="timer-note timer-status-ok">Meldingen staan aan.</p> : null}
            <label class="timer-check">
              <input
                type="checkbox"
                checked={sound}
                onChange={(event) => setSound(event.currentTarget.checked)}
              />
              Geluid bij aflopen
            </label>
            <p class="meta">
              De timer loopt zolang deze pagina open is. Sluit je hem, dan stopt de timer; bij het opnieuw
              openen ziet de app wel meteen dat de tijd voorbij is.
            </p>
          </SidebarSection>

          <SidebarSection title="Groot scherm">
            <p class="meta">
              Toon alle timers groot, zonder knoppen eromheen. Handig voor een beamer of een tweede scherm.
              Druk op <kbd>F</kbd> of gebruik de knop.
            </p>
            <p class="actions">
              <button
                type="button"
                class="secondary timer-wide"
                onClick={() => void openBigScreen()}
                disabled={timers.length === 0}
              >
                Groot scherm openen
              </button>
            </p>
          </SidebarSection>
        </Sidebar>
      </div>

      {bigScreen ? <BigScreen timers={timers} now={now} onClose={closeBigScreen} /> : null}
    </>
  )
}

function TimerCard({
  timer,
  now,
  onToggle,
  onReset,
  onAdjust,
  onRemove,
}: {
  timer: TimerItem
  now: number
  onToggle: () => void
  onReset: () => void
  onAdjust: (delta: number) => void
  onRemove: () => void
}) {
  const remaining = remainingAt(timer, now)
  const fraction = remainingFraction(timer, now)
  const primaryLabel = timer.status === 'running' ? 'Pauzeer' : timer.status === 'done' ? 'Opnieuw' : 'Start'

  return (
    <article class={`timer-card is-${timer.status}`}>
      <header class="timer-card-head">
        <h3>{timer.name}</h3>
        <span class={`timer-pill is-${timer.status}`}>{statusLabel(timer.status)}</span>
      </header>

      <p class="timer-clock">{formatClock(remaining)}</p>

      <div
        class="timer-progress"
        role="progressbar"
        aria-label={`Voortgang van ${timer.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fraction * 100)}
      >
        <span style={{ width: `${Math.round(fraction * 100)}%` }} />
      </div>

      <p class="meta timer-card-meta">Van {formatDurationWords(timer.duration)}</p>

      <div class="timer-card-controls">
        <button type="button" class="timer-primary" onClick={onToggle}>
          {primaryLabel}
        </button>
        <button
          type="button"
          class="secondary"
          onClick={() => onAdjust(60_000)}
          aria-label={`Een minuut erbij voor ${timer.name}`}
        >
          +1 min
        </button>
        <button
          type="button"
          class="secondary"
          onClick={() => onAdjust(-60_000)}
          aria-label={`Een minuut eraf voor ${timer.name}`}
          disabled={remaining <= 0 || timer.status === 'done'}
        >
          −1 min
        </button>
        <button
          type="button"
          class="secondary"
          onClick={onReset}
          disabled={timer.status === 'idle' && timer.remaining === timer.duration}
          aria-label={`Reset ${timer.name}`}
        >
          Reset
        </button>
        <button type="button" class="timer-remove" onClick={onRemove} aria-label={`Verwijder ${timer.name}`}>
          Verwijder
        </button>
      </div>
    </article>
  )
}

function loadTimers() {
  try {
    return parseTimers(window.localStorage.getItem(timersKey), Date.now())
  } catch {
    return []
  }
}

function loadSound() {
  try {
    return window.localStorage.getItem(soundKey) !== '0'
  } catch {
    return true
  }
}

function announceFinished(finished: TimerItem[], sound: boolean, permission: NotifyPermission) {
  if (sound) void playChime()
  vibrate([220, 100, 220])
  if (permission === 'granted') {
    for (const timer of finished) {
      sendNotification(`Timer klaar: ${timer.name}`, 'De tijd is om.', `timer-${timer.id}`)
    }
  }
}

function finishedNotice(finished: TimerItem[]): Notice {
  if (finished.length === 1) {
    return { kind: 'success', text: `Timer “${finished[0].name}” is afgelopen.` }
  }
  return {
    kind: 'success',
    text: `${finished.length} timers zijn afgelopen: ${finished.map((timer) => timer.name).join(', ')}.`,
  }
}

function summaryText(count: number, running: number, done: number) {
  if (count === 0) return 'Nog geen timers'
  const parts = [`${count} ${count === 1 ? 'timer' : 'timers'}`]
  if (running > 0) parts.push(`${running} ${running === 1 ? 'loopt' : 'lopen'}`)
  if (done > 0) parts.push(`${done} afgelopen`)
  return parts.join(' · ')
}

function permissionText(permission: NotifyPermission) {
  if (permission === 'granted') return 'De browser mag meldingen laten zien.'
  if (permission === 'denied') {
    return 'Meldingen zijn geblokkeerd in de browser. Geluid en het grote scherm werken wel.'
  }
  if (permission === 'unsupported') {
    return 'Deze browser kan geen meldingen tonen. Geluid en het grote scherm werken wel.'
  }
  return 'Zet meldingen aan om ook een bericht van de browser te krijgen als een timer afloopt.'
}

function presetLabel(minutes: number) {
  return minutes === 60 ? '1 uur' : `${minutes} min`
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement)
  )
}
