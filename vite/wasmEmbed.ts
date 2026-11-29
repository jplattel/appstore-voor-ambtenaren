import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

export function wasmEmbed(): Plugin {
  return {
    name: 'wasm-embed',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0]
      const embedded = ['.wasm', '.wasm.gz', '.onnx', '.ttf']
      if (!embedded.some((extension) => file.endsWith(extension))) return null
      const base64 = readFileSync(file).toString('base64')
      return `export default ${JSON.stringify(base64)}`
    },
  }
}
