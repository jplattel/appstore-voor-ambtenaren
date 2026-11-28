import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  useUndoKeys,
  type Notice,
} from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { samplePdf } from '@shared/samplePdf'
import { useEffect, useRef, useState } from 'preact/hooks'
import './edit.css'
import type { PDFDocument } from 'pdf-lib'
import { exampleSources } from './example'
import {
  addBlankPage,
  createPdf,
  deletePage,
  extractPages,
  movePage,
  openPdf,
  pageSummaries,
  rotatePage,
  savePdf,
  zipPdfs,
  type PageSummary,
} from './editor'
import { renderPreviews } from './preview'
import { addFilePages, fileAccept, rejectMessage, sourceKind } from './sources'

export function App() {
  const [doc, setDoc] = useState<PDFDocument | null>(null)
  const [fileName, setFileName] = useState('document.pdf')
  const [pages, setPages] = useState<PageSummary[]>([])
  const [thumbs, setThumbs] = useState<string[]>([])
  const [hidden, setHidden] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const undoRef = useRef<Uint8Array[]>([])
  const redoRef = useRef<Uint8Array[]>([])
  const [, setHistoryTick] = useState(0)
  useUndoKeys(undo, redo)

  useEffect(() => {
    const stops = [
      setExampleFiller('merge', () => {
        if (busyRef.current) return false
        void (async () => {
          const brief = await samplePdf('brief.pdf', ['Brief'])
          const extra = await samplePdf('bijlage.pdf', ['Bijlage'])
          await loadFile(asFileList(brief, extra))
        })()
        return true
      }),
      setExampleFiller('split', () => {
        if (busyRef.current) return false
        void samplePdf('brief.pdf', ['Pagina 1', 'Pagina 2', 'Pagina 3', 'Pagina 4']).then(async (file) => {
          await loadFile(asFileList(file))
          setSelected(1)
          setNotice({ kind: 'info', text: 'brief.pdf heeft vier pagina’s. Pagina 2 is gekozen. Kies Splitsen na deze pagina.' })
        })
        return true
      }),
      setExampleFiller('sources', () => {
        if (busyRef.current) return false
        void exampleSources()
          .then((files) => loadFile(asFileList(...files)))
          .catch(() => setNotice({ kind: 'error', text: 'Kon het voorbeeld niet maken.' }))
        return true
      }),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [])
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!doc || doc.getPageCount() === 0) {
      setThumbs([])
      setHidden(0)
      return
    }
    let cancelled = false
    void savePdf(doc)
      .then((bytes) => renderPreviews(bytes))
      .then((preview) => {
        if (cancelled) return
        setThumbs(preview.urls)
        setHidden(preview.hidden)
      })
      .catch(() => {
        if (!cancelled) setThumbs([])
      })
    return () => {
      cancelled = true
    }
  }, [doc, revision])

  const historyLimit = 20

  async function snapshotBytes(target: PDFDocument) {
    try {
      return await savePdf(target)
    } catch {
      return null
    }
  }

  function pushUndo(bytes: Uint8Array) {
    undoRef.current.push(bytes)
    if (undoRef.current.length > historyLimit) undoRef.current.shift()
    redoRef.current = []
    setHistoryTick((value) => value + 1)
  }

  function clearHistory() {
    undoRef.current = []
    redoRef.current = []
    setHistoryTick((value) => value + 1)
  }

  async function replaceDoc(bytes: Uint8Array, message: Notice) {
    setBusy(true)
    try {
      const next = await openPdf(bytes)
      setSelected(null)
      await useDoc(next, message)
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de vorige stap niet terugzetten.',
      })
    } finally {
      setBusy(false)
      setHistoryTick((value) => value + 1)
    }
  }

  async function undo() {
    if (!doc || busyRef.current) return
    const current = await snapshotBytes(doc)
    if (!current) return
    const previous = undoRef.current.pop()
    if (!previous) return
    redoRef.current.push(current)
    await replaceDoc(previous, { kind: 'info', text: 'Laatste stap teruggedraaid.' })
  }

  async function redo() {
    if (!doc || busyRef.current) return
    const current = await snapshotBytes(doc)
    if (!current) return
    const next = redoRef.current.pop()
    if (!next) return
    undoRef.current.push(current)
    await replaceDoc(next, { kind: 'info', text: 'Stap opnieuw uitgevoerd.' })
  }

  function insertAt() {
    if (!doc || selected === null) return doc?.getPageCount() ?? 0
    return Math.min(selected + 1, doc.getPageCount())
  }

  async function useDoc(next: PDFDocument, message: Notice) {
    setDoc(next)
    setPages(pageSummaries(next))
    setRevision((value) => value + 1)
    setNotice(message)
  }

  async function loadFile(list: FileList | null) {
    const files = [...(list ?? [])]
    if (files.length === 1 && sourceKind(files[0]) === 'pdf') {
      await openPdfFile(files[0])
      return
    }
    await addFiles(list)
  }

  async function openPdfFile(file: File) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const next = await openPdf(await file.arrayBuffer())
      setFileName(file.name)
      setSelected(null)
      await useDoc(next, openedNotice(file.name, next.getPageCount()))
      clearHistory()
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon deze PDF niet openen.' })
    } finally {
      setBusy(false)
    }
  }

  async function ensureDoc() {
    if (doc) return doc
    const next = await createPdf()
    setDoc(next)
    setFileName('document.pdf')
    return next
  }

  async function blank() {
    setBusy(true)
    try {
      const before = doc ? await snapshotBytes(doc) : null
      const next = await ensureDoc()
      const index = next === doc ? insertAt() : 0
      addBlankPage(next, index)
      if (before) pushUndo(before)
      setSelected(index)
      await useDoc(next, { kind: 'info', text: `Lege pagina toegevoegd als pagina ${index + 1}.` })
    } finally {
      setBusy(false)
    }
  }

  async function addFiles(list: FileList | null) {
    const files = [...(list ?? [])]
    if (files.length === 0) return
    const known = files.filter((file) => sourceKind(file))
    const skipped = files.filter((file) => !sourceKind(file))
    if (known.length === 0) {
      setNotice({ kind: 'error', text: rejectMessage(files[0]) })
      return
    }
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    const created = !doc
    try {
      const before = doc ? await snapshotBytes(doc) : null
      const next = doc ?? (await createPdf())
      const index = created ? 0 : insertAt()
      const added = await appendFiles(next, known, index)
      if (added.pages === 0 || next.getPageCount() === 0) {
        setNotice(addedNotice(0, known, skipped, added.failed, added.notes, added.reason, created))
        return
      }
      if (created) {
        setFileName(downloadName(known.filter((file) => !added.failed.includes(file.name))))
        setSelected(null)
        clearHistory()
      } else {
        setSelected(index)
        if (before) pushUndo(before)
      }
      await useDoc(next, addedNotice(added.pages, known, skipped, added.failed, added.notes, added.reason, created))
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon die bestanden niet toevoegen.' })
    } finally {
      setBusy(false)
    }
  }

  async function appendFiles(target: PDFDocument, files: File[], index: number) {
    let at = index
    let pages = 0
    const failed: string[] = []
    const notes: string[] = []
    let reason: string | undefined
    for (const file of files) {
      try {
        const result = await addFilePages(target, file, at)
        pages += result.pages
        at += result.pages
        if (result.note) notes.push(result.note)
      } catch (cause) {
        failed.push(file.name)
        if (files.length === 1 && cause instanceof Error) reason = cause.message
      }
    }
    return { pages, failed, notes, reason }
  }

  async function change(action: () => void | Promise<void>, message: string) {
    if (!doc) return
    setBusy(true)
    try {
      const before = await snapshotBytes(doc)
      await action()
      if (before) pushUndo(before)
      await useDoc(doc, { kind: 'info', text: message })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet aanpassen.' })
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    if (!doc) return
    setBusy(true)
    try {
      const bytes = await savePdf(doc)
      const name = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  async function splitAfter() {
    if (!doc || selected === null || selected >= pages.length - 1) return
    setBusy(true)
    try {
      const stem = pdfStem(fileName)
      const first = await extractPages(doc, indexes(0, selected))
      const second = await extractPages(doc, indexes(selected + 1, pages.length - 1))
      const name = `${stem}-gesplitst.zip`
      downloadBlob(
        await zipPdfs([
          { name: `${stem}-deel-1.pdf`, bytes: new Uint8Array(first) },
          { name: `${stem}-deel-2.pdf`, bytes: new Uint8Array(second) },
        ]),
        name,
      )
      setNotice({
        kind: 'success',
        text: `${name} opgeslagen. Deel 1 loopt tot en met pagina ${selected + 1}, deel 2 is de rest.`,
      })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet splitsen.' })
    } finally {
      setBusy(false)
    }
  }

  async function splitEach() {
    if (!doc || pages.length < 2) return
    setBusy(true)
    try {
      const stem = pdfStem(fileName)
      const files = []
      for (let index = 0; index < pages.length; index += 1) {
        files.push({
          name: `${stem}-pagina-${index + 1}.pdf`,
          bytes: new Uint8Array(await extractPages(doc, [index])),
        })
      }
      const name = `${stem}-paginas.zip`
      downloadBlob(await zipPdfs(files), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen, met ${pages.length} losse pagina's.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet splitsen.' })
    } finally {
      setBusy(false)
    }
  }

  const place = selected === null || !doc ? 'aan het eind' : `na pagina ${selected + 1}`
  const splitProblem =
    selected === null
      ? 'Kies eerst een pagina. Splitsen na die pagina kan daarna.'
      : selected >= pages.length - 1
        ? 'Splitsen na de laatste pagina kan niet. Kies een eerdere pagina.'
        : null

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <div class="stack">
            <DropZone
              hint="Zet hier PDF's, afbeeldingen, Word- of Excel-bestanden neer, of begin met een lege pagina."
              label="Kies bestanden"
              accept={fileAccept}
              multiple
              onFiles={(files) => void loadFile(files)}
            />
            {doc ? (
              <section class="panel">
                <p>
                  {countLabel(pages.length)}. Nieuwe pagina's komen {place}.
                </p>
                <ul class="pages">
                  {pages.map((page, index) => (
                    <li key={index}>
                      <button
                        type="button"
                        class={`page${selected === index ? ' selected' : ''}`}
                        aria-pressed={selected === index}
                        onClick={() => setSelected(selected === index ? null : index)}
                      >
                        {thumbs[index] ? <img src={thumbs[index]} alt="" /> : <span class="thumb" />}
                        <span>
                          Pagina {index + 1}
                          <span class="meta">
                            {page.widthMm} × {page.heightMm} mm
                            {page.rotation ? `, ${page.rotation}°` : ''}
                          </span>
                        </span>
                      </button>
                      <span class="page-actions">
                        <button type="button" disabled={busy || index === 0} onClick={() => void change(() => { if (movePage(doc, index, -1)) setSelected(index - 1) }, 'Pagina verplaatst.')}>
                          Omhoog
                        </button>
                        <button type="button" disabled={busy || index === pages.length - 1} onClick={() => void change(() => { if (movePage(doc, index, 1)) setSelected(index + 1) }, 'Pagina verplaatst.')}>
                          Omlaag
                        </button>
                        <button type="button" disabled={busy} onClick={() => void change(() => rotatePage(doc, index), 'Pagina gedraaid.')}>
                          Draaien
                        </button>
                        <button type="button" class="secondary" disabled={busy} onClick={() => void change(() => { deletePage(doc, index); setSelected(null) }, 'Pagina verwijderd.')}>
                          Verwijderen
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                {hidden > 0 ? <p class="meta">Van de laatste {hidden} pagina's is geen voorbeeld gemaakt.</p> : null}
              </section>
            ) : null}
          </div>
        </div>
        <Sidebar title="Toevoegen en opslaan">
          <SidebarSection title="Geschiedenis">
            <div class="actions">
              <button
                type="button"
                class="secondary"
                disabled={busy || undoRef.current.length === 0}
                onClick={() => void undo()}
              >
                Terug
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy || redoRef.current.length === 0}
                onClick={() => void redo()}
              >
                Vooruit
              </button>
            </div>
            <p class="meta">
              Ctrl+Z gaat terug, Ctrl+Shift+Z vooruit. Toevoegen, verplaatsen, draaien en verwijderen staan in de
              geschiedenis.
            </p>
          </SidebarSection>
          <SidebarSection title="Toevoegen">
            <div class="actions">
              <button type="button" disabled={busy} onClick={() => void blank()}>
                Lege pagina
              </button>
              <FileButton secondary multiple accept={fileAccept} onFiles={(files) => void addFiles(files)}>
                Pagina's toevoegen
              </FileButton>
              <FileButton
                secondary
                accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
                onFiles={(files) => void addFiles(files)}
              >
                Van een afbeelding
              </FileButton>
            </div>
          </SidebarSection>
          <SidebarSection title="Opslaan en splitsen">
            <div class="actions">
              <button type="button" disabled={busy || pages.length === 0} onClick={() => void download()}>
                {busy ? 'Bezig…' : 'Opslaan'}
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy || splitProblem !== null}
                aria-describedby={splitProblem ? 'split-hint' : undefined}
                onClick={() => void splitAfter()}
              >
                Splitsen na deze pagina
              </button>
              <button type="button" class="secondary" disabled={busy || pages.length < 2} onClick={() => void splitEach()}>
                Elke pagina apart
              </button>
            </div>
            {splitProblem ? (
              <p class="meta" id="split-hint">
                {splitProblem}
              </p>
            ) : null}
          </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function countLabel(count: number) {
  return `${count} ${count === 1 ? 'pagina' : 'pagina\'s'}`
}

function openedNotice(name: string, pages: number): Notice {
  if (pages === 0) return { kind: 'warning', text: `${name} heeft geen pagina's.` }
  return { kind: 'info', text: `${name} heeft ${countLabel(pages)}.` }
}

function addedNotice(
  total: number,
  files: File[],
  skipped: File[],
  failed: string[],
  notes: string[],
  reason: string | undefined,
  created: boolean,
): Notice {
  const failedNames = new Set(failed)
  const kept = files.filter((file) => !failedNames.has(file.name))
  if (total === 0) {
    if (reason) return { kind: 'error', text: reason }
    return withExtra({ kind: 'error', text: 'Kon geen pagina\'s toevoegen.' }, failed, skipped, notes)
  }
  const lead = created
    ? kept.length > 1
      ? `${kept.length} bestanden samengevoegd, ${countLabel(total)}.`
      : `${kept[0]?.name ?? 'Het bestand'} staat in de PDF, ${countLabel(total)}.`
    : `${countLabel(total)} toegevoegd uit ${kept.length} ${kept.length === 1 ? 'bestand' : 'bestanden'}.`
  const kind = failed.length || skipped.length || notes.length ? 'warning' : created && kept.length === 1 ? 'info' : 'success'
  return withExtra({ kind, text: lead }, failed, skipped, notes)
}

function withExtra(notice: Notice, failed: string[], skipped: File[], notes: string[]): Notice {
  const extra = [failed.length ? `Niet gelukt: ${failed.join(', ')}.` : '', skipText(skipped), ...notes].filter(Boolean)
  if (extra.length === 0) return notice
  return { kind: notice.kind === 'error' ? 'error' : 'warning', text: `${notice.text} ${extra.join(' ')}` }
}

function skipText(files: File[]) {
  if (files.length === 0) return ''
  return files.map((file) => rejectMessage(file)).join(' ')
}

function downloadName(files: File[]) {
  if (files.length !== 1) return 'samengevoegd.pdf'
  const name = files[0].name
  if (name.toLowerCase().endsWith('.pdf')) return name
  const stem = name.replace(/\.[^.]+$/, '').trim() || 'document'
  return `${stem}.pdf`
}

function pdfStem(fileName: string) {
  return fileName.replace(/\.pdf$/i, '') || 'document'
}

function indexes(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}
