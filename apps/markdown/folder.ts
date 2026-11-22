import { baseName, maxFiles, resolvePath, skippedPath, treeFromPaths, type TreeNode } from './tree'

export type WriteResult = { kind: 'written' } | { kind: 'download'; name: string; text: string }

export type Folder = {
  rootName: string
  tree: TreeNode[]
  writable: boolean
  truncated: boolean
  has: (path: string) => boolean
  read: (path: string) => Promise<string>
  write: (path: string, text: string) => Promise<WriteResult>
  imageUrl: (fromFile: string, src: string) => Promise<string | null>
}

const maxBytes = 2_000_000

type Stored = File | FileSystemFileHandle

type ItemWithEntry = DataTransferItem & {
  webkitGetAsEntry?: () => FileSystemEntry | null
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
}

type WritableHandle = FileSystemFileHandle & {
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
}

export function folderFromTexts(rootName: string, files: Record<string, string>): Folder {
  const original = new Map(Object.entries(files))
  const edited = new Map<string, string>()
  return {
    rootName,
    tree: treeFromPaths([...original.keys()]),
    writable: false,
    truncated: false,
    has: (path) => original.has(path),
    async read(path) {
      const text = edited.get(path) ?? original.get(path)
      if (text === undefined) throw new Error('Bestand niet gevonden.')
      return text
    },
    async write(path, text) {
      if (!original.has(path)) throw new Error('Bestand niet gevonden.')
      edited.set(path, text)
      return { kind: 'download', name: baseName(path), text }
    },
    async imageUrl() {
      return null
    },
  }
}

export async function folderFromFileList(files: File[]) {
  const relatives = files.map((file) => file.webkitRelativePath || file.name)
  const roots = new Set(relatives.map((path) => path.split('/')[0]).filter((name) => name))
  const oneFolder = relatives.every((path) => path.includes('/')) && roots.size === 1
  const rootName = oneFolder ? [...roots][0] || 'Map' : 'Neergezette bestanden'
  const stored = new Map<string, File>()
  let truncated = false
  for (let index = 0; index < files.length; index += 1) {
    const relative = relatives[index] || files[index]?.name || ''
    const path = oneFolder ? relative.split('/').slice(1).join('/') : relative
    if (!path || skippedPath(path)) continue
    const file = files[index]
    if (!file) continue
    if (stored.size >= maxFiles) {
      truncated = true
      break
    }
    stored.set(path, file)
  }
  return finish(rootName, stored, false, truncated)
}

export async function folderFromTransfer(transfer: DataTransfer) {
  const dropped = await folderFromDroppedHandles(transfer)
  if (dropped) return dropped
  const entries = [...transfer.items]
    .filter((item) => item.kind === 'file')
    .map((item) => (item as ItemWithEntry).webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null)
  if (entries.length === 0) return folderFromFileList([...transfer.files])
  const stored = new Map<string, File>()
  const state = { truncated: false }
  const only = entries.length === 1 && entries[0]?.isDirectory ? (entries[0] as FileSystemDirectoryEntry) : null
  if (only) {
    await readDirectory(only, '', stored, state)
    return finish(only.name, stored, false, state.truncated)
  }
  for (const entry of entries) {
    if (state.truncated) break
    if (entry.isDirectory) await readDirectory(entry as FileSystemDirectoryEntry, entry.name, stored, state)
    else if (entry.isFile) await storeFile(entry as FileSystemFileEntry, entry.name, stored, state)
  }
  return finish('Neergezette bestanden', stored, false, state.truncated)
}

export async function folderFromDirectory(directory: FileSystemDirectoryHandle) {
  const stored = new Map<string, FileSystemFileHandle>()
  const state = { truncated: false }
  await readHandle(directory, '', stored, state)
  return finish(directory.name, stored, true, state.truncated)
}

function finish(rootName: string, stored: Map<string, Stored>, writable: boolean, truncated: boolean): Folder {
  if (stored.size === 0) throw new Error(`${rootName} heeft geen bestanden.`)
  const edited = new Map<string, string>()
  return {
    rootName,
    tree: treeFromPaths([...stored.keys()]),
    writable,
    truncated,
    has: (path) => stored.has(path),
    async read(path) {
      const fresh = edited.get(path)
      if (fresh !== undefined) return fresh
      const item = stored.get(path)
      if (!item) throw new Error('Bestand niet gevonden.')
      return readText(await asFile(item))
    },
    async write(path, text) {
      const item = stored.get(path)
      if (!item) throw new Error('Bestand niet gevonden.')
      if (writable && !(item instanceof File)) {
        await allowWrite(item)
        const stream = await item.createWritable()
        await stream.write(text)
        await stream.close()
        edited.set(path, text)
        return { kind: 'written' }
      }
      edited.set(path, text)
      return { kind: 'download', name: baseName(path), text }
    },
    async imageUrl(fromFile, src) {
      const resolved = resolvePath(fromFile, src)
      if (!resolved) return null
      const item = stored.get(resolved)
      if (!item) return null
      try {
        const file = await asFile(item)
        if (!isImage(file)) return null
        return URL.createObjectURL(file)
      } catch {
        return null
      }
    },
  }
}

