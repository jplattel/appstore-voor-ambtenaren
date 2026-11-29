import { downloadBlob, Status, useUndoKeys, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { useEffect, useRef, useState } from 'preact/hooks'
import { winningLines } from './bingo'
import './bingo.css'
import { cardPdf } from './cardPdf'
import { deal, FREE_ID, mulberry32, type Call } from './calls'

const letters = ['B', 'I', 'N', 'G', 'O']

export function App() {
  const [card, setCard] = useState<Call[]>(() => deal())
  const [marked, setMarked] = useState<number[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  // Een nieuwe kaart of Wissen gooit alles weg wat je had aangekruist. Eén of
  // twee stappen terug is genoeg om dat ongedaan te maken, en goedkoper dan
  // elke aankruizing in de geschiedenis zetten: die zet je met dezelfde klik
  // terug.
  const pastRef = useRef<{ card: Call[]; marked: number[] }[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const markedSet = new Set(marked)
  markedSet.add(FREE_ID)
  const lines = winningLines(markedSet)
  const userMarks = marked.filter((id) => id !== FREE_ID)

  useEffect(() => {
    return setExampleFiller('default', () => {
      setCard(deal(mulberry32(20261117)))
      setMarked([])
      setNotice({ kind: 'info', text: 'Dit is een voorbeeldkaart. Kies Nieuwe kaart voor een andere.' })
      return true
    })
  }, [])

  function remember() {
    pastRef.current = [...pastRef.current, { card, marked }].slice(-20)
    setCanUndo(true)
  }

  function fresh() {
    remember()
    setCard(deal())
    setMarked([])
    setNotice(null)
  }

  function clearMarks() {
    if (userMarks.length === 0) return
    remember()
    setMarked([])
    setNotice({ kind: 'info', text: 'De kaart is leeggemaakt. Met Terug staan de kruisjes weer.' })
  }

  function undo() {
    const previous = pastRef.current[pastRef.current.length - 1]
    if (!previous) return
    pastRef.current = pastRef.current.slice(0, -1)
    setCanUndo(pastRef.current.length > 0)
    setCard(previous.card)
    setMarked(previous.marked)
    setNotice({ kind: 'info', text: 'De vorige kaart staat terug.' })
  }

  useUndoKeys(undo)

  function toggle(id: number) {
    if (id === FREE_ID) return
    setMarked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  async function save() {
    setBusy(true)
    setNotice(null)
    try {
      const bytes = await cardPdf(card)
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), 'bingokaart.pdf')
      setNotice({ kind: 'success', text: 'bingokaart.pdf opgeslagen. Alleen het middenvak staat aangekruist.' })
    } catch {
      setNotice({ kind: 'error', text: 'De pdf kon niet worden gemaakt.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="stack">
      <div class="actions">
        <button type="button" onClick={fresh}>
          Nieuwe kaart
        </button>
        <button type="button" class="secondary" disabled={busy} onClick={() => void save()}>
          {busy ? 'Bezig…' : 'Pdf opslaan'}
        </button>
        <button type="button" class="secondary" disabled={userMarks.length === 0} onClick={clearMarks}>
          Wissen
        </button>
        <button
          type="button"
          class="secondary"
          disabled={!canUndo}
          aria-keyshortcuts="Control+Z"
          title="Zet de vorige kaart terug (Ctrl+Z)"
          onClick={undo}
        >
          Terug
        </button>
      </div>
      <p class={`status ${lines.length > 0 ? 'success' : 'info'}`} role="status">
        {lines.length > 0 ? `Bingo. ${lines.join(', ')}.` : `${markedSet.size} van 25 aangekruist.`}
      </p>
      <Status notice={notice} />
      <div class="letters" aria-hidden="true">
        {letters.map((letter) => (
          <span key={letter}>{letter}</span>
        ))}
      </div>
      <div class="card" role="group" aria-label="Bingokaart">
        {card.map((call, id) => {
          const free = id === FREE_ID
          const on = markedSet.has(id)
          return (
            <button
              key={id}
              type="button"
              class={`cell${on ? ' marked' : ''}${free ? ' free' : ''}`}
              aria-pressed={on}
              aria-disabled={free}
              onClick={() => toggle(id)}
            >
              <span class="cell-text">{call.text}</span>
              <span class="cell-app">{call.app}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
