/* Rekenwerk op geluid als gewone Float32-arrays, zonder browser-objecten.
   Zo kan hetzelfde werk zowel in de app als in de tests draaien. Alle
   bewerkingen geven een nieuwe Clip terug en laten het origineel staan, zodat
   ongedaan maken alleen een eerdere Clip hoeft terug te zetten. */

export type Clip = {
  sampleRate: number
  channels: Float32Array<ArrayBuffer>[]
  length: number
}

export type Selection = { start: number; end: number }

export type WavePeak = { min: number; max: number }

export type FadeDirection = 'in' | 'out'

export function cloneClip(clip: Clip): Clip {
  return {
    sampleRate: clip.sampleRate,
    channels: clip.channels.map((channel) => channel.slice()),
    length: clip.length,
  }
}

export function fromAudioBuffer(buffer: AudioBuffer): Clip {
  const channels: Float32Array<ArrayBuffer>[] = []
  for (let index = 0; index < buffer.numberOfChannels; index += 1) {
    channels.push(buffer.getChannelData(index).slice())
  }
  return { sampleRate: buffer.sampleRate, channels, length: buffer.length }
}

export function toAudioBuffer(context: BaseAudioContext, clip: Clip): AudioBuffer {
  const buffer = context.createBuffer(clip.channels.length, clip.length, clip.sampleRate)
  clip.channels.forEach((channel, index) => {
    buffer.copyToChannel(channel, index)
  })
  return buffer
}

export function durationOf(clip: Clip): number {
  return clip.length / clip.sampleRate
}

export function validSelection(length: number, selection: Selection | null): Selection | null {
  if (!selection) return null
  const start = Math.max(0, Math.min(length, Math.round(selection.start)))
  const end = Math.max(0, Math.min(length, Math.round(selection.end)))
  if (end <= start) return null
  return { start, end }
}

function rangeFor(clip: Clip, selection: Selection | null): Selection {
  return validSelection(clip.length, selection) ?? { start: 0, end: clip.length }
}

export function trimToSelection(clip: Clip, selection: Selection | null): Clip {
  const range = validSelection(clip.length, selection)
  if (!range) throw new Error('Selecteer eerst een stuk geluid.')
  const length = range.end - range.start
  return {
    sampleRate: clip.sampleRate,
    channels: clip.channels.map((channel) => channel.slice(range.start, range.end)),
    length,
  }
}

export function deleteSelection(clip: Clip, selection: Selection | null): Clip {
  const range = validSelection(clip.length, selection)
  if (!range) throw new Error('Selecteer eerst een stuk geluid.')
  const length = clip.length - (range.end - range.start)
  const channels = clip.channels.map((channel) => {
    const out = new Float32Array(length)
    out.set(channel.subarray(0, range.start), 0)
    out.set(channel.subarray(range.end), range.start)
    return out
  })
  return { sampleRate: clip.sampleRate, channels, length }
}

export function applyGain(clip: Clip, selection: Selection | null, gain: number): Clip {
  if (!Number.isFinite(gain) || gain < 0) throw new Error('Het volume moet een getal vanaf nul zijn.')
  const range = rangeFor(clip, selection)
  const out = cloneClip(clip)
  for (const channel of out.channels) {
    for (let index = range.start; index < range.end; index += 1) {
      channel[index] = (channel[index] ?? 0) * gain
    }
  }
  return out
}

export function peakOf(clip: Clip, selection: Selection | null = null): number {
  const range = rangeFor(clip, selection)
  let peak = 0
  for (const channel of clip.channels) {
    for (let index = range.start; index < range.end; index += 1) {
      const value = Math.abs(channel[index] ?? 0)
      if (value > peak) peak = value
    }
  }
  return peak
}

export function normalizeClip(clip: Clip, selection: Selection | null, target = 0.95): Clip {
  if (!(target > 0) || !Number.isFinite(target)) throw new Error('Het doelvolume klopt niet.')
  const peak = peakOf(clip, selection)
  if (peak <= 0) return cloneClip(clip)
  return applyGain(clip, selection, target / peak)
}

export function fadeClip(clip: Clip, selection: Selection | null, direction: FadeDirection): Clip {
  const range = rangeFor(clip, selection)
  const count = range.end - range.start
  const out = cloneClip(clip)
  if (count < 2) return out
  for (const channel of out.channels) {
    for (let offset = 0; offset < count; offset += 1) {
      const share = offset / (count - 1)
      const factor = direction === 'in' ? share : 1 - share
      const index = range.start + offset
      channel[index] = (channel[index] ?? 0) * factor
    }
  }
  return out
}

export function reverseClip(clip: Clip, selection: Selection | null): Clip {
  const range = rangeFor(clip, selection)
  const out = cloneClip(clip)
  for (const channel of out.channels) {
    let left = range.start
    let right = range.end - 1
    while (left < right) {
      const swap = channel[left]
      channel[left] = channel[right]
      channel[right] = swap
      left += 1
      right -= 1
    }
  }
  return out
}

/** De pieken per beeldpunt op de golfvorm, over alle kanalen samen. */
export function waveformPeaks(clip: Clip, buckets: number): WavePeak[] {
  const count = Math.max(1, Math.floor(buckets))
  const peaks: WavePeak[] = []
  if (clip.length === 0) return [{ min: 0, max: 0 }]
  for (let bucket = 0; bucket < count; bucket += 1) {
    const start = Math.floor((bucket * clip.length) / count)
    const end = Math.max(start + 1, Math.min(clip.length, Math.floor(((bucket + 1) * clip.length) / count)))
    let min = 0
    let max = 0
    for (const channel of clip.channels) {
      for (let index = start; index < end && index < clip.length; index += 1) {
        const value = channel[index] ?? 0
        if (value < min) min = value
        if (value > max) max = value
      }
    }
    peaks.push({ min, max })
  }
  return peaks
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const minutes = Math.floor(safe / 60)
  const rest = safe - minutes * 60
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`
}

/** Een gewone 16-bits PCM-WAV, met de kanalen om en om. */
export function encodeWav(clip: Clip): Uint8Array {
  const channelCount = clip.channels.length
  if (channelCount === 0) throw new Error('Dit geluid heeft geen kanaal.')
  const dataSize = clip.length * channelCount * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const text = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channelCount, true)
  view.setUint32(24, clip.sampleRate, true)
  const blockAlign = channelCount * 2
  view.setUint32(28, clip.sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let index = 0; index < clip.length; index += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const sample = Math.max(-1, Math.min(1, clip.channels[channel]?.[index] ?? 0))
      const value = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff)
      view.setInt16(offset, value, true)
      offset += 2
    }
  }
  return new Uint8Array(buffer)
}
