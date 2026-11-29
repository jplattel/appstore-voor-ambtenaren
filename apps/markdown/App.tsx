import type { ComponentChildren } from 'preact'
import { downloadBlob, DropZone, Status, useUnsavedGuard, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { exampleFiles } from './example'
import { folderFromDirectory, folderFromFileList, folderFromTexts, folderFromTransfer, type Folder } from './folder'
import { BoldIcon, CodeIcon, HeadingIcon, ItalicIcon, LinkIcon, ListIcon, NumberedIcon, ParagraphIcon, QuoteIcon, StrikeIcon } from './icons'
import './markdown.css'
import { escapeAttr, escapeHtml, htmlToMarkdown, markdownToHtml } from './render'
import { Preview, RichText, TreeList } from './surface'
import { baseName, counted, countFiles, isMarkdown, matchingFiles, maxFiles, resolvePath, type TreeNode } from './tree'

type Mode = 'source' | 'wysiwyg' | 'view'
type Pending = { kind: 'open'; path: string } | { kind: 'close' } | null

export function App() {
  const [folder, setFolder] = useState<Folder | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [path, setPath] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [richHtml, setRichHtml] = useState('')
  const [mode, setMode] = useState<Mode>('view')
  const [query, setQuery] = useState('')
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const [linking, setLinking] = useState(false)
  const [linkValue, setLinkValue] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const folderRef = useRef<Folder | null>(null)
  const pathRef = useRef<string | null>(null)
  const draftRef = useRef('')
  const modeRef = useRef<Mode>('view')
  const dirtyRef = useRef(false)
  const pendingRef = useRef<Pending>(null)
  const busyRef = useRef(false)
  const loadId = useRef(0)
  const readId = useRef(0)
  const sourceRef = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLDivElement | null>(null)
  const savedRange = useRef<Range | null>(null)
  const images = useRef<(src: string) => Promise<string | null>>(async () => null)
  const click = useRef<(event: Event) => void>(() => undefined)
  const edit = useRef<() => void>(() => undefined)
  const showRef = useRef<(loaded: Folder, filePath: string | null, text: string, note: Notice | null) => void>(() => undefined)
  folderRef.current = folder
  pathRef.current = path
  draftRef.current = draft
  modeRef.current = mode
  dirtyRef.current = dirty
  useUnsavedGuard(dirty)
  pendingRef.current = pending
  busyRef.current = busy
  images.current = (src) => {
    const current = folderRef.current
    const filePath = pathRef.current
    if (!current || !filePath) return Promise.resolve(null)
    return current.imageUrl(filePath, src)
  }
  edit.current = () => setDirty(true)

  function showFolder(loaded: Folder, filePath: string | null, text: string, note: Notice | null) {
    setFolder(loaded)
    setOpen(rootDirs(loaded.tree))
    setPath(filePath)
    setDraft(text)
    setRichHtml(markdownToHtml(text))
    setMode('view')
    setQuery('')
    setDirty(false)
    setPending(null)
    setLinking(false)
    setLinkValue('')
    setNotice(note)
  }
  showRef.current = showFolder

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        if (dirtyRef.current) {
          setNotice({ kind: 'warning', text: 'Sla eerst het geopende bestand op of verwerp de wijzigingen.' })
          return false
        }
        showRef.current(folderFromTexts('notulen', exampleFiles), 'notulen.md', exampleFiles['notulen.md'] ?? '', {
          kind: 'info',
          text: 'De map notulen staat klaar. Kies Bron of Opmaak om te bewerken.',
        })
        return true
      }),
    [],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      void save()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filtering = query.trim() !== ''
  const visible = useMemo(() => {
    if (!folder) return []
    return filtering ? matchingFiles(folder.tree, query) : folder.tree
  }, [folder, filtering, query])
  const counts = folder ? countFiles(folder.tree) : null

  async function loadFolder(next: Promise<Folder>) {
    const id = loadId.current + 1
    loadId.current = id
    setBusy(true)
    setNotice({ kind: 'info', text: 'Lezen…' })
    try {
      const loaded = await next
      if (loadId.current !== id) return
      const markdown = countFiles(loaded.tree).markdown
      const extra = [
        markdown === 0 ? 'Er staat geen Markdown in.' : '',
        loaded.truncated ? `Alleen de eerste ${maxFiles.toLocaleString('nl-NL')} bestanden staan in de boom.` : '',
      ]
        .filter(Boolean)
        .join(' ')
      showFolder(loaded, null, '', extra ? { kind: 'info', text: `${loaded.rootName} staat klaar. ${extra}` } : null)
    } catch (cause) {
      if (loadId.current !== id) return
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de map niet lezen.' })
    } finally {
      if (loadId.current === id) setBusy(false)
    }
  }

  async function openFile(nextPath: string, note: Notice | null = null) {
    const current = folderRef.current
    if (!current) return false
    const id = readId.current + 1
    readId.current = id
    setNotice({ kind: 'info', text: 'Lezen…' })
    try {
      const text = await current.read(nextPath)
      if (readId.current !== id) return false
      setPath(nextPath)
      setDraft(text)
      setRichHtml(markdownToHtml(text))
      setDirty(false)
      setPending(null)
      setLinking(false)
      setLinkValue('')
      setNotice(note)
      return true
    } catch (cause) {
      if (readId.current !== id) return false
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bestand niet openen.' })
      return false
    }
  }

  function requestOpen(next: string) {
    if (next === pathRef.current) return
    if (!folderRef.current?.has(next) || !isMarkdown(next)) return
    if (dirtyRef.current) {
      setPending({ kind: 'open', path: next })
      setNotice({ kind: 'warning', text: 'Dit bestand is gewijzigd. Sla het op of verwerp de wijzigingen.' })
      return
    }
    void openFile(next)
  }
  click.current = (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest('a')
    if (!anchor) return
    const href = anchor.getAttribute('href')
    if (!href || href.startsWith('#')) return
    if (/^(https?:|mailto:)/i.test(href)) return
    event.preventDefault()
    const filePath = pathRef.current
    if (!filePath) return
    const next = resolvePath(filePath, href)
    if (next && isMarkdown(next)) requestOpen(next)
    else setNotice({ kind: 'warning', text: 'Die link wijst niet naar een Markdownbestand in deze map.' })
  }

  function requestClose() {
    if (dirtyRef.current) {
      setPending({ kind: 'close' })
      setNotice({ kind: 'warning', text: 'Dit bestand is gewijzigd. Sla het op of verwerp de wijzigingen.' })
      return
    }
    closeFolder()
  }

  function closeFolder() {
    setFolder(null)
    setOpen(new Set())
    setPath(null)
    setDraft('')
    setRichHtml('')
    setMode('view')
    setQuery('')
    setDirty(false)
    setPending(null)
    setLinking(false)
    setLinkValue('')
    setNotice(null)
  }

  function markdownNow() {
    if (modeRef.current === 'wysiwyg' && dirtyRef.current && box.current) return htmlToMarkdown(box.current.innerHTML)
    return draftRef.current
  }

  function showMode(next: Mode) {
    if (next === modeRef.current) return
    let text = draftRef.current
    if (modeRef.current === 'wysiwyg' && dirtyRef.current && box.current) {
      try {
        text = htmlToMarkdown(box.current.innerHTML)
      } catch (cause) {
        setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de opmaak niet omzetten.' })
        return
      }
      setDraft(text)
    }
    if (next === 'wysiwyg') setRichHtml(markdownToHtml(text))
    setMode(next)
    setLinking(false)
  }

  async function save() {
    const current = folderRef.current
    const filePath = pathRef.current
    if (!current || !filePath || busyRef.current) return
    setBusy(true)
    try {
      const text = markdownNow()
      const result = await current.write(filePath, text)
      setDraft(text)
      setDirty(false)
      const saved: Notice =
        result.kind === 'download'
          ? { kind: 'success', text: `${result.name} gedownload.` }
          : { kind: 'success', text: `${baseName(filePath)} gewijzigd.` }
      if (result.kind === 'download') downloadBlob(new Blob([result.text], { type: 'text/markdown;charset=utf-8' }), result.name)
      const next = pendingRef.current
      setPending(null)
      if (next?.kind === 'open') await openFile(next.path, saved)
      else if (next?.kind === 'close') {
        closeFolder()
        setNotice(saved)
      } else setNotice(saved)
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bestand niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  /* Het bestand dat je nu bewerkt meteen aan een andere app geven, zonder
     eerst op te slaan. Zwart lakken haalt namen en nummers eruit; Tekstniveau
     checken kijkt hoe eenvoudig de tekst leest. */
  async function handOff(slug: string, app: string) {
    const filePath = pathRef.current
    if (!filePath || busyRef.current) return
    setBusy(true)
    try {
      const text = markdownNow()
      const name = baseName(filePath)
      const outcome = await openInApp(slug, [new File([text], name, { type: 'text/markdown;charset=utf-8' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar ${app} gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({ kind: 'warning', text: `Kon het bestand niet doorgeven. Open ${app} zelf en kies het daar.` })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bestand niet doorgeven.' })
    } finally {
      setBusy(false)
    }
  }

  async function discard() {    const next = pendingRef.current
    setPending(null)
    setLinking(false)
    if (next?.kind === 'close') {
      setDirty(false)
      closeFolder()
      return
    }
    setDirty(false)
    if (next?.kind === 'open') {
      await openFile(next.path)
      return
    }
    const filePath = pathRef.current
    if (!filePath) return
    const ok = await openFile(filePath)
    if (ok) setNotice({ kind: 'info', text: 'Wijzigingen verworpen.' })
  }

  function toggle(dirPath: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(dirPath)) next.delete(dirPath)
      else next.add(dirPath)
      return next
    })
  }

  function runCommand(command: string, value?: string) {
    box.current?.focus()
    document.execCommand(command, false, value)
    setDirty(true)
  }

  function formatBlock(tag: 'H1' | 'H2' | 'BLOCKQUOTE' | 'P') {
    box.current?.focus()
    if (!document.execCommand('formatBlock', false, tag)) document.execCommand('formatBlock', false, `<${tag.toLowerCase()}>`)
    setDirty(true)
  }

  function insertCode() {
    box.current?.focus()
    const text = window.getSelection()?.toString() ?? ''
    const escaped = escapeHtml(text)
    const html = text.includes('\n') ? `<pre><code>${escaped}</code></pre>` : `<code>${escaped || 'code'}</code>`
    document.execCommand('insertHTML', false, html)
    setDirty(true)
  }

  function rememberSelection() {
    const selection = window.getSelection()
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    savedRange.current = range && box.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null
  }

  function applyLink() {
    const href = usableHref(linkValue)
    if (!href) {
      setNotice({ kind: 'error', text: 'Vul een geldig adres in.' })
      return
    }
    const node = box.current
    node?.focus()
    const selection = window.getSelection()
    const range = savedRange.current
    if (range && selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    const selected = selection?.toString() ?? ''
    const linked = document.execCommand('createLink', false, href)
    if (!linked) {
      const label = escapeHtml(selected || href)
      document.execCommand('insertHTML', false, `<a href="${escapeAttr(href)}">${label}</a>`)
    }
    setLinking(false)
    setLinkValue('')
    setDirty(true)
  }

  async function pickWritable() {
    const picker = readWritePicker()
    if (!picker) return
    let directory: FileSystemDirectoryHandle
    try {
      directory = await picker({ mode: 'readwrite' })
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      setNotice({ kind: 'error', text: 'Kon de map niet openen.' })
      return
    }
    await loadFolder(folderFromDirectory(directory))
  }

  const summary = counts
    ? counts.markdown === counts.files
      ? `${folder?.rootName} · ${counted(counts.markdown, 'Markdownbestand', 'Markdownbestanden')}`
      : `${folder?.rootName} · ${counted(counts.markdown, 'Markdownbestand', 'Markdownbestanden')} van ${counted(counts.files, 'bestand', 'bestanden')}`
    : ''

  return (
    <div class="stack md">
      {folder ? (
        <section class="panel">
          <p>{summary}</p>
          <p class="meta">
            {folder.writable
              ? 'Je wijzigingen gaan naar het bestand in de map.'
              : 'Je wijzigingen worden gedownload als kopie. De map op de computer blijft zoals hij is.'}
          </p>
          {folder.truncated ? (
            <p class="meta">Alleen de eerste {maxFiles.toLocaleString('nl-NL')} bestanden staan in de boom.</p>
          ) : null}
          {counts && counts.markdown === 0 ? <p class="meta">Deze map heeft geen Markdownbestanden.</p> : null}
          <div class="workspace">
            <div class="tree-wrap">
              <label class="field">
                Filter
                <input
                  type="search"
                  value={query}
                  placeholder="notulen"
                  onInput={(event) => setQuery(event.currentTarget.value)}
                />
              </label>
              {visible.length === 0 ? (
                <p>Geen bestanden gevonden.</p>
              ) : (
                <TreeList nodes={visible} open={open} selected={path} flat={filtering} onToggle={toggle} onOpen={requestOpen} />
              )}
            </div>
            <div class="editor">
              {path ? (
                <>
                  <p class="editor-path">
                    <strong>{path}</strong>
                    {dirty ? ' · gewijzigd' : ''}
                  </p>
                  <p class="actions modes">
                    <button type="button" aria-pressed={mode === 'source'} class={mode === 'source' ? undefined : 'secondary'} onClick={() => showMode('source')}>
                      Bron
                    </button>
                    <button type="button" aria-pressed={mode === 'wysiwyg'} class={mode === 'wysiwyg' ? undefined : 'secondary'} onClick={() => showMode('wysiwyg')}>
                      Opmaak
                    </button>
                    <button type="button" aria-pressed={mode === 'view'} class={mode === 'view' ? undefined : 'secondary'} onClick={() => showMode('view')}>
                      Lezen
                    </button>
                    <button type="button" disabled={busy} onClick={() => void save()}>
                      {folder.writable ? 'Sla op in de map' : 'Download een kopie'}
                    </button>
                    {dirty ? (
                      <button type="button" class="secondary" disabled={busy} onClick={() => void discard()}>
                        Verwerpen
                      </button>
                    ) : null}
                    <button
                      type="button"
                      class="secondary"
                      disabled={busy}
                      onClick={() => void handOff('zwart-lakken', 'Zwart lakken')}
                    >
                      Zwart lakken
                    </button>
                    <button
                      type="button"
                      class="secondary"
                      disabled={busy}
                      onClick={() => void handOff('tekst-niveau-checken', 'Tekstniveau checken')}
                    >
                      Taalniveau checken
                    </button>
                  </p>
                  {mode === 'wysiwyg' ? (
                    <div class="toolbar">
                      <ToolButton label="Vet" onClick={() => runCommand('bold')}>
                        <BoldIcon />
                      </ToolButton>
                      <ToolButton label="Cursief" onClick={() => runCommand('italic')}>
                        <ItalicIcon />
                      </ToolButton>
                      <ToolButton label="Doorhalen" onClick={() => runCommand('strikeThrough')}>
                        <StrikeIcon />
                      </ToolButton>
                      <ToolButton label="Kop 1" onClick={() => formatBlock('H1')}>
                        <HeadingIcon level={1} />
                      </ToolButton>
                      <ToolButton label="Kop 2" onClick={() => formatBlock('H2')}>
                        <HeadingIcon level={2} />
                      </ToolButton>
                      <ToolButton label="Alinea" onClick={() => formatBlock('P')}>
                        <ParagraphIcon />
                      </ToolButton>
                      <ToolButton label="Lijst" onClick={() => runCommand('insertUnorderedList')}>
                        <ListIcon />
                      </ToolButton>
                      <ToolButton label="Genummerde lijst" onClick={() => runCommand('insertOrderedList')}>
                        <NumberedIcon />
                      </ToolButton>
                      <ToolButton label="Citaat" onClick={() => formatBlock('BLOCKQUOTE')}>
                        <QuoteIcon />
                      </ToolButton>
                      <ToolButton label="Code" onClick={insertCode}>
                        <CodeIcon />
                      </ToolButton>
                      <ToolButton label="Link" onMouseDown={() => rememberSelection()} onClick={() => setLinking(true)}>
                        <LinkIcon />
                      </ToolButton>
                    </div>
                  ) : null}
                  {mode === 'wysiwyg' && linking ? (
                    <div class="link-bar">
                      <label class="field">
                        Adres van de link
                        <input
                          value={linkValue}
                          placeholder="https://… of een bestand"
                          onInput={(event) => setLinkValue(event.currentTarget.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              applyLink()
                            }
                          }}
                        />
                      </label>
                      <p class="actions">
                        <button type="button" onClick={applyLink}>
                          Link invoegen
                        </button>
                        <button type="button" class="secondary" onClick={() => setLinking(false)}>
                          Annuleren
                        </button>
                      </p>
                    </div>
                  ) : null}
                  {mode === 'source' ? (
                    <textarea
                      ref={sourceRef}
                      class="source"
                      value={draft}
                      aria-label={`Bron van ${path}`}
                      spellcheck
                      onInput={(event) => {
                        setDraft(event.currentTarget.value)
                        setDirty(true)
                      }}
                      onKeyDown={(event) => {
                        if (wrapMarkup(event.currentTarget, event, setDraft)) setDirty(true)
                      }}
                    />
                  ) : null}
                  {mode === 'wysiwyg' ? <RichText html={richHtml} stamp={path} images={images} edit={edit} box={box} /> : null}
                  {mode === 'view' ? <Preview html={markdownToHtml(draft)} stamp={path} images={images} click={click} /> : null}
                </>
              ) : (
                <p>Kies een Markdownbestand in de boom.</p>
              )}
            </div>
          </div>
          <p class="actions">
            <button type="button" class="secondary" disabled={busy} onClick={requestClose}>
              Andere map
            </button>
          </p>
        </section>
      ) : (
        <DropZone
          hint={
            canPickFolder()
              ? 'Zet een map neer, of kies er een. Je wijzigingen gaan naar het bestand in de map. Er wordt niets geüpload.'
              : 'Zet een map neer, of kies er een. Er wordt niets geüpload.'
          }
          label="Kies een map"
          directory
          action={
            canPickFolder() ? (
              <button type="button" disabled={busy} onClick={() => void pickWritable()}>
                Kies een map
              </button>
            ) : undefined
          }
          onFiles={(files) => {
            if (!files || files.length === 0) return
            void loadFolder(folderFromFileList([...files]))
          }}
          onTransfer={(transfer) => {
            void loadFolder(folderFromTransfer(transfer))
          }}
        />
      )}
      <Status notice={notice} />
    </div>
  )
}

function ToolButton({
  label,
  children,
  onClick,
  onMouseDown,
}: {
  label: string
  children: ComponentChildren
  onClick: () => void
  onMouseDown?: () => void
}) {
  return (
    <button
      type="button"
      class="secondary icon"
      aria-label={label}
      title={label}
      onMouseDown={(event) => {
        event.preventDefault()
        onMouseDown?.()
      }}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function wrapMarkup(node: HTMLTextAreaElement, event: KeyboardEvent, setDraft: (value: string) => void) {
  if (!(event.metaKey || event.ctrlKey)) return false
  const key = event.key.toLowerCase()
  if (key !== 'b' && key !== 'i') return false
  event.preventDefault()
  const marker = key === 'b' ? '**' : '*'
  const start = node.selectionStart
  const end = node.selectionEnd
  const value = node.value
  setDraft(`${value.slice(0, start)}${marker}${value.slice(start, end)}${marker}${value.slice(end)}`)
  const caretStart = start + marker.length
  const caretEnd = end + marker.length
  requestAnimationFrame(() => {
    node.focus()
    node.selectionStart = caretStart
    node.selectionEnd = caretEnd
  })
  return true
}

function rootDirs(nodes: TreeNode[]) {
  return new Set(nodes.filter((node) => node.kind === 'dir').map((node) => node.path))
}

function usableHref(value: string) {
  const href = value.trim()
  if (href === '' || /^(javascript|data|vbscript):/i.test(href)) return null
  return href
}

function canPickFolder() {
  return window.isSecureContext && readWritePicker() !== null
}

function readWritePicker() {
  const picker = (window as Window & { showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker
  return typeof picker === 'function' ? picker.bind(window) : null
}
