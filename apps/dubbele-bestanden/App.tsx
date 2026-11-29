import { downloadBlob, DropZone, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import './duplicates.css'
import { sourceFromFileList, sourceFromTransfer, type Source } from './read'
import { findDuplicates, formatSize, listName, reportCsv, reportText, summary, visiblePaths, type Report } from './scan'

export function App() {
  const [report, setReport] = useState<Report | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const loadId = useRef(0)
  const scanRef = useRef<(load: (onProgress: (count: number) => void) => Promise<Source>) => Promise<void>>(async () => {})
  busyRef.current = busy

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      const brief = new TextEncoder().encode('Korte brief.')
      const nota = new TextEncoder().encode('Nota 2024.')
      const source: Source = {
        rootName: 'post',
        files: [
          { path: 'brief.docx', file: new File([brief], 'brief.docx') },
          { path: 'kopie/brief.docx', file: new File([brief], 'brief.docx') },
          { path: '2024/nota.pdf', file: new File([nota], 'nota.pdf') },
          { path: '2024/archief/nota.pdf', file: new File([nota], 'nota.pdf') },
          { path: 'uniek.txt', file: new File(['Alleen deze tekst.'], 'uniek.txt') },
        ],
      }
      void scanRef.current(async () => source)
      return true
    })
  }, [])

  async function scan(load: (onProgress: (count: number) => void) => Promise<Source>) {
    const id = ++loadId.current
    let last = 0
    setBusy(true)
    setReport(null)
    setNotice({ kind: 'info', text: 'Lezen…' })
    const progress = (count: number) => {
      if (loadId.current !== id) return
      const now = Date.now()
      if (count > 1 && now - last < 100) return
      last = now
      setNotice({ kind: 'info', text: `Lezen… ${count.toLocaleString('nl-NL')}` })
    }
    try {
      const source = await load(progress)
      if (loadId.current !== id) return
      const found = await findDuplicates(source.rootName, source.files, (done, total) => {
        if (loadId.current !== id || total === 0) return
        setNotice({ kind: 'info', text: `Controleren… ${done.toLocaleString('nl-NL')} van ${total.toLocaleString('nl-NL')}` })
      })
      if (loadId.current !== id) return
      setReport(found)
      setNotice(null)
    } catch (cause) {
      if (loadId.current !== id) return
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon die map niet lezen.' })
    } finally {
      if (loadId.current === id) setBusy(false)
    }
  }
  scanRef.current = scan

  function save(kind: 'txt' | 'csv') {
    if (!report) return
    const name = listName(report.rootName, kind)
    const text = kind === 'txt' ? reportText(report) : reportCsv(report)
    const type = kind === 'txt' ? 'text/plain;charset=utf-8' : 'text/csv;charset=utf-8'
    downloadBlob(new Blob([text], { type }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.` })
  }

  /* Dezelfde CSV als de download meteen in CSV bekijken, om de groepen te
     filteren of er een selectie uit te bewaren. */
  async function viewCsv() {
    if (!report) return
    const name = listName(report.rootName, 'csv')
    const outcome = await openInApp('view-csv', [
      new File([reportCsv(report)], name, { type: 'text/csv;charset=utf-8' }),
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

  return (
    <div class="stack">
      <DropZone
        hint="Zet hier een map neer, of kies er een."
        label="Kies een map"
        directory
        onFiles={(files) => {
          if (files && files.length > 0) void scan((onProgress) => sourceFromFileList([...files], onProgress))
        }}
        onTransfer={(transfer) => {
          void scan((onProgress) => sourceFromTransfer(transfer, onProgress))
        }}
      />
      {report ? (
        <section class="panel">
          <p>{report.rootName}</p>
          <p>{summary(report)}</p>
          {report.groups.map((group, index) => {
            const visible = visiblePaths(group.paths)
            return (
              <div key={group.hash}>
                <p class="group-title">
                  Groep {index + 1} · {group.paths.length.toLocaleString('nl-NL')}{' '}
                  {group.paths.length === 1 ? 'bestand' : 'bestanden'} · {formatSize(group.size)}
                </p>
                <ul class="paths">
                  {visible.paths.map((path, pathIndex) => (
                    <li key={`${pathIndex}-${path}`}>{path}</li>
                  ))}
                </ul>
                {visible.extra > 0 ? <p class="meta">En nog {visible.extra.toLocaleString('nl-NL')} bestanden. Die staan wel in de lijst.</p> : null}
              </div>
            )
          })}
          <p class="actions">
            <button type="button" class="secondary" disabled={busy} onClick={() => save('txt')}>
              Lijst downloaden (.txt)
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={() => save('csv')}>
              Lijst downloaden (.csv)
            </button>
            <button type="button" class="secondary" disabled={busy} onClick={() => void viewCsv()}>
              Naar CSV bekijken
            </button>
          </p>
        </section>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}
