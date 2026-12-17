import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  usePasteFiles,
  useUnsavedGuard,
  type Notice,
} from '@shared/_components'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  applyGain,
  deleteSelection,
  durationOf,
  encodeWav,
  fadeClip,
  formatTime,
  fromAudioBuffer,
  normalizeClip,
  reverseClip,
  toAudioBuffer,
  trimToSelection,
  validSelection,
  waveformPeaks,
  type Clip,
  type FadeDirection,
  type Selection,
} from './audio'

const accept = 'audio/*,.wav,.mp3,.ogg,.oga,.m4a,.aac,.flac,.opus,.webm'
const audioExtension = /\.(wav|mp3|ogg|oga|m4a|aac|flac|opus|webm)$/i
const maxBytes = 200 * 1024 * 1024
const maxHistory = 12

function isAudioFile(file: File) {
  return file.type.startsWith('audio/') || audioExtension.test(file.name)
}

export function App() {
  const [fileName, setFileName] = useState('geluid')
  const [clip, setClip] = useState<Clip | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [gain, setGain] = useState(100)
  const [canUndo, setCanUndo] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragAnchor = useRef<number | null>(null)
  const historyRef = useRef<Clip[]>([])
  const audioContextRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<AudioBufferSourceNode | null>(null)
  const animationRef = useRef<number | null>(null)
  const drawRef = useRef<() => void>(() => {})
  const loadRef = useRef<(file: File | undefined) => Promise<void>>(async () => {})
  const busyRef = useRef(false)
  busyRef.current = busy

  useUnsavedGuard(canUndo)

  const peaks = useMemo(() => (clip ? waveformPeaks(clip, 1200) : []), [clip])
  const duration = clip ? durationOf(clip) : 0
  const activeRange = clip ? validSelection(clip.length, selection) : null
  const hasClip = clip !== null

  function getAudioContext() {
    if (!audioContextRef.current) audioContextRef.current = new AudioContext()
    return audioContextRef.current
  }

  function clearPlayback() {
    const source = sourceRef.current
    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        /* al afgelopen */
      }
      try {
        source.disconnect()
      } catch {
        /* al losgekoppeld */
      }
      sourceRef.current = null
    }
    if (animationRef.current !== null) {
      window.cancelAnimationFrame(animationRef.current)
      animationRef.current = null
    }
  }

  function stopPlayback() {
    clearPlayback()
    setPlaying(false)
  }

  useEffect(() => {
    return () => {
      clearPlayback()
      const context = audioContextRef.current
      if (context) void context.close().catch(() => {})
    }
  }, [])

  usePasteFiles((files) => {
    const first = files.find(isAudioFile)
    if (first) void loadRef.current(first)
  })

  useEffect(() => {
    drawRef.current = () => {
      const canvas = canvasRef.current
      if (!canvas || !clip) return
      const rect = canvas.getBoundingClientRect()
      const width = Math.max(1, rect.width)
      const height = Math.max(1, rect.height)
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const pixelWidth = Math.max(1, Math.round(width * ratio))
      const pixelHeight = Math.max(1, Math.round(height * ratio))
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)

      const styles = window.getComputedStyle(document.documentElement)
      const color = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
      const line = color('--line', '#dfe3f2')
      const ink = color('--ink', '#22183b')
      const accent = color('--accent', '#3f66e6')
      const middle = height / 2
      const amplitude = height * 0.42

      context.strokeStyle = line
      context.lineWidth = 1
      context.beginPath()
      context.moveTo(0, middle)
      context.lineTo(width, middle)
      context.stroke()

      const step = width / Math.max(1, peaks.length)
      context.fillStyle = ink
      peaks.forEach((peak, index) => {
        const top = middle - Math.max(0, peak.max) * amplitude
        const bottom = middle - Math.min(0, peak.min) * amplitude
        context.fillRect(index * step, top, Math.max(1, step), Math.max(1, bottom - top))
      })

      const range = validSelection(clip.length, selection)
      if (range) {
        const x1 = (range.start / clip.length) * width
        const x2 = (range.end / clip.length) * width
        context.globalAlpha = 0.22
        context.fillStyle = accent
        context.fillRect(x1, 0, x2 - x1, height)
        context.globalAlpha = 1
        context.strokeStyle = accent
        context.lineWidth = 1
        context.beginPath()
        context.moveTo(x1, 0)
        context.lineTo(x1, height)
        context.moveTo(x2, 0)
        context.lineTo(x2, height)
        context.stroke()
      }

      if (clip.length > 0) {
        const x = (Math.max(0, Math.min(clip.length, playhead)) / clip.length) * width
        context.strokeStyle = accent
        context.lineWidth = 2
        context.beginPath()
        context.moveTo(x, 0)
        context.lineTo(x, height)
        context.stroke()
      }
    }
    drawRef.current()
  }, [clip, selection, playhead, peaks])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = new ResizeObserver(() => drawRef.current())
    resize.observe(canvas)
    const theme = new MutationObserver(() => drawRef.current())
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      theme.disconnect()
    }
  }, [hasClip])

  async function loadFile(file: File | undefined) {
    if (!file || busyRef.current) return
    if (!isAudioFile(file)) {
      setNotice({ kind: 'error', text: `${file.name} is geen audiobestand. Kies een WAV-, MP3-, OGG- of M4A-bestand.` })
      return
    }
    if (file.size > maxBytes) {
      setNotice({ kind: 'error', text: 'Dit bestand is te groot. Het maximum is 200 MB.' })
      return
    }
    busyRef.current = true
    setBusy(true)
    setNotice({ kind: 'info', text: `${file.name} lezen…` })
    try {
      const context = getAudioContext()
      const decoded = await context.decodeAudioData(await file.arrayBuffer())
      const next = fromAudioBuffer(decoded)
      clearPlayback()
      setPlaying(false)
      historyRef.current = []
      setCanUndo(false)
      setFileName(file.name)
      setClip(next)
      setSelection(null)
      setPlayhead(0)
      setGain(100)
      setNotice({
        kind: 'success',
        text: `${file.name} geladen: ${formatTime(durationOf(next))}, ${next.sampleRate.toLocaleString('nl-NL')} Hz, ${next.channels.length} ${
          next.channels.length === 1 ? 'kanaal' : 'kanalen'
        }.`,
      })
    } catch {
      setNotice({
        kind: 'error',
        text: `Kon ${file.name} niet als audio lezen. Kies een WAV-, MP3-, OGG- of M4A-bestand dat je browser aankan.`,
      })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  loadRef.current = loadFile

  function commitClip(next: Clip, message: string, keepSelection = false) {
    if (!clip) return
    stopPlayback()
    historyRef.current.push(clip)
    if (historyRef.current.length > maxHistory) historyRef.current.shift()
    setCanUndo(true)
    setClip(next)
    setPlayhead(0)
    setSelection((current) => (keepSelection ? validSelection(next.length, current) : null))
    setNotice({ kind: 'success', text: message })
  }

  function play() {
    if (!clip) return
    if (playing) {
      stopPlayback()
      return
    }
    const context = getAudioContext()
    void context.resume().catch(() => {})
    const range = validSelection(clip.length, selection)
    const start = range ? range.start : playhead >= clip.length ? 0 : Math.max(0, playhead)
    const end = range ? range.end : clip.length
    if (end <= start) {
      setPlayhead(0)
      return
    }
    clearPlayback()
    try {
      const source = context.createBufferSource()
      source.buffer = toAudioBuffer(context, clip)
      source.connect(context.destination)
      sourceRef.current = source
      const startedAt = context.currentTime
      const offset = start / clip.sampleRate
      const length = (end - start) / clip.sampleRate
      setPlaying(true)
      setPlayhead(start)
      source.onended = () => {
        if (sourceRef.current !== source) return
        sourceRef.current = null
        if (animationRef.current !== null) {
          window.cancelAnimationFrame(animationRef.current)
          animationRef.current = null
        }
        setPlaying(false)
        setPlayhead(end)
      }
      source.start(0, offset, length)
      const tick = () => {
        if (sourceRef.current !== source) return
        const current = start + (context.currentTime - startedAt) * clip.sampleRate
        setPlayhead(Math.min(end, Math.max(start, Math.round(current))))
        if (current < end) animationRef.current = window.requestAnimationFrame(tick)
      }
      animationRef.current = window.requestAnimationFrame(tick)
    } catch {
      clearPlayback()
      setPlaying(false)
      setNotice({ kind: 'error', text: 'Kon het geluid niet afspelen.' })
    }
  }

  function requireRange() {
    if (!clip) return null
    const range = validSelection(clip.length, selection)
    if (!range) {
      setNotice({ kind: 'error', text: 'Selecteer eerst een stuk geluid op de golfvorm of met de vakjes Vanaf en Tot.' })
      return null
    }
    return range
  }

  function cutSelection() {
    if (!clip) return
    const range = requireRange()
    if (!range) return
    commitClip(deleteSelection(clip, range), 'De selectie is geknipt.')
  }

  function keepSelection() {
    if (!clip) return
    const range = requireRange()
    if (!range) return
    commitClip(trimToSelection(clip, range), 'Alleen de selectie is overgebleven.')
  }

  function reverse() {
    if (!clip) return
    const range = validSelection(clip.length, selection)
    commitClip(reverseClip(clip, range), range ? 'De selectie is omgekeerd.' : 'Het hele bestand is omgekeerd.', Boolean(range))
  }

  function changeVolume() {
    if (!clip) return
    const range = validSelection(clip.length, selection)
    commitClip(applyGain(clip, range, gain / 100), `Volume ${gain}% toegepast.`, Boolean(range))
  }

  function normalize() {
    if (!clip) return
    const range = validSelection(clip.length, selection)
    commitClip(normalizeClip(clip, range), 'Het geluid is genormaliseerd.', Boolean(range))
  }

  function fade(direction: FadeDirection) {
    if (!clip) return
    const range = validSelection(clip.length, selection)
    commitClip(fadeClip(clip, range, direction), `Fade ${direction === 'in' ? 'in' : 'out'} toegepast.`, Boolean(range))
  }

  function undo() {
    if (!clip || historyRef.current.length === 0) return
    const previous = historyRef.current.pop()
    if (!previous) return
    stopPlayback()
    setClip(previous)
    setPlayhead(0)
    setSelection(null)
    setCanUndo(historyRef.current.length > 0)
    setNotice({ kind: 'success', text: 'Laatste wijziging ongedaan gemaakt.' })
  }

  function saveWav() {
    if (!clip) return
    const bytes = encodeWav(clip)
    const stem = fileName.replace(/\.[^.]+$/, '').trim() || 'geluid'
    const name = `${stem}-bewerkt.wav`
    downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'audio/wav' }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.` })
  }

  function selectAll() {
    if (!clip) return
    setSelection({ start: 0, end: clip.length })
  }

  function setSelectionSeconds(which: 'start' | 'end', raw: string) {
    if (!clip || raw.trim() === '') return
    const value = Number(raw)
    if (!Number.isFinite(value)) return
    const current = selection ?? { start: 0, end: clip.length }
    const sample = Math.max(0, Math.min(clip.length, Math.round(value * clip.sampleRate)))
    const next =
      which === 'start'
        ? { start: Math.min(sample, current.end), end: current.end }
        : { start: current.start, end: Math.max(sample, current.start) }
    setSelection(next.end > next.start ? next : null)
  }

  function sampleAt(clientX: number) {
    const canvas = canvasRef.current
    if (!canvas || !clip) return 0
    const rect = canvas.getBoundingClientRect()
    const share = (clientX - rect.left) / Math.max(1, rect.width)
    return Math.max(0, Math.min(clip.length, Math.round(share * clip.length)))
  }

  function beginDrag(event: PointerEvent) {
    if (!clip || !canvasRef.current) return
    event.preventDefault()
    stopPlayback()
    const sample = sampleAt(event.clientX)
    dragAnchor.current = sample
    try {
      canvasRef.current.setPointerCapture(event.pointerId)
    } catch {
      /* oude browser */
    }
    setSelection({ start: sample, end: sample })
    setPlayhead(sample)
  }

  function moveDrag(event: PointerEvent) {
    if (dragAnchor.current === null || !clip) return
    const sample = sampleAt(event.clientX)
    const anchor = dragAnchor.current
    setSelection({ start: Math.min(anchor, sample), end: Math.max(anchor, sample) })
  }

  function endDrag(event: PointerEvent) {
    if (dragAnchor.current === null) return
    const anchor = dragAnchor.current
    dragAnchor.current = null
    try {
      canvasRef.current?.releasePointerCapture(event.pointerId)
    } catch {
      /* oude browser */
    }
    const sample = sampleAt(event.clientX)
    if (!clip) return
    const clickThreshold = Math.max(1, Math.round(clip.sampleRate / 200))
    if (Math.abs(sample - anchor) < clickThreshold) {
      setSelection(null)
      setPlayhead(sample)
    } else {
      setSelection({ start: Math.min(anchor, sample), end: Math.max(anchor, sample) })
    }
  }

  if (!clip) {
    return (
      <div class="stack">
        <DropZone
          hint="Zet een audiobestand neer (WAV, MP3, OGG of M4A), of kies een bestand. Alles blijft op dit apparaat."
          label="Kies een audiobestand"
          accept={accept}
          onFiles={(files) => void loadFile(files?.[0])}
        />
        <Status notice={notice} />
      </div>
    )
  }

  return (
    <div class="sidebar-layout">
      <div class="sidebar-main">
        <section class="panel">
          <h2>Golfvorm</h2>
          <p class="meta">
            {fileName} · {formatTime(duration)} · {clip.sampleRate.toLocaleString('nl-NL')} Hz · {clip.channels.length}{' '}
            {clip.channels.length === 1 ? 'kanaal' : 'kanalen'}
          </p>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Golfvorm van het geluid"
            onPointerDown={beginDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              display: 'block',
              width: '100%',
              height: '180px',
              touchAction: 'none',
              cursor: 'crosshair',
              background: 'var(--paper)',
              border: '1px solid var(--line)',
              borderRadius: '0.5rem',
              boxSizing: 'border-box',
            }}
          />
          <p class="meta">
            Sleep over de golfvorm om een stuk te selecteren. Klik zonder te slepen om de afspeelkop te verzetten.
          </p>
          <p class="actions">
            <button type="button" disabled={busy} onClick={play}>
              {playing ? 'Stop' : activeRange ? 'Selectie afspelen' : 'Afspelen'}
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={selectAll}>
              Alles selecteren
            </button>
            <button type="button" class="secondary" disabled={busy || !activeRange} onClick={() => setSelection(null)}>
              Selectie wissen
            </button>
          </p>
          <p class="meta">
            {activeRange
              ? `Selectie: ${formatTime(activeRange.start / clip.sampleRate)} – ${formatTime(activeRange.end / clip.sampleRate)} (${formatTime(
                  (activeRange.end - activeRange.start) / clip.sampleRate,
                )}).`
              : 'Geen selectie: bewerkingen gelden voor het hele bestand.'}
          </p>
        </section>
        <Status notice={notice} />
      </div>
      <Sidebar title="Geluidsbewerker" description="Alles blijft op dit apparaat.">
        <SidebarSection title="Bestand">
          <p class="actions">
            <FileButton accept={accept} secondary disabled={busy} onFiles={(files) => void loadFile(files?.[0])}>
              Ander bestand
            </FileButton>
          </p>
          <p class="meta">
            {formatTime(duration)} · {clip.sampleRate.toLocaleString('nl-NL')} Hz · {clip.channels.length}{' '}
            {clip.channels.length === 1 ? 'kanaal' : 'kanalen'}
          </p>
        </SidebarSection>

        <SidebarSection title="Selectie" description="Laat leeg voor het hele bestand.">
          <label class="field">
            Vanaf (seconden)
            <input
              type="number"
              min="0"
              max={duration}
              step="0.01"
              value={activeRange ? (activeRange.start / clip.sampleRate).toFixed(2) : ''}
              placeholder="0"
              disabled={busy}
              onInput={(event) => setSelectionSeconds('start', event.currentTarget.value)}
            />
          </label>
          <label class="field">
            Tot (seconden)
            <input
              type="number"
              min="0"
              max={duration}
              step="0.01"
              value={activeRange ? (activeRange.end / clip.sampleRate).toFixed(2) : ''}
              placeholder={duration.toFixed(2)}
              disabled={busy}
              onInput={(event) => setSelectionSeconds('end', event.currentTarget.value)}
            />
          </label>
        </SidebarSection>

        <SidebarSection title="Bewerken" description="Geldt voor de selectie, of anders voor het hele bestand.">
          <p class="actions">
            <button type="button" disabled={busy || !activeRange} onClick={cutSelection}>
              Selectie knippen
            </button>
            <button type="button" class="secondary" disabled={busy || !activeRange} onClick={keepSelection}>
              Alleen selectie houden
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={reverse}>
              Omkeren
            </button>
          </p>
        </SidebarSection>

        <SidebarSection title="Volume en fade">
          <label class="field">
            Volume {gain}%
            <input
              type="range"
              min="0"
              max="200"
              step="5"
              value={gain}
              disabled={busy}
              onInput={(event) => setGain(Number(event.currentTarget.value))}
            />
          </label>
          <p class="actions">
            <button type="button" disabled={busy || gain === 100} onClick={changeVolume}>
              Volume toepassen
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={normalize}>
              Normaliseren
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={() => fade('in')}>
              Fade in
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={() => fade('out')}>
              Fade out
            </button>
          </p>
        </SidebarSection>

        <SidebarSection title="Bewaren">
          <p class="actions">
            <button type="button" disabled={busy} onClick={saveWav}>
              Bewaar WAV
            </button>
            <button type="button" class="secondary" disabled={busy || !canUndo} onClick={undo}>
              Ongedaan maken
            </button>
          </p>
          <p class="meta">Een 16-bits WAV-bestand; het origineel blijft ongewijzigd op je apparaat staan.</p>
        </SidebarSection>
      </Sidebar>
    </div>
  )
}