async function folderFromDroppedHandles(transfer: DataTransfer) {
  const items = [...transfer.items].filter((item) => item.kind === 'file') as ItemWithEntry[]
  if (!items.some((item) => typeof item.getAsFileSystemHandle === 'function')) return null
  const handles: FileSystemHandle[] = []
  for (const item of items) {
    try {
      const handle = await item.getAsFileSystemHandle?.()
      if (handle) handles.push(handle)
    } catch {
      return null
    }
  }
  if (handles.length === 0) return null
  const only = handles.length === 1 ? handles[0] : null
  if (only && isDirectoryHandle(only)) return folderFromDirectory(only)
  const stored = new Map<string, FileSystemFileHandle>()
  const state = { truncated: false }
  for (const handle of handles) {
    if (state.truncated) break
    if (isFileHandle(handle)) {
      if (stored.size >= maxFiles) {
        state.truncated = true
        break
      }
      stored.set(handle.name, handle)
    } else if (isDirectoryHandle(handle)) {
      await readHandle(handle, handle.name, stored, state)
    }
  }
  const rootName = only ? only.name : 'Neergezette bestanden'
  return finish(rootName, stored, true, state.truncated)
}

function isFileHandle(handle: FileSystemHandle): handle is FileSystemFileHandle {
  return handle.kind === 'file'
}

function isDirectoryHandle(handle: FileSystemHandle): handle is FileSystemDirectoryHandle {
  return handle.kind === 'directory'
}

async function allowWrite(handle: FileSystemFileHandle) {
  const target = handle as WritableHandle
  if (!target.queryPermission || !target.requestPermission) return
  if ((await target.queryPermission({ mode: 'readwrite' })) === 'granted') return
  if ((await target.requestPermission({ mode: 'readwrite' })) !== 'granted') {
    throw new Error('De browser mag het bestand niet wijzigen.')
  }
}

async function readHandle(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  stored: Map<string, FileSystemFileHandle>,
  state: { truncated: boolean },
) {
  if (state.truncated) return
  try {
    for await (const [name, handle] of directory.entries()) {
      if (state.truncated) return
      if (name === '.git' || name === 'node_modules' || name === '.DS_Store') continue
      const path = prefix ? `${prefix}/${name}` : name
      if (handle.kind === 'file') {
        if (stored.size >= maxFiles) {
          state.truncated = true
          return
        }
        stored.set(path, handle)
      } else {
        await readHandle(handle, path, stored, state)
      }
    }
  } catch {
    // Skip a directory the browser cannot list.
  }
}

async function readDirectory(dir: FileSystemDirectoryEntry, prefix: string, stored: Map<string, File>, state: { truncated: boolean }) {
  if (state.truncated) return
  const children = await readAll(dir.createReader())
  for (const child of children) {
    if (state.truncated) return
    if (child.name === '.git' || child.name === 'node_modules' || child.name === '.DS_Store') continue
    const path = prefix ? `${prefix}/${child.name}` : child.name
    if (child.isFile) await storeFile(child as FileSystemFileEntry, path, stored, state)
    else if (child.isDirectory) await readDirectory(child as FileSystemDirectoryEntry, path, stored, state)
  }
}

async function storeFile(entry: FileSystemFileEntry, path: string, stored: Map<string, File>, state: { truncated: boolean }) {
  if (skippedPath(path)) return
  if (stored.size >= maxFiles) {
    state.truncated = true
    return
  }
  stored.set(path, await fileFromEntry(entry))
}

function readAll(reader: FileSystemDirectoryReader) {
  return new Promise<FileSystemEntry[]>((resolve, reject) => {
    const all: FileSystemEntry[] = []
    const next = () => {
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all)
        else {
          all.push(...batch)
          next()
        }
      }, reject)
    }
    next()
  })
}

function fileFromEntry(entry: FileSystemFileEntry) {
  return new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject)
  })
}

async function readText(file: File) {
  if (file.size > maxBytes) throw new Error(`${file.name} is te groot om te openen.`)
  const text = await file.text()
  if (text.includes('\0')) throw new Error(`${file.name} is geen tekstbestand.`)
  return text
}

function asFile(item: Stored) {
  return item instanceof File ? item : item.getFile()
}

function isImage(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)
}
