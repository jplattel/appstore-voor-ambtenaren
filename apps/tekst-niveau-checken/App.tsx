import { FileButton, Sidebar, SidebarSection, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { acceptHandoff } from '@shared/handoff'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { analyze, longSentenceWords, longWordLetters, type Analysis } from './analyze'
import './check.css'
import { readTextFile } from './read'
import { exampleText } from './sample'

const countFormat = new Intl.NumberFormat('nl-NL')
const decimalFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 })

export function App() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const busyRef = useRef(false)
  busyRef.current = busy

  const analysis = useMemo(() => analyze(text), [text])

  useEffect(() => {
    return setExampleFiller('default', () => {
      if (busyRef.current) return false
      setText(exampleText)
      setNotice({ kind: 'info', text: 'Voorbeeldtekst geplaatst. Pas hem gerust aan.' })
      return true
    })
  }, [])

  /* Een andere app kan deze openen en een tekst meegeven, bijvoorbeeld een
     selectie uit een CSV. Die komt in hetzelfde vak als bij Open een bestand. */
  useEffect(
    () =>
      acceptHandoff((files) => {
        const file = files[0]
        if (file) void openFile(file)
      }),
    [],
  )

  async function openFile(file: File) {
    if (busyRef.current) return
    setBusy(true)
    setNotice(null)
    try {
      const content = await readTextFile(file)
      setText(content)
      const word = content.trim().split(/\s+/).length
      setNotice({ kind: 'success', text: `${file.name} geopend · ${countFormat.format(word)} woorden.` })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon dit bestand niet lezen.' })
    } finally {
      setBusy(false)
    }
  }

  function openList(list: FileList | null) {
    const file = [...(list ?? [])][0]
    if (file) void openFile(file)
  }

  function clear() {
    setText('')
    setNotice(null)
  }

  return (
    <div class="stack">
      <div class="sidebar-layout">
        <div class="sidebar-main">
          <section class="panel">
            <label class="field">
              Je tekst
              <textarea
                class="text-input"
                value={text}
                rows={14}
                placeholder="Plak hier een brief, besluit, notitie of ander stuk."
                onInput={(event) => setText(event.currentTarget.value)}
              />
            </label>
            <p class="actions">
              <FileButton
                accept=".txt,.text,.md,.markdown,.mdown,.mkd,.mkdn,.rst,.log,.csv,.tsv,.json,.xml,.html,.htm,.yml,.yaml,.srt,.vtt,.tex,.docx,.pdf,text/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                secondary
                onFiles={openList}
              >
                {busy ? 'Bezig…' : 'Open een bestand'}
              </FileButton>
              <button type="button" class="secondary" disabled={text === ''} onClick={clear}>
                Leegmaken
              </button>
            </p>
            <p class="meta">
              {countFormat.format(analysis.words)} woorden · {countFormat.format(analysis.characters)} tekens
            </p>
          </section>

          {analysis.words > 0 ? (
            <>
              <section class="panel">
                <ul class="tiles">
                  <li class="tile">
                    <strong>{countFormat.format(analysis.words)}</strong>
                    <span>woorden</span>
                  </li>
                  <li class="tile">
                    <strong>{countFormat.format(analysis.sentences)}</strong>
                    <span>zinnen</span>
                  </li>
                  <li class="tile">
                    <strong>{decimalFormat.format(analysis.averageSentence)}</strong>
                    <span>woorden per zin</span>
                  </li>
                  <li class="tile">
                    <strong>{analysis.readingMinutes} min</strong>
                    <span>leestijd</span>
                  </li>
                </ul>
              </section>

              {analysis.longSentences.length > 0 ? (
                <section class="panel">
                  <h2 class="panel-title">
                    Lange zinnen <span class="meta">({analysis.longSentenceTotal})</span>
                  </h2>
                  <p class="meta">
                    Een zin van {longSentenceWords} woorden of meer is vaak te lang. Kijk of er een punt in kan.
                    {analysis.longSentenceTotal > analysis.longSentences.length
                      ? ` Hier staan de ${analysis.longSentences.length} langste.`
                      : ''}
                  </p>
                  <ol class="findings">
                    {analysis.longSentences.map((sentence, index) => (
                      <li key={index}>
                        <q>{sentence.text}</q>
                        <span class="meta">{sentence.words} woorden</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {analysis.jargon.length > 0 ? (
                <section class="panel">
                  <h2 class="panel-title">
                    Ambtelijke woorden <span class="meta">({analysis.jargonTotal})</span>
                  </h2>
                  <ul class="findings jargon">
                    {analysis.jargon.map((item) => (
                      <li key={item.term}>
                        <strong>{item.term}</strong>
                        <span class="arrow" aria-hidden="true">
                          →
                        </span>
                        {item.suggestion}
                        <span class="meta">×{item.count}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {analysis.longWords.length > 0 ? (
                <section class="panel">
                  <h2 class="panel-title">
                    Lange woorden <span class="meta">({analysis.longWordTotal})</span>
                  </h2>
                  <p class="meta">
                    {analysis.longWordTotal}× een woord van {longWordLetters} letters of meer. Hier staan de woorden die
                    het vaakst voorkomen.
                  </p>
                  <ul class="tags">
                    {analysis.longWords.map((item) => (
                      <li key={item.word}>
                        {item.word}
                        {item.count > 1 ? <span class="meta"> ×{item.count}</span> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {analysis.passiveSentences.length > 0 ? (
                <section class="panel">
                  <h2 class="panel-title">
                    Zinnen met 'worden' <span class="meta">({analysis.passiveTotal})</span>
                  </h2>
                  <p class="meta">
                    Dit kan passief of onpersoonlijk zijn. Wie doet het? Noem die persoon of dienst.
                    {analysis.passiveTotal > analysis.passiveSentences.length
                      ? ` Hier staan de eerste ${analysis.passiveSentences.length}.`
                      : ''}
                  </p>
                  <ol class="findings">
                    {analysis.passiveSentences.map((sentence, index) => (
                      <li key={index}>
                        <q>{sentence.text}</q>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </>
          ) : (
            <section class="panel">
              <p class="meta">
                Plak een tekst of open een bestand. De app telt woorden en zinnen en kijkt naar lange zinnen, lange
                woorden en ambtelijk taalgebruik. Alles blijft op dit apparaat.
              </p>
            </section>
          )}
        </div>

        <Sidebar title="Uitkomst" description="Een snelle indruk van hoe eenvoudig de tekst leest.">
          <SidebarSection title="Indruk">
            {analysis.short ? (
              <p class="meta">{analysis.gradeNote}</p>
            ) : (
              <div class={`score grade-${analysis.grade}`}>
                <p class="score-value">
                  {analysis.score}
                  <span>/100</span>
                </p>
                <p class="grade-label">{analysis.gradeLabel}</p>
                <div class="score-bar">
                  <span style={{ width: `${analysis.score}%` }} />
                </div>
                <p class="meta">{analysis.gradeNote}</p>
              </div>
            )}
          </SidebarSection>
          <SidebarSection title="Wat valt op">
            <ul class="observations">
              {observations(analysis).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </SidebarSection>
        </Sidebar>
      </div>
      <Status notice={notice} />
    </div>
  )
}

function observations(analysis: Analysis) {
  if (analysis.words === 0) return ['Nog geen tekst om te beoordelen.']
  if (analysis.short) return [analysis.gradeNote]

  const points: string[] = [`Gemiddeld ${decimalFormat.format(analysis.averageSentence)} woorden per zin.`]
  if (analysis.longSentenceTotal > 0) {
    points.push(
      `${analysis.longSentenceTotal} ${analysis.longSentenceTotal === 1 ? 'zin is' : 'zinnen zijn'} langer dan ${longSentenceWords} woorden.`,
    )
  }
  if (analysis.jargonTotal > 0) {
    points.push(`${analysis.jargonTotal}× ambtelijk taalgebruik.`)
  }
  if (analysis.longWordTotal > 0) {
    points.push(`${analysis.longWordTotal} lange ${analysis.longWordTotal === 1 ? 'woord' : 'woorden'}.`)
  }
  if (analysis.passiveTotal > 0) {
    points.push(`${analysis.passiveTotal} ${analysis.passiveTotal === 1 ? 'zin met' : 'zinnen met'} 'worden'.`)
  }
  if (points.length === 1) {
    points.push('Geen lange zinnen of ambtelijke woorden gevonden.')
  }
  return points
}
