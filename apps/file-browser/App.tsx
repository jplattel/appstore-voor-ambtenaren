import { downloadBlob, DropZone, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import './browser.css'
import {
  counted,
  downloadStem,
  makeFile,
  favoriteKey,
  finishNodes,
  formatCount,
  formatSize,
  listCsv,
  listText,
  loadFavorites,
  nodesToSave,
  nodesToShow,
  queryTerms,
  storageAvailable,
  storeFavorites,
  type Node,
} from './model'
import { saveNode, zipNodes } from './pack'
import { sourceFromFileList, sourceFromTransfer, type Source } from './read'

type View = 'folder' | 'favorites'

const rowLimit = 200

export function App() {
  const [source, setSource] = useState<Source | null>(null)
  const [dir, setDir] = useState('')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('folder')
  const [favorites, setFavorites] = useState<string[]>([])
  const [storageNote, setStorageNote] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const loadId = useRef(0)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(() => {
    const load = (mode: 'search' | 'favorites' | 'folder') => {
      if (busyRef.current) return false
      const nodes = finishNodes([
        makeFile('brief.docx', new File(['Korte brief.'], 'brief.docx', { type: 'application/octet-stream' })),
        makeFile('2024/nota.pdf', new File(['Nota 2024.'], 'nota.pdf', { type: 'application/pdf' })),
        makeFile('2024/lijst.pdf', new File(['Lijst 2024.'], 'lijst.pdf', { type: 'application/pdf' })),
      ])
      setSource({ rootName: 'post', nodes })
      setDir('')
      setQuery(mode === 'search' ? '2024 pdf' : '')
      setView(mode === 'favorites' ? 'favorites' : 'folder')
      setFavorites(mode === 'favorites' ? ['brief.docx'] : [])
      setStorageNote(null)
      setNotice({ kind: 'info', text: 'De map post staat klaar.' })
      return true
    }
    const stops = [
      setExampleFiller('search', () => load('search')),
      setExampleFiller('favorites', () => load('favorites')),
      setExampleFiller('list', () => load('folder')),
      setExampleFiller('zip', () => load('folder')),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])
  const favoriteSet = new Set(favorites)
  const terms = queryTerms(query)
  const favoritesOnly = view === 'favorites'
  const searching = terms.length > 0 || favoritesOnly
  const rows = source ? nodesToShow(source.nodes, dir, query, favoritesOnly, favoriteSet) : []
  const scope = source ? nodesToSave(source.nodes, dir, query, favoritesOnly, favoriteSet) : []
  const shown = rows.slice(0, rowLimit)
  const fileCount = scope.filter((node) => node.kind === 'file').length
  const key = source ? favoriteKey(source.rootName, source.nodes.filter((node) => node.kind === 'file').length, totalBytes(source.nodes)) : ''

  async function openSource(next: Promise<Source>) {
    const id = loadId.current + 1
    loadId.current = id
    setBusy(true)
    setNotice({ kind: 'info', text: 'Lezen…' })
    try {
      const loaded = await next
      if (loadId.current !== id) return
      const stored = loadFavorites(favoriteKey(loaded.rootName, loaded.nodes.filter((node) => node.kind === 'file').length, totalBytes(loaded.nodes)))
      setSource(loaded)
      setDir('')
      setQuery('')
      setView('folder')
      setFavorites(stored)
      setStorageNote(storageAvailable() ? null : 'Sterren blijven tot je deze pagina verlaat.')
      setNotice(null)
    } catch (cause) {
      if (loadId.current !== id) return
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon die neerzetting niet lezen.' })
    } finally {
      if (loadId.current === id) setBusy(false)
    }
  }

  function toggleFavorite(path: string) {
    if (!key) return
    const next = favoriteSet.has(path) ? favorites.filter((item) => item !== path) : [...favorites, path]
    setFavorites(next)
    if (!storeFavorites(key, next)) setStorageNote('Sterren blijven tot je deze pagina verlaat.')
  }

  async function saveList(kind: 'txt' | 'csv') {
    if (!source) return
    const stem = downloadStem(source.rootName)
    const text = kind === 'txt' ? listText(scope) : listCsv(scope)
    const type = kind === 'txt' ? 'text/plain;charset=utf-8' : 'text/csv;charset=utf-8'
    downloadBlob(new Blob([text], { type }), `${stem}.${kind}`)
    setNotice({ kind: 'success', text: `${stem}.${kind} opgeslagen.` })
  }

  /* Dezelfde lijst die de CSV-download maakt, meteen in CSV bekijken. Daar
     kun je filteren, kolommen uitzetten en een selectie doorgeven. */
  async function viewCsv() {
    if (!source || scope.length === 0) return
    const name = `${downloadStem(source.rootName)}.csv`
    const outcome = await openInApp('view-csv', [
      new File([listCsv(scope)], name, { type: 'text/csv;charset=utf-8' }),
    ])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `${name} is naar CSV bekijken gestuurd.` })
    } else if (outcome === 'same-tab') {
      // De andere app staat nu in deze tab; een melding is niet meer te zien.
      return
    } else {
      setNotice({
        kind: 'warning',
        text: 'Kon de lijst niet doorgeven. Kies Lijst downloaden (.csv) en open het bestand daar.',
      })
    }
  }

  async function saveZip() {
    if (!source) return
    setBusy(true)
    setNotice({ kind: 'info', text: 'Zip opslaan…' })
    try {
      const blob = await zipNodes(scope)
      const name = `${downloadStem(source.rootName)}.zip`
      downloadBlob(blob, name)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de zip niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  function openFolder(path: string) {
    setDir(path)
    setQuery('')
    setView('folder')
  }

  async function saveFile(node: Node) {
    if (!source || node.kind !== 'file') return
    try {
      saveNode(node)
      setNotice({ kind: 'success', text: `${node.name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bestand niet opslaan.' })
    }
  }

  const crumbs = dir ? dir.split('/').map((name, index, parts) => ({ name, path: parts.slice(0, index + 1).join('/') })) : []

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een map neer, of kies er een."
        label="Kies een map"
        directory
        onFiles={(files) => {
          if (files && files.length > 0) {
            void openSource(sourceFromFileList([...files], (count) => setNotice({ kind: 'info', text: `Lezen… ${formatCount(count)}` })))
          }
        }}
        onTransfer={(transfer) => {
          void openSource(sourceFromTransfer(transfer, (count) => setNotice({ kind: 'info', text: `Lezen… ${formatCount(count)}` })))
        }}
      />
      {source ? (
        <section class="panel">
          <p>
            {source.rootName} · {counted(source.nodes.filter((node) => node.kind === 'file').length, 'bestand', 'bestanden')}
            {totalBytes(source.nodes) > 0 ? ` · ${formatSize(totalBytes(source.nodes))}` : ''}
          </p>
          <label class="field">
            Zoek paden
            <input
              type="search"
              value={query}
              placeholder="2024 pdf"
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <p class="actions">
            <button type="button" class={view === 'folder' ? undefined : 'secondary'} onClick={() => setView('folder')}>
              {terms.length > 0 ? 'Alle treffers' : 'Deze map'}
            </button>
            <button type="button" class={view === 'favorites' ? undefined : 'secondary'} onClick={() => setView('favorites')}>
              Favorieten ({formatCount(favorites.length)})
            </button>
          </p>
          {searching ? null : (
            <p class="actions">
              <button type="button" class={dir === '' ? undefined : 'secondary'} onClick={() => setDir('')}>
                {source.rootName}
              </button>
              {crumbs.map((crumb) => (
                <button
                  key={crumb.path}
                  type="button"
                  class={crumb.path === dir ? undefined : 'secondary'}
                  onClick={() => setDir(crumb.path)}
                >
                  {crumb.name}
                </button>
              ))}
            </p>
          )}
          <p class="meta">
            {favoritesOnly
              ? `${counted(rows.length, 'gemarkeerd pad', 'gemarkeerde paden')}. Een gemarkeerde map bevat ook de bestanden erin.`
              : searching
                ? `${counted(rows.length, 'pad', 'paden')}. De lijst en de zip gebruiken die paden.`
                : `${counted(fileCount, 'bestand', 'bestanden')} in deze map, inclusief submappen.`}
            {rows.length > rowLimit ? ` De eerste ${formatCount(rowLimit)} staan op het scherm.` : ''}
          </p>
          <p class="meta">{storageNote ?? 'Sterren voor deze map worden in deze browser onthouden.'}</p>
          <ul class="rows">
            {shown.map((node) => (
              <li class="row" key={node.path}>
                {node.kind === 'folder' ? (
                  <button type="button" class="secondary" onClick={() => openFolder(node.path)}>
                    {node.name}/{searching ? ` · ${node.path}` : ''}
                  </button>
                ) : (
                  <p>
                    {node.name}
                    {node.size !== null ? ` · ${formatSize(node.size)}` : ''}
                    {searching ? ` · ${node.path}` : ''}
                  </p>
                )}
                <span class="actions">
                  {node.kind === 'file' ? (
                    <button type="button" class="secondary" onClick={() => void saveFile(node)}>
                      Opslaan
                    </button>
                  ) : null}
                  <button
                    type="button"
                    class={favoriteSet.has(node.path) ? undefined : 'secondary'}
                    onClick={() => toggleFavorite(node.path)}
                  >
                    {favoriteSet.has(node.path) ? 'Gemarkeerd' : 'Ster'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {rows.length === 0 ? <p>Geen paden gevonden.</p> : null}
          <p class="actions">
            <button type="button" class="secondary" disabled={busy || scope.length === 0} onClick={() => void saveList('txt')}>
              Lijst downloaden (.txt)
            </button>
            <button type="button" class="secondary" disabled={busy || scope.length === 0} onClick={() => void saveList('csv')}>
              Lijst downloaden (.csv)
            </button>
            <button type="button" class="secondary" disabled={busy || scope.length === 0} onClick={() => void viewCsv()}>
              Naar CSV bekijken
            </button>
            <button type="button" disabled={busy || fileCount === 0} onClick={() => void saveZip()}>
              {busy ? 'Bezig…' : 'Opslaan als zip'}
            </button>
          </p>
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

function totalBytes(nodes: Node[]) {
  return nodes.reduce((sum, node) => sum + (node.size ?? 0), 0)
}
