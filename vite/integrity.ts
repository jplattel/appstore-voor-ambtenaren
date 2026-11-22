import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const virtualId = 'virtual:integrity'
const resolvedId = '\0virtual:integrity'
const sizesId = 'virtual:sizes'
const resolvedSizesId = '\0virtual:sizes'

export function integrityMap(): Plugin {
  return {
    name: 'integrity-map',
    resolveId(id) {
      if (id === virtualId) return resolvedId
      return null
    },
    load(id) {
      if (id !== resolvedId) return null
      const file = path.resolve('build/integrity.json')
      const source =
        process.env.BUILD_TARGET === 'store' && existsSync(file) ? readFileSync(file, 'utf8') : '{}\n'
      return `export default ${source}`
    },
  }
}

// The size of each built app, in bytes, written by scripts/build.mjs next to the
// hashes. The store shows it before someone starts a download, which matters
// for the apps with a model of tens of megabytes in the file.
export function sizesMap(): Plugin {
  return {
    name: 'sizes-map',
    resolveId(id) {
      if (id === sizesId) return resolvedSizesId
      return null
    },
    load(id) {
      if (id !== resolvedSizesId) return null
      const file = path.resolve('build/sizes.json')
      const source =
        process.env.BUILD_TARGET === 'store' && existsSync(file) ? readFileSync(file, 'utf8') : '{}\n'
      return `export default ${source}`
    },
  }
}
