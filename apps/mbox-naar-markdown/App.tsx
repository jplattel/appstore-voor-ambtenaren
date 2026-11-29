import {
  downloadBlob,
  DropZone,
  Sidebar,
  SidebarSection,
  Status,
  type Notice,
} from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import JSZip from 'jszip'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './mail.css'
import {
  parseMboxFiles,
  planNames,
  zipBaseName,
  type MailMessage,
  type NamePattern,
  type ParsedArchive,
} from './mbox'
import { markdownToHtml } from './render'
import { sampleMbox } from './sample'

type View = 'rendered' | 'source'
type ShownMessage = { message: MailMessage; index: number }

const maxFileBytes = 300 * 1024 * 1024
const listLimit = 500

export function App() {
  const [archive, setArchive] = useState<ParsedArchive | null>(null)
  const [selected, setSelected] = useState(0)
  const [pattern, setPattern] = useState<NamePattern>('date')
  const [includeIndex, setIncludeIndex] = useState(true)
  const [includeAttachments, setIncludeAttachments] = useState(false)
  const [view, setView] = useState<View>('rendered')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        void loadFiles([new File([sampleMbox], 'voorbeeld.mbox', { type: 'application/mbox' })])
        return true
      }),
    [],
  )

  const names = useMemo(() => planNames(archive?.messages ?? [], pattern), [archive, pattern])
  const selectedMessage = archive?.messages[selected] ?? null
  const selectedHtml = useMemo(() => markdownToHtml(selectedMessage?.markdown ?? ''), [selectedMessage])
  const attachmentCount = archive
    ? archive.messages.reduce((total, message) => total + message.attachments.length, 0)
    : 0
  const attachmentLabel = attachmentCount === 1 ? '1 bijlage' : `${attachmentCount} bijlagen`
  const messageCount = archive?.messages.length ?? 0
  const messageLabel = messageCount === 1 ? '1 bericht' : `${messageCount} berichten`
  const markdownLabel = messageCount === 1 ? '1 Markdown-bestand' : `${messageCount} Markdown-bestanden`

  const matches = useMemo<ShownMessage[]>(() => {
    if (!archive) return []
    const needle = query.trim().toLowerCase()
    return archive.messages
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => {
        if (needle === '') return true
        return [message.subject, message.from, message.to, message.dateText, message.messageId]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      })
  }, [archive, query])
  const shown = matches.slice(0, listLimit)

  async function loadFiles(files: File[]) {
    if (files.length === 0 || busyRef.current) return
    const tooBig = files.find((file) => file.size > maxFileBytes)
    if (tooBig) {
      setNotice({
        kind: 'error',
        text: `${tooBig.name} is groter dan 300 MB. Splits het archief en probeer het opnieuw.`,
      })
      return
    }

    busyRef.current = true
    setBusy(true)
    setProgress('Bestand lezen…')
    setNotice(null)
    try {
      const parsed = await parseMboxFiles(files, setProgress)
      if (parsed.messages.length === 0) {
        throw new Error('Geen berichten gevonden. Is dit wel een mbox-bestand?')
      }
      setArchive(parsed)
      setSelected(0)
      setPattern('date')
      setIncludeIndex(true)
      setIncludeAttachments(false)
      setView('rendered')
      setQuery('')
      const word = parsed.messages.length === 1 ? 'bericht' : 'berichten'
      const skipped =
        parsed.skipped > 0
          ? ` ${parsed.skipped} ${parsed.skipped === 1 ? 'bericht kon' : 'berichten konden'} niet worden gelezen.`
          : ''
      setNotice({
        kind: skipped ? 'warning' : 'success',
        text: `${parsed.messages.length} ${word} omgezet naar Markdown.${skipped}`,
      })
    } catch (cause) {
      setArchive(null)
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon het archief niet lezen.',
      })
    } finally {
      busyRef.current = false
      setBusy(false)
      setProgress('')
    }
  }

  async function downloadZip() {
    if (!archive || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setNotice({ kind: 'info', text: 'Zip maken…' })
    try {
      const zip = new JSZip()
      archive.messages.forEach((message, index) => zip.file(names[index], message.markdown))
      if (includeAttachments) {
        archive.messages.forEach((message, index) => {
          const folder = names[index].replace(/\.md$/i, '')
          for (const attachment of message.attachments) {
            zip.file(`bijlagen/${folder}/${attachment.name}`, attachment.bytes)
          }
        })
      }
      if (includeIndex) zip.file('index.md', indexFile(archive, names))
      const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      })
      const name = `${zipBaseName(archive.fileNames)}-markdown.zip`
      downloadBlob(blob, name)
      setNotice({
        kind: 'success',
        text: `${name} opgeslagen met ${markdownLabel.toLowerCase()}.`,
      })
    } catch {
      setNotice({ kind: 'error', text: 'Kon de zip niet maken.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function downloadOne() {
    if (!selectedMessage) return
    const name = names[selected]
    downloadBlob(new Blob([selectedMessage.markdown], { type: 'text/markdown;charset=utf-8' }), name)
    setNotice({ kind: 'success', text: `${name} opgeslagen.` })
  }

  /* Een bericht gaat rechtstreeks naar Zwart lakken, zonder eerst op te slaan.
     In een mail staan vaak namen, adressen en nummers die je niet wilt delen. */
  async function handOffRedact() {
    if (!selectedMessage || busyRef.current) return
    const name = names[selected]
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const outcome = await openInApp('zwart-lakken', [
        new File([selectedMessage.markdown], name, { type: 'text/markdown;charset=utf-8' }),
      ])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `${name} is naar Zwart lakken gestuurd.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: 'Kon het bericht niet doorgeven. Open Zwart lakken zelf en kies het Markdown-bestand daar.',
        })
      }
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon het bericht niet doorgeven.' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function clear() {
    if (busyRef.current) return
    setArchive(null)
    setSelected(0)
    setQuery('')
    setNotice(null)
  }

  return (
    <div class="stack mbox">
      {archive ? (
        <div class="sidebar-layout">
          <div class="sidebar-main">
            <section class="panel mail-preview">
              {selectedMessage ? (
                <>
                  <div class="mail-preview-head">
                    <div class="mail-title">
                      <h2>{selectedMessage.subject}</h2>
                      <p class="meta">{selectedMessage.from}</p>
                      <p class="meta">
                        {[selectedMessage.dateText, selectedMessage.to ? `aan ${selectedMessage.to}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div class="mail-view" role="group" aria-label="Weergave">
                      <button
                        type="button"
                        class={view === 'rendered' ? undefined : 'secondary'}
                        aria-pressed={view === 'rendered'}
                        onClick={() => setView('rendered')}
                      >
                        Opmaak
                      </button>
                      <button
                        type="button"
                        class={view === 'source' ? undefined : 'secondary'}
                        aria-pressed={view === 'source'}
                        onClick={() => setView('source')}
                      >
                        Bron
                      </button>
                    </div>
                  </div>

                  <p class="meta mail-name">
                    Wordt: <code>{names[selected]}</code>
                  </p>
                  {selectedMessage.attachments.length > 0 ? (
                    <p class="meta">
                      Bijlagen: {selectedMessage.attachments.map((attachment) => attachment.name).join(', ')}
                    </p>
                  ) : null}

                  <div class="mail-frame">
                    {view === 'rendered' ? (
                      <RenderedMarkdown html={selectedHtml} />
                    ) : (
                      <pre class="mail-source">{selectedMessage.markdown}</pre>
                    )}
                  </div>

                  <p class="actions mail-actions">
                    <button type="button" disabled={busy} onClick={downloadOne}>
                      Download dit bestand
                    </button>
                    <button type="button" class="secondary" disabled={busy} onClick={() => void downloadZip()}>
                      {busy ? 'Bezig…' : 'Download de zip'}
                    </button>
                    <button type="button" class="secondary" disabled={busy} onClick={() => void handOffRedact()}>
                      Zwart lakken
                    </button>
                  </p>
                </>
              ) : (
                <p>Kies links een bericht.</p>
              )}
            </section>
          </div>

          <Sidebar
            title="Archief"
            description={
              archive.fileNames.length === 1
                ? `${archive.fileNames[0]} · ${messageLabel}`
                : `${archive.fileNames.length} bestanden · ${messageLabel}`
            }
          >
            <SidebarSection title="Berichten">
              <label class="field">
                Filter
                <input
                  type="search"
                  value={query}
                  placeholder="onderwerp, afzender of datum"
                  onInput={(event) => setQuery(event.currentTarget.value)}
                />
              </label>
              {shown.length === 0 ? (
                <p class="meta">Geen berichten gevonden.</p>
              ) : (
                <ul class="mail-list">
                  {shown.map(({ message, index }) => (
                    <li key={message.id}>
                      <button
                        type="button"
                        class={`mail-pick${index === selected ? ' current' : ''}`}
                        aria-current={index === selected ? 'true' : undefined}
                        onClick={() => setSelected(index)}
                      >
                        <span class="mail-subject">{message.subject}</span>
                        <span class="mail-meta">
                          {message.dateText} · {message.from}
                        </span>
                        {message.attachments.length > 0 ? (
                          <span class="mail-meta">
                            {message.attachments.length}{' '}
                            {message.attachments.length === 1 ? 'bijlage' : 'bijlagen'}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {matches.length > shown.length ? (
                <p class="meta">
                  Alleen de eerste {shown.length} van {matches.length} berichten staan hier. Filter om te zoeken.
                </p>
              ) : null}
            </SidebarSection>

            <SidebarSection title="Bestandsnamen">
              <label class="field">
                Begin met
                <select
                  value={pattern}
                  onChange={(event) => setPattern(event.currentTarget.value as NamePattern)}
                >
                  <option value="date">Datum en onderwerp</option>
                  <option value="number">Volgnummer en onderwerp</option>
                  <option value="subject">Alleen onderwerp</option>
                </select>
              </label>
              <p class="meta">
                Het eerste bestand heet <code>{names[0] ?? '…'}</code>. Dubbele namen krijgen een nummer.
              </p>
            </SidebarSection>

            <SidebarSection title="Zip">
              <div class="mail-choices">
                <label class="mail-choice">
                  <input
                    type="checkbox"
                    checked={includeIndex}
                    onChange={(event) => setIncludeIndex(event.currentTarget.checked)}
                  />
                  index.md toevoegen
                </label>
                <label class="mail-choice">
                  <input
                    type="checkbox"
                    checked={includeAttachments}
                    disabled={attachmentCount === 0}
                    onChange={(event) => setIncludeAttachments(event.currentTarget.checked)}
                  />
                  Bijlagen ook in de zip
                  {attachmentCount > 0 ? ` (${attachmentCount})` : ' (geen)'}
                </label>
              </div>
              <p class="meta">
                {`${markdownLabel}${includeIndex ? ' en een index' : ''}${
                  includeAttachments && attachmentCount > 0 ? `, met ${attachmentLabel}` : ''
                }.`}
              </p>
              <div class="actions">
                <button type="button" disabled={busy} onClick={() => void downloadZip()}>
                  {busy ? 'Bezig…' : 'Download zip'}
                </button>
                <button type="button" class="secondary" disabled={busy} onClick={clear}>
                  Ander archief
                </button>
              </div>
            </SidebarSection>
          </Sidebar>
        </div>
      ) : (
        <>
          <DropZone
            hint="Zet een mbox-bestand neer, of kies er een. Het bestand blijft op deze computer."
            label="Kies een mbox-bestand"
            accept=".mbox,.mbx,.txt,application/mbox,message/rfc822"
            multiple
            onFiles={(files) => void loadFiles(files ? [...files] : [])}
          />
          <section class="panel">
            <p class="meta">
              Een mbox-bestand bevat een of meer e-mailberichten. De app maakt van elk bericht een
              Markdown-bestand. Bijlagen kunnen mee in de zip, maar staan nooit in het Markdown-bestand zelf.
            </p>
          </section>
        </>
      )}

      {progress ? (
        <p class="status info" aria-live="polite">
          {progress}
        </p>
      ) : null}
      <Status notice={notice} />
    </div>
  )
}

function RenderedMarkdown({ html }: { html: string }) {
  const node = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (node.current) node.current.innerHTML = html
  }, [html])
  return <div ref={node} class="prose mail-prose" aria-label="Voorbeeld van het Markdown-bestand" />
}

function indexFile(archive: ParsedArchive, names: string[]) {
  const title =
    archive.fileNames.length === 1 ? archive.fileNames[0].replace(/\.[^.]+$/, '') : 'Mbox-archief'
  const word = archive.messages.length === 1 ? 'bericht' : 'berichten'
  const lines = [
    `# ${title}`,
    '',
    `${archive.messages.length} ${word} omgezet naar Markdown.`,
    '',
  ]
  archive.messages.forEach((message, index) => {
    const label = message.subject.replace(/([\\[\]*_`])/g, '\\$1')
    lines.push(`- [${label}](<${names[index]}>) · ${message.from} · ${message.dateText}`)
  })
  return `${lines.join('\n')}\n`
}
