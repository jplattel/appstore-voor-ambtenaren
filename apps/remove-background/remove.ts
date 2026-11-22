import { decodeBase64 } from '@shared/wasm/decode'
import * as ort from 'onnxruntime-web/wasm'
import wasmBase64 from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm'
import modelBase64 from './u2netp.onnx'

const size = 320
const mean = [0.485, 0.456, 0.406]
const std = [0.229, 0.224, 0.225]
const wasmFile = 'ort-wasm-simd.wasm'

let sessionPromise: Promise<ort.InferenceSession> | null = null

export function pngName(filename: string) {
  const stem = filename.replace(/\.[^.]+$/, '') || 'foto'
  return `${stem}.png`
}

export function detectImage(file: File) {
  const type = file.type
  if (type === 'image/png' || type === 'image/jpeg' || type === 'image/webp' || type === 'image/gif') return true
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return extension === 'png' || extension === 'jpg' || extension === 'jpeg' || extension === 'webp' || extension === 'gif'
}

export async function removeBackground(file: File): Promise<Blob> {
  const image = await loadImage(file)
  const session = await loadSession()
  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]
  if (!inputName || !outputName) throw new Error('Het model heeft geen invoer.')
  const tensor = new ort.Tensor('float32', imageTensor(image), [1, 3, size, size])
  const results = await session.run({ [inputName]: tensor })
  const output = results[outputName]
  const matte = output.data
  if (!(matte instanceof Float32Array) || matte.length < size * size) {
    throw new Error('Het model gaf geen masker terug.')
  }
  return pngBlob(image, matte.subarray(0, size * size))
}

function loadSession() {
  sessionPromise ??= createSession()
  return sessionPromise
}

// Het model wordt na het eerste beeld vast klaargezet, zodat de eerste klik
// niet hoeft te wachten. De bytes zitten al in dit bestand.
export function preload() {
  return loadSession().then(() => undefined)
}

async function createSession() {
  const wasm = decodeBase64(wasmBase64)
  const model = decodeBase64(modelBase64)
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true
  ort.env.wasm.proxy = false
  ort.env.wasm.wasmPaths = { [wasmFile]: `embedded:${wasmFile}` }
  const restoreFetch = serveEmbeddedWasm(wasm)
  try {
    return await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  } catch (error) {
    sessionPromise = null
    throw error
  } finally {
    restoreFetch()
  }
}

function serveEmbeddedWasm(bytes: Uint8Array) {
  const previous = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('embedded:')) {
      const copy = bytes.slice()
      return new Response(copy, { status: 200, headers: { 'Content-Type': 'application/wasm' } })
    }
    if (previous) return previous(input, init)
    throw new Error('Deze pagina laadt niets van internet.')
  }) as typeof fetch
  return () => {
    globalThis.fetch = previous
  }
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Kon de foto niet lezen.'))
    }
    image.src = url
  })
}

function imageTensor(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Kon de foto niet lezen.')
  context.drawImage(image, 0, 0, size, size)
  const pixels = context.getImageData(0, 0, size, size).data
  const tensor = new Float32Array(3 * size * size)
  const plane = size * size
  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      tensor[channel * plane + index] = (pixels[index * 4 + channel] / 255 - mean[channel]) / std[channel]
    }
  }
  return tensor
}

function pngBlob(image: HTMLImageElement, matte: Float32Array) {
  const width = image.naturalWidth
  const height = image.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return Promise.reject(new Error('Kon de PNG niet maken.'))
  context.drawImage(image, 0, 0)
  const pixels = context.getImageData(0, 0, width, height)
  const alpha = scaledMask(matte, width, height)
  for (let index = 0; index < alpha.length; index += 1) pixels.data[index * 4 + 3] = alpha[index]
  context.putImageData(pixels, 0, 0)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Kon de PNG niet maken.'))
    }, 'image/png')
  })
}

function scaledMask(matte: Float32Array, width: number, height: number) {
  let min = matte[0]
  let max = matte[0]
  for (const value of matte) {
    if (value < min) min = value
    if (value > max) max = value
  }
  const span = max - min || 1
  const small = document.createElement('canvas')
  small.width = size
  small.height = size
  const source = small.getContext('2d', { willReadFrequently: true })
  if (!source) throw new Error('Kon de PNG niet maken.')
  const mask = source.createImageData(size, size)
  for (let index = 0; index < size * size; index += 1) {
    const value = Math.round(((matte[index] - min) / span) * 255)
    mask.data[index * 4] = value
    mask.data[index * 4 + 1] = value
    mask.data[index * 4 + 2] = value
    mask.data[index * 4 + 3] = 255
  }
  source.putImageData(mask, 0, 0)
  const large = document.createElement('canvas')
  large.width = width
  large.height = height
  const target = large.getContext('2d', { willReadFrequently: true })
  if (!target) throw new Error('Kon de PNG niet maken.')
  target.imageSmoothingEnabled = true
  target.drawImage(small, 0, 0, width, height)
  const scaled = target.getImageData(0, 0, width, height).data
  const alpha = new Uint8ClampedArray(width * height)
  for (let index = 0; index < alpha.length; index += 1) alpha[index] = scaled[index * 4]
  return alpha
}
