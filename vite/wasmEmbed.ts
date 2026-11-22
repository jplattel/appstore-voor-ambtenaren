import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

export function wasmEmbed(): Plugin {
  return {
    name: 'wasm-embed',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0]
      if (!file.endsWith('.wasm') && !file.endsWith('.wasm.gz') && !file.endsWith('.onnx')) return null
      const base64 = readFileSync(file).toString('base64')
      return `export default ${JSON.stringify(base64)}`
    },
  }
}
