import assert from 'node:assert/strict'
import {
  applyGain,
  cloneClip,
  deleteSelection,
  durationOf,
  encodeWav,
  fadeClip,
  formatTime,
  fromAudioBuffer,
  normalizeClip,
  peakOf,
  reverseClip,
  toAudioBuffer,
  trimToSelection,
  validSelection,
  waveformPeaks,
} from '../apps/geluidsbewerker/audio.ts'

const near = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} !== ${expected} (±${tolerance})`)
}
const nearArray = (actual, expected, tolerance = 1e-5) => {
  assert.equal(actual.length, expected.length)
  expected.forEach((value, index) => near(actual[index], value, tolerance))
}

const mono = (values, sampleRate = 1000) => ({
  sampleRate,
  channels: [Float32Array.from(values)],
  length: values.length,
})

{
  const clip = { sampleRate: 8000, length: 4, channels: [Float32Array.from([0, 1, -1, 0.5]), Float32Array.from([0.25, 0, 0, -0.25])] }
  assert.equal(durationOf(clip), 0.0005)
  const copy = cloneClip(clip)
  copy.channels[0][0] = 99
  assert.equal(clip.channels[0][0], 0)
  assert.deepEqual([...trimToSelection(clip, { start: 1, end: 3 }).channels[0]], [1, -1])
  assert.deepEqual([...trimToSelection(clip, { start: 1, end: 3 }).channels[1]], [0, 0])
  assert.throws(() => trimToSelection(clip, null), /Selecteer eerst/)
  assert.equal(trimToSelection(clip, { start: 0, end: 4 }).length, 4)
  const deleted = deleteSelection(clip, { start: 1, end: 3 })
  assert.deepEqual([...deleted.channels[0]], [0, 0.5])
  assert.deepEqual([...deleted.channels[1]], [0.25, -0.25])
  assert.equal(deleted.length, 2)
  assert.throws(() => deleteSelection(clip, { start: 2, end: 2 }), /Selecteer eerst/)

  const fakeBuffer = {
    sampleRate: 8000,
    length: 2,
    numberOfChannels: 2,
    getChannelData: (index) => (index === 0 ? Float32Array.from([0.25, 0.5]) : Float32Array.from([-0.25, -0.5])),
  }
  const fromBuffer = fromAudioBuffer(fakeBuffer)
  assert.equal(fromBuffer.sampleRate, 8000)
  assert.equal(fromBuffer.length, 2)
  nearArray([...fromBuffer.channels[0]], [0.25, 0.5])
  nearArray([...fromBuffer.channels[1]], [-0.25, -0.5])

  let copied = null
  const fakeContext = {
    createBuffer(channels, length, sampleRate) {
      assert.deepEqual([channels, length, sampleRate], [2, 2, 8000])
      return {
        copyToChannel(data, index) {
          copied = copied ?? []
          copied[index] = [...data]
        },
      }
    },
  }
  toAudioBuffer(fakeContext, fromBuffer)
  nearArray(copied[0], [0.25, 0.5])
  nearArray(copied[1], [-0.25, -0.5])
}

{
  const clip = mono([-0.5, 0.2, -1, 0.4, 0.5])
  assert.equal(peakOf(clip), 1)
  assert.equal(peakOf(clip, { start: 1, end: 3 }), 1)
  assert.equal(peakOf(clip, { start: 0, end: 1 }), 0.5)
  assert.equal(peakOf(mono([0, 0]), null), 0)

  const gained = applyGain(clip, { start: 1, end: 4 }, 0.5)
  nearArray([...gained.channels[0]], [-0.5, 0.1, -0.5, 0.2, 0.5])
  nearArray([...gained.channels[0]], [...clip.channels[0]].map((value, index) => (index >= 1 && index < 4 ? value * 0.5 : value)))
  assert.throws(() => applyGain(clip, null, -1), /volume/)

  const normalized = normalizeClip(clip, null)
  near(peakOf(normalized), 0.95)
  near(normalized.channels[0][0], -0.475)
  near(normalized.channels[0][4], 0.475)
  const normalizedSelection = normalizeClip(clip, { start: 0, end: 2 }, 0.5)
  near(peakOf(normalizedSelection, { start: 0, end: 2 }), 0.5)
  near(peakOf(normalizedSelection, { start: 2, end: 5 }), 1)
  assert.deepEqual([...normalizeClip(mono([0, 0]), null).channels[0]], [0, 0])

  const fadedIn = fadeClip(mono([1, 1, 1, 1, 1]), null, 'in')
  nearArray([...fadedIn.channels[0]], [0, 0.25, 0.5, 0.75, 1])
  const fadedOut = fadeClip(mono([1, 1, 1, 1, 1]), { start: 1, end: 4 }, 'out')
  nearArray([...fadedOut.channels[0]], [1, 1, 0.5, 0, 1])

  const reversed = reverseClip(clip, { start: 1, end: 4 })
  nearArray([...reversed.channels[0]], [-0.5, 0.4, -1, 0.2, 0.5])
  const reversedAll = reverseClip(clip, null)
  nearArray([...reversedAll.channels[0]], [0.5, 0.4, -1, 0.2, -0.5])

  assert.deepEqual(validSelection(10, null), null)
  assert.deepEqual(validSelection(10, { start: -5, end: 4.6 }), { start: 0, end: 5 })
  assert.deepEqual(validSelection(10, { start: 8, end: 3 }), null)

  const peaks = waveformPeaks(mono([-1, 0.5, 0.25, -0.75]), 2)
  assert.deepEqual(peaks, [{ min: -1, max: 0.5 }, { min: -0.75, max: 0.25 }])
  assert.deepEqual(waveformPeaks(mono([]), 4), [{ min: 0, max: 0 }])
  const smallPeaks = waveformPeaks(mono([0.4, -0.4]), 4)
  nearArray(smallPeaks.map((peak) => peak.max), [0.4, 0.4, 0, 0])
  nearArray(smallPeaks.map((peak) => peak.min), [0, 0, -0.4, -0.4])

  assert.equal(formatTime(0), '0:00.00')
  assert.equal(formatTime(9.5), '0:09.50')
  assert.equal(formatTime(61.5), '1:01.50')
  assert.equal(formatTime(Number.NaN), '0:00.00')
}

{
  const clip = {
    sampleRate: 8000,
    length: 2,
    channels: [Float32Array.from([0, 1]), Float32Array.from([-1, 0.5])],
  }
  const bytes = encodeWav(clip)
  assert.equal(bytes.length, 44 + 2 * 2 * 2)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (offset, length) => Buffer.from(bytes.subarray(offset, offset + length)).toString('latin1')
  assert.equal(text(0, 4), 'RIFF')
  assert.equal(text(8, 4), 'WAVE')
  assert.equal(text(12, 4), 'fmt ')
  assert.equal(text(36, 4), 'data')
  assert.equal(view.getUint32(4, true), 36 + 8)
  assert.equal(view.getUint16(20, true), 1)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), 8000)
  assert.equal(view.getUint32(28, true), 32000)
  assert.equal(view.getUint16(32, true), 4)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(view.getUint32(40, true), 8)
  assert.deepEqual(
    [0, 2, 4, 6].map((offset) => view.getInt16(44 + offset, true)),
    [0, -32768, 32767, 16384],
  )
  const clipped = encodeWav({ sampleRate: 8000, length: 2, channels: [Float32Array.from([2, -2])] })
  const clippedView = new DataView(clipped.buffer)
  assert.deepEqual([clippedView.getInt16(44, true), clippedView.getInt16(46, true)], [32767, -32768])
  assert.throws(() => encodeWav({ sampleRate: 8000, length: 0, channels: [] }), /geen kanaal/)
}

console.log('Geluidsbewerker audio regressions passed')
