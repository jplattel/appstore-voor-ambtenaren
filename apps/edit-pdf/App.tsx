import {
  downloadBlob,
  DropZone,
  FileButton,
  Sidebar,
  SidebarSection,
  Status,
  usePasteFiles,
  useUndoKeys,
  useUnsavedGuard,
  type Notice,
} from '@shared/_components'
import { asFileList, setExampleFiller } from '@shared/exampleFill'
import { openInApp, acceptHandoff } from '@shared/handoff'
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
  movePageTo,
  openPdf,
  pageSummaries,
  parseRanges,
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
  const [picked, setPicked] = useState<number[]>([])
  const pickAnchor = useRef<number | null>(null)
  const dragFrom = useRef<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [ranges, setRanges] = useState('')
  const [jump, setJump] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const openRef = useRef<(list: FileList | null) => Promise<void>>(async () => {})
  const undoRef = useRef<Uint8Array[]>([])
  const redoRef = useRef<Uint8Array[]>([])
  const [, setHistoryTick] = useState(0)
  useUndoKeys(undo, redo)
  useUnsavedGuard(doc !== null && undoRef.current.length > 0)
  // Een PDF uit het klembord komt net zo binnen als een gesleepte PDF.
  usePasteFiles((files) => {
    if (files.length > 0) void loadFile(asFileList(...files))
  })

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
          setPicked([1])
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

  /* Een andere app kan deze openen en het bestand meteen meegeven. */
  useEffect(() => acceptHandoff((files) => {
    if (files.length > 0) void openRef.current(asFileList(...files))
  }), [])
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
      setPicked([])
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
    const previous = undoRef.current.pop()
    if (!previous) return
    // Een lege PDF kan niet worden opgeslagen. Dan is er geen staat om naar
    // terug te keren, maar de stap terug zelf moet gewoon doorgaan: juist na
    // het verwijderen van de laatste pagina is Terug de uitweg.
    const current = await snapshotBytes(doc)
    if (current) redoRef.current.push(current)
    await replaceDoc(previous, { kind: 'info', text: 'Laatste stap teruggedraaid.' })
  }

  async function redo() {
    if (!doc || busyRef.current) return
    const next = redoRef.current.pop()
    if (!next) return
    const current = await snapshotBytes(doc)
    if (current) undoRef.current.push(current)
    await replaceDoc(next, { kind: 'info', text: 'Stap opnieuw uitgevoerd.' })
  }

  /* Waar een nieuwe pagina komt: na de hoogst gekozen pagina, of aan het eind
     als er niets gekozen is. */
  function insertAt() {
    const count = doc?.getPageCount() ?? 0
    if (picked.length === 0) return count
    return Math.min(Math.max(...picked) + 1, count)
  }

  function pick(index: number, event: MouseEvent) {
    if (event.shiftKey && pickAnchor.current !== null) {
      const from = Math.min(pickAnchor.current, index)
      const to = Math.max(pickAnchor.current, index)
      const range: number[] = []
      for (let at = from; at <= to; at += 1) range.push(at)
      setPicked(range)
      return
    }
    if (event.metaKey || event.ctrlKey) {
      pickAnchor.current = index
      setPicked((current) =>
        current.includes(index) ? current.filter((value) => value !== index) : [...current, index],
      )
      return
    }
    pickAnchor.current = index
    setPicked((current) => (current.length === 1 && current[0] === index ? [] : [index]))
  }

  async function rotatePicked() {
    if (!doc || picked.length === 0) return
    const count = picked.length
    await change(
      () => {
        for (const index of picked) rotatePage(doc, index)
      },
      { kind: 'info', text: count === 1 ? 'Pagina gedraaid.' : `${count} pagina's gedraaid.` },
    )
  }

  async function deletePicked() {
    if (!doc || picked.length === 0) return
    const count = picked.length
    // Van achter naar voren, anders schuiven de indexen van de rest op.
    const order = [...picked].sort((left, right) => right - left)
    await change(
      () => {
        for (const index of order) deletePage(doc, index)
        setPicked([])
      },
      { kind: 'info', text: count === 1 ? 'Pagina verwijderd.' : `${count} pagina's verwijderd.` },
    )
  }

  async function savePicked() {
    if (!doc || picked.length === 0) return
    setBusy(true)
    try {
      const stem = pdfStem(fileName)
      const order = [...picked].sort((left, right) => left - right)
      const bytes = await extractPages(doc, order)
      const name = `${stem}-keuze.pdf`
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), name)
      setNotice({ kind: 'success', text: `${name} opgeslagen, met ${countLabel(order.length)} uit dit document.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon die pagina\'s niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  function startDrag(index: number, event: DragEvent) {
    if (busy) return
    dragFrom.current = index
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', String(index))
    }
  }

  function overRow(index: number, event: DragEvent) {
    if (dragFrom.current === null || dragFrom.current === index) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    setDropAt(index)
  }

  async function dropOn(index: number) {
    const from = dragFrom.current
    dragFrom.current = null
    setDropAt(null)
    if (from === null || from === index || !doc) return
    await change(
      () => {
        if (movePageTo(doc, from, index)) setPicked([index])
      },
      { kind: 'info', text: 'Pagina verplaatst.' },
    )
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
  openRef.current = loadFile

  async function openPdfFile(file: File) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const next = await openPdf(await file.arrayBuffer())
      setFileName(file.name)
      setPicked([])
      setRanges('')
      setJump('')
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
      setPicked([index])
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
        setPicked([])
        clearHistory()
      } else {
        setPicked([index])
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

  async function change(action: () => void | Promise<void>, message: string | Notice) {
    if (!doc) return
    setBusy(true)
    try {
      const before = await snapshotBytes(doc)
      await action()
      if (before) pushUndo(before)
      await useDoc(doc, typeof message === 'string' ? { kind: 'info', text: message } : message)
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
      clearHistory()
      setNotice({ kind: 'success', text: `${name} opgeslagen.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet opslaan.' })
    } finally {
      setBusy(false)
    }
  }

  async function splitAfter() {
    if (!doc || single === null || single >= pages.length - 1) return
    setBusy(true)
    try {
      const stem = pdfStem(fileName)
      const first = await extractPages(doc, indexes(0, single))
      const second = await extractPages(doc, indexes(single + 1, pages.length - 1))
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
        text: `${name} opgeslagen. Deel 1 loopt tot en met pagina ${single + 1}, deel 2 is de rest.`,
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

  async function splitRanges() {
    if (!doc || busy) return
    const parsed = parseRanges(ranges, pages.length)
    if (!parsed.ok) {
      setNotice({ kind: 'error', text: parsed.error })
      return
    }
    setBusy(true)
    try {
      const stem = pdfStem(fileName)
      const parts: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = []
      for (let index = 0; index < parsed.parts.length; index += 1) {
        const part = parsed.parts[index]
        parts.push({
          name: `${stem}-deel-${index + 1}.pdf`,
          bytes: new Uint8Array(await extractPages(doc, indexes(part.from - 1, part.to - 1))),
        })
      }
      if (parts.length === 1) {
        downloadBlob(new Blob([parts[0].bytes], { type: 'application/pdf' }), parts[0].name)
        setNotice({
          kind: 'success',
          text: `${parts[0].name} opgeslagen, met ${rangeLabel(parsed.parts[0])}.`,
        })
      } else {
        const name = `${stem}-delen.zip`
        downloadBlob(await zipPdfs(parts), name)
        setNotice({ kind: 'success', text: `${name} opgeslagen, met ${parts.length} delen.` })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de PDF niet splitsen.' })
    } finally {
      setBusy(false)
    }
  }

  /* Naar een paginanummer springen: dezelfde keuze als erop klikken, en de rij
     komt in beeld. Zo hoef je bij een lang document niet te zoeken. */
  function goToPage() {
    const number = Number(jump)
    if (!Number.isInteger(number) || pages.length === 0) return
    const index = Math.min(Math.max(number, 1), pages.length) - 1
    setPicked([index])
    document.getElementById(`page-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setJump('')
  }

  /* Dezelfde PDF doorgeven aan een andere app, zonder eerst op te slaan. De
     app opent in een nieuw venster en krijgt het bestand meteen mee. */
  async function handOff(slug: string, app: string) {
    if (!doc || busyRef.current) return
    setBusy(true)
    try {
      const bytes = await savePdf(doc)
      const name = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`
      const outcome = await openInApp(slug, [
        new File([new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })], name, {
          type: 'application/pdf',
        }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar ${app} gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({ kind: 'warning', text: `Kon de PDF niet doorgeven. Open ${app} zelf en kies de PDF daar.` })
      }
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de PDF niet doorgeven.',
      })
    } finally {
      setBusy(false)
    }
  }

  // Splitsen hoort bij één pagina: met een reeks gekozen pagina's is niet
  // duidelijk waar de knip moet vallen.
  const single = picked.length === 1 ? picked[0] : null
  const place = picked.length === 0 || !doc ? 'aan het eind' : `na pagina ${Math.max(...picked) + 1}`
  const rangeResult = pages.length > 0 && ranges.trim() !== '' ? parseRanges(ranges, pages.length) : null
  const rangeHint =
    !rangeResult
      ? 'Vul reeksen in, bijvoorbeeld 1-3, 4-6 of 7.'
      : rangeResult.ok
        ? `${rangeResult.parts.length} ${rangeResult.parts.length === 1 ? 'deel' : 'delen'}: ${rangeResult.parts.map(rangeLabel).join(', ')}.`
        : rangeResult.error
  const splitProblem =
    picked.length === 0
      ? 'Kies eerst een pagina. Splitsen na die pagina kan daarna.'
      : single === null
        ? 'Kies één pagina om na te splitsen.'
        : single >= pages.length - 1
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
                {picked.length > 0 ? (
                  <div class="page-pick">
                    <span class="page-pick-count">
                      {picked.length === 1 ? 'Pagina gekozen' : `${picked.length} pagina's gekozen`}
                    </span>
                    <button type="button" disabled={busy} onClick={() => void rotatePicked()}>
                      Draaien
                    </button>
                    <button type="button" class="secondary" disabled={busy} onClick={() => void savePicked()}>
                      Bewaar als nieuwe PDF
                    </button>
                    <button type="button" class="secondary" disabled={busy} onClick={() => void deletePicked()}>
                      Verwijderen
                    </button>
                    <button type="button" class="secondary" disabled={busy} onClick={() => setPicked([])}>
                      Wissen
                    </button>
                  </div>
                ) : (
                  <p class="meta">
                    Sleep aan de greep om een pagina te verplaatsen. Met Shift klik je een reeks pagina's aan en met
                    Ctrl of Cmd zet je losse pagina's erbij.
                  </p>
                )}
                {pages.length > 1 ? (
                  <div class="page-jump">
                    <label class="field">
                      Ga naar pagina
                      <input
                        type="number"
                        min={1}
                        max={pages.length}
                        value={jump}
                        placeholder={`1-${pages.length}`}
                        onInput={(event) => setJump(event.currentTarget.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return
                          event.preventDefault()
                          goToPage()
                        }}
                      />
                    </label>
                    <button type="button" class="secondary" disabled={busy || jump.trim() === ''} onClick={goToPage}>
                      Ga
                    </button>
                  </div>
                ) : null}
                <ul class="pages">
                  {pages.map((page, index) => (
                    <li
                      key={index}
                      id={`page-${index}`}
                      class={dropAt === index ? 'drop-target' : undefined}
                      onDragOver={(event) => overRow(index, event)}
                      onDragLeave={() => setDropAt((at) => (at === index ? null : at))}
                      onDrop={(event) => {
                        event.preventDefault()
                        void dropOn(index)
                      }}
                    >
                      <span
                        class="page-grip"
                        draggable={!busy}
                        title="Sleep om te verplaatsen"
                        aria-hidden="true"
                        onDragStart={(event) => startDrag(index, event)}
                        onDragEnd={() => {
                          dragFrom.current = null
                          setDropAt(null)
                        }}
                      >
                        ⋮
                      </span>
                      <button
                        type="button"
                        class={`page${picked.includes(index) ? ' selected' : ''}`}
                        aria-pressed={picked.includes(index)}
                        onClick={(event) => pick(index, event)}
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
                        <button type="button" disabled={busy || index === 0} onClick={() => void change(() => { if (movePage(doc, index, -1)) setPicked([index - 1]) }, 'Pagina verplaatst.')}>
                          Omhoog
                        </button>
                        <button type="button" disabled={busy || index === pages.length - 1} onClick={() => void change(() => { if (movePage(doc, index, 1)) setPicked([index + 1]) }, 'Pagina verplaatst.')}>
                          Omlaag
                        </button>
                        <button type="button" disabled={busy} onClick={() => void change(() => rotatePage(doc, index), 'Pagina gedraaid.')}>
                          Draaien
                        </button>
                        <button type="button" class="secondary" disabled={busy} onClick={() => void change(() => { deletePage(doc, index); setPicked([]) }, 'Pagina verwijderd.')}>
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
            <label class="field">
              Delen als reeksen
              <input
                value={ranges}
                placeholder={pages.length > 1 ? `bijv. 1-${Math.ceil(pages.length / 2)}, ${Math.ceil(pages.length / 2) + 1}-${pages.length}` : 'bijv. 1-3, 4-6'}
                disabled={busy || pages.length === 0}
                onInput={(event) => setRanges(event.currentTarget.value)}
              />
            </label>
            <div class="actions">
              <button
                type="button"
                class="secondary"
                disabled={busy || !rangeResult?.ok}
                onClick={() => void splitRanges()}
              >
                Splitsen in reeksen
              </button>
            </div>
            <p class={rangeResult && !rangeResult.ok ? 'meta range-error' : 'meta'}>{rangeHint}</p>
            {splitProblem ? (
              <p class="meta" id="split-hint">
                {splitProblem}
              </p>
            ) : null}
          </SidebarSection>
          <SidebarSection title="Doorgeven">
            <div class="actions">
              <button
                type="button"
                class="secondary"
                disabled={busy || !doc || pages.length === 0}
                onClick={() => void handOff('pdf-tekenen', 'PDF tekenen')}
              >
                Teken op deze PDF
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy || !doc || pages.length === 0}
                onClick={() => void handOff('pdf-verkleinen', 'PDF verkleinen')}
              >
                Open in PDF verkleinen
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy || !doc || pages.length === 0}
                onClick={() => void handOff('zwart-lakken', 'Zwart lakken')}
              >
                Zwart lakken
              </button>
              <button
                type="button"
                class="secondary"
                disabled={busy || !doc || pages.length === 0}
                onClick={() => void handOff('pdf-concept', 'PDF concept')}
              >
                Concept stempelen
              </button>
            </div>
            <p class="meta">Opent de app en geeft deze PDF meteen mee.</p>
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

function rangeLabel(part: { from: number; to: number }) {
  return part.from === part.to ? `pagina ${part.from}` : `pagina's ${part.from}-${part.to}`
}

function indexes(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}
