export const maxFiles = 8000

export type TreeFile = {
  kind: 'file'
  name: string
  path: string
  markdown: boolean
}

export type TreeDir = {
  kind: 'dir'
  name: string
  path: string
  children: TreeNode[]
}

export type TreeNode = TreeFile | TreeDir

const markdownName = /\.(md|markdown|mdown|mkd)$/i
const skippedDir = new Set(['.git', 'node_modules'])

export function isMarkdown(name: string) {
  return markdownName.test(name)
}

export function skippedPath(path: string) {
  const parts = path.split('/')
  if (parts.some((part) => skippedDir.has(part))) return true
  return parts[parts.length - 1] === '.DS_Store'
}

export function treeFromPaths(paths: string[]) {
  const root: MutableDir = { name: '', path: '', files: [], dirs: new Map() }
  for (const path of paths) {
    if (!path || skippedPath(path)) continue
    addPath(root, path)
  }
  return freeze(root)
}

export function countFiles(nodes: TreeNode[]) {
  let files = 0
  let markdown = 0
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.kind === 'dir') walk(node.children)
      else {
        files += 1
        if (node.markdown) markdown += 1
      }
    }
  }
  walk(nodes)
  return { files, markdown }
}

export function matchingFiles(nodes: TreeNode[], query: string) {
  const needle = query.trim().toLowerCase()
  const found: TreeFile[] = []
  if (!needle) return found
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.kind === 'dir') walk(node.children)
      else if (node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle)) found.push(node)
    }
  }
  walk(nodes)
  found.sort((a, b) => a.path.localeCompare(b.path, 'nl', { sensitivity: 'base' }))
  return found
}

export function resolvePath(fromFile: string, src: string) {
  const trimmed = src.trim()
  if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('//')) return null
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null
  const bare = trimmed.split('#')[0]?.split('?')[0] ?? ''
  if (bare === '') return null
  let decoded = bare
  try {
    decoded = decodeURIComponent(bare)
  } catch {
    decoded = bare
  }
  const stack = fromFile.split('/').slice(0, -1).filter((part) => part !== '')
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (stack.length === 0) return null
      stack.pop()
      continue
    }
    stack.push(part)
  }
  return stack.join('/')
}

export function baseName(path: string) {
  const name = path.split('/').pop()
  return name && name !== '' ? name : path
}

export function counted(count: number, singular: string, plural: string) {
  return `${count.toLocaleString('nl-NL')} ${count === 1 ? singular : plural}`
}

type MutableDir = {
  name: string
  path: string
  files: TreeFile[]
  dirs: Map<string, MutableDir>
}

function addPath(root: MutableDir, path: string) {
  const parts = path.split('/').filter((part) => part !== '' && part !== '.')
  const name = parts.pop()
  if (!name || parts.includes('..')) return
  let dir = root
  let current = ''
  for (const part of parts) {
    current = current ? `${current}/${part}` : part
    let next = dir.dirs.get(part)
    if (!next) {
      next = { name: part, path: current, files: [], dirs: new Map() }
      dir.dirs.set(part, next)
    }
    dir = next
  }
  const filePath = current ? `${current}/${name}` : name
  if (dir.files.some((file) => file.path === filePath)) return
  dir.files.push({ kind: 'file', name, path: filePath, markdown: isMarkdown(name) })
}

function freeze(dir: MutableDir): TreeNode[] {
  const dirs: TreeDir[] = [...dir.dirs.values()].map((child) => ({
    kind: 'dir',
    name: child.name,
    path: child.path,
    children: freeze(child),
  }))
  const nodes: TreeNode[] = [...dirs, ...dir.files]
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' })
  })
  return nodes
}
