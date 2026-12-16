export type TimerStatus = 'idle' | 'running' | 'paused' | 'done'

export type TimerItem = {
  id: string
  name: string
  /** De tijd waarmee de timer is gemaakt. Reset gaat hier altijd naar terug. */
  duration: number
  /** De resterende tijd op het moment dat de timer niet loopt. */
  remaining: number
  /** Eindtijd in epochmilliseconden zolang de timer loopt. */
  endsAt: number | null
  status: TimerStatus
  createdAt: number
}

export const presets = [1, 3, 5, 10, 15, 30, 60]

const statuses: TimerStatus[] = ['idle', 'running', 'paused', 'done']

export function createTimer(name: string, duration: number, now = Date.now()): TimerItem {
  const total = Math.max(1000, Math.round(duration))
  const label = name.trim() || formatDurationWords(total)
  return {
    id: newId(),
    name: label,
    duration: total,
    remaining: total,
    endsAt: null,
    status: 'idle',
    createdAt: now,
  }
}

export function remainingAt(timer: TimerItem, now: number): number {
  if (timer.status === 'done') return 0
  if (timer.status === 'running' && timer.endsAt !== null) {
    return Math.max(0, timer.endsAt - now)
  }
  return Math.max(0, timer.remaining)
}

export function startTimer(timer: TimerItem, now: number): TimerItem {
  const total = timer.status === 'done' ? timer.duration : remainingAt(timer, now)
  if (total <= 0) return finishTimer(timer)
  return { ...timer, status: 'running', remaining: total, endsAt: now + total }
}

export function pauseTimer(timer: TimerItem, now: number): TimerItem {
  if (timer.status !== 'running') return timer
  const remaining = remainingAt(timer, now)
  if (remaining <= 0) return finishTimer(timer)
  return { ...timer, status: 'paused', remaining, endsAt: null }
}

export function resetTimer(timer: TimerItem): TimerItem {
  return { ...timer, status: 'idle', remaining: timer.duration, endsAt: null }
}

export function finishTimer(timer: TimerItem): TimerItem {
  return { ...timer, status: 'done', remaining: 0, endsAt: null }
}

/** Een minuut erbij of eraf. Bij nul wordt de timer meteen afgerond. */
export function adjustTimer(
  timer: TimerItem,
  delta: number,
  now: number,
): { timer: TimerItem; finished: boolean } {
  if (timer.status === 'done' && delta <= 0) return { timer, finished: false }
  const current = remainingAt(timer, now)
  const next = Math.max(0, current + delta)
  const finished = current > 0 && next === 0
  if (finished) return { timer: finishTimer(timer), finished: true }
  if (timer.status === 'running') {
    return { timer: { ...timer, remaining: next, endsAt: now + next }, finished: false }
  }
  if (timer.status === 'done') {
    return { timer: { ...timer, status: 'paused', remaining: next, endsAt: null }, finished: false }
  }
  return { timer: { ...timer, remaining: next, endsAt: null }, finished: false }
}

export function dueTimers(timers: TimerItem[], now: number): TimerItem[] {
  return timers.filter(
    (timer) => timer.status === 'running' && timer.endsAt !== null && timer.endsAt <= now,
  )
}

export function remainingFraction(timer: TimerItem, now: number): number {
  if (timer.duration <= 0) return 0
  return Math.min(1, Math.max(0, remainingAt(timer, now) / timer.duration))
}

export function statusLabel(status: TimerStatus): string {
  if (status === 'running') return 'Loopt'
  if (status === 'paused') return 'Gepauzeerd'
  if (status === 'done') return 'Afgelopen'
  return 'Klaar om te starten'
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

export function formatDurationWords(ms: number): string {
  const total = Math.max(1, Math.round(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} uur`)
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minuut' : 'minuten'}`)
  if (seconds > 0) parts.push(`${seconds} ${seconds === 1 ? 'seconde' : 'seconden'}`)
  return parts.join(' ') || '1 seconde'
}

export function durationFromParts(hours: string, minutes: string, seconds: string): number {
  return (whole(hours) * 3600 + whole(minutes) * 60 + whole(seconds)) * 1000
}

/** Leest de opgeslagen timers en maakt een timer die tijdens het sluiten afliep meteen klaar. */
export function parseTimers(raw: string | null, now = Date.now()): TimerItem[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const timers: TimerItem[] = []
  const seen = new Set<string>()
  for (const value of parsed) {
    if (!isRecord(value)) continue
    const id = typeof value.id === 'string' ? value.id.trim() : ''
    const name = typeof value.name === 'string' ? value.name.trim() : ''
    const duration = positive(value.duration)
    if (!id || seen.has(id) || !name || duration === null) continue

    const rawStatus =
      typeof value.status === 'string' && statuses.includes(value.status as TimerStatus)
        ? (value.status as TimerStatus)
        : 'idle'
    const createdAt = finite(value.createdAt) ?? now
    const rawEndsAt = finite(value.endsAt)
    const storedRemaining = finite(value.remaining)
    let status = rawStatus
    let remaining = storedRemaining === null ? duration : Math.max(0, storedRemaining)
    let endsAt: number | null = null

    if (status === 'running') {
      if (rawEndsAt === null) {
        status = 'paused'
        if (remaining <= 0) {
          status = 'done'
          remaining = 0
        }
      } else {
        const left = Math.max(0, rawEndsAt - now)
        if (left <= 0) {
          status = 'done'
          remaining = 0
        } else {
          remaining = left
          endsAt = rawEndsAt
        }
      }
    } else if (status === 'done') {
      remaining = 0
    } else if (status === 'idle') {
      remaining = duration
    } else if (remaining <= 0) {
      status = 'done'
      remaining = 0
    }

    seen.add(id)
    timers.push({ id, name, duration, remaining, endsAt, status, createdAt })
  }

  timers.sort((a, b) => a.createdAt - b.createdAt)
  return timers
}

function newId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    /* Een browser zonder crypto.randomUUID krijgt een gewone teller. */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function whole(value: string) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function positive(value: unknown): number | null {
  const number = finite(value)
  return number !== null && number > 0 ? number : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
