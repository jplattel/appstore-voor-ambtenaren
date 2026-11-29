import { downloadBlob, FileButton, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import './chat.css'
import { errorText } from './boot'
import { inviteFromLocation, type ChatLine } from './protocol'
import { Room } from './room'

const storageKey = 'chat-tailcat-key'
const storageWarning =
  'Deze browser bewaart geen sleutel bij een lokaal bestand. Elke keer openen maakt een nieuwe sleutel.'

export function App() {
  const roomRef = useRef<Room | null>(null)
  const addressRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const persistRef = useRef(false)
  const nameRef = useRef('')
  const sendingRef = useRef(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [address, setAddress] = useState('')
  const [persist, setPersist] = useState(false)
  const [opening, setOpening] = useState(false)
  const [sending, setSending] = useState(false)
  const [peerInput, setPeerInput] = useState('')
  const [peerAddr, setPeerAddr] = useState('')
  const [name, setName] = useState('')
  const [draft, setDraft] = useState('')
  const [lines, setLines] = useState<ChatLine[]>([])
  sendingRef.current = sending
  persistRef.current = persist
  nameRef.current = name

  useEffect(() => {
    const node = logRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [lines])

  useEffect(() => {
    const room = new Room({
      onNotice: setNotice,
      onAddress: setAddress,
      onLines: setLines,
      onPeer: (addr) => {
        setPeerAddr(addr)
        setPeerInput(addr)
      },
      onBusy: setSending,
      onOpening: setOpening,
      onKey: (json) => {
        if (!persistRef.current) return
        if (!writeStoredKey(json)) {
          persistRef.current = false
          setPersist(false)
          setNotice({ kind: 'warning', text: storageWarning })
        }
      },
    })
    roomRef.current = room
    const stopExample = setExampleFiller('default', () => {
      setDraft('Dit is een proefbericht.')
      setNotice({ kind: 'info', text: 'Het voorbeeld staat in het vak. Zet eerst een sleutel en kies Verstuur.' })
      return true
    })
    let cancel = false
    void (async () => {
      try {
        await room.prepare()
      } catch (error) {
        if (!cancel) setNotice({ kind: 'error', text: `Het sleutelprogramma startte niet. ${errorText(error)}` })
        return
      }
      if (cancel) return
      const invite = inviteFromLocation()
      if (!invite) {
        setNotice({ kind: 'info', text: 'Maak een sleutel en deel die met de ander.' })
        return
      }
      setPeerInput(invite)
      room.setName(nameRef.current)
      await room.open(readStoredKey(persistRef.current), invite)
    })()
    const onHash = () => {
      const invite = inviteFromLocation()
      const current = roomRef.current
      if (!invite || !current) return
      setPeerInput(invite)
      current.setName(nameRef.current)
      void current.open(readStoredKey(persistRef.current), invite)
    }
    window.addEventListener('hashchange', onHash)
    return () => {
      cancel = true
      stopExample()
      window.removeEventListener('hashchange', onHash)
      room.close()
      roomRef.current = null
    }
  }, [])

  function remember(checked: boolean) {
    setPersist(checked)
    persistRef.current = checked
    if (!checked) {
      if (!clearStoredKey()) setNotice({ kind: 'warning', text: storageWarning })
      return
    }
    const key = roomRef.current?.savedKey() ?? ''
    if (!key) return
    if (!writeStoredKey(key)) {
      setPersist(false)
      persistRef.current = false
      setNotice({ kind: 'warning', text: storageWarning })
    }
  }

  function makeKey() {
    const room = roomRef.current
    if (!room) return
    room.setName(name)
    void room.open(readStoredKey(persistRef.current), null)
  }

  function usePeer() {
    const room = roomRef.current
    if (!room) return
    const error = room.setPeer(peerInput)
    if (error) {
      setNotice({ kind: 'error', text: error })
      return
    }
    setNotice({ kind: 'success', text: 'Sleutel gezet. Je kunt nu een bericht sturen.' })
  }

  async function send() {
    const room = roomRef.current
    const text = draft
    if (!room || !text.trim() || sendingRef.current) return
    room.setName(name)
    const ok = await room.sendText(text, name)
    if (ok) setDraft((current) => (current === text ? '' : current))
  }

  function sendFile(list: FileList | null) {
    const file = list?.[0]
    const room = roomRef.current
    if (!file || !room || sendingRef.current) return
    room.setName(name)
    void room.sendFile(file, name)
  }

  const peerReady = peerAddr !== '' && peerInput.trim() === peerAddr

  /* Het gesprek als tekst naar Zwart lakken, om namen, telefoonnummers of
     andere persoonsgegevens eruit te halen voordat je het doorstuurt. De
     bestanden zelf gaan niet mee; hun naam staat wel in de tekst. */
  async function handOffTranscript() {
    const text = lines
      .map((line) => {
        if (line.kind === 'system') return line.text
        const said = line.file ? `${line.text} [bestand: ${line.file.name}]`.trim() : line.text
        return `${line.name}: ${said}`
      })
      .join('\n')
    if (text.trim() === '') return
    const name = 'gesprek.txt'
    const outcome = await openInApp('zwart-lakken', [
      new File([`${text}\n`], name, { type: 'text/plain;charset=utf-8' }),
    ])
    if (outcome === 'sent') {
      setNotice({ kind: 'success', text: `Het gesprek is naar Zwart lakken gestuurd als ${name}.` })
    } else if (outcome === 'same-tab') {
      // De andere app staat nu in deze tab; een melding is niet meer te zien.
      return
    } else {
      setNotice({
        kind: 'warning',
        text: 'Kon het gesprek niet doorgeven. Open Zwart lakken zelf en plak de tekst daar.',
      })
    }
  }

  async function copyValue(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice({ kind: 'success', text: success })
    } catch {
      addressRef.current?.focus()
      addressRef.current?.select()
      setNotice({ kind: 'info', text: 'Kopieer de sleutel uit het vak. Zet er #invite= voor als de ander het bestand zelf heeft.' })
    }
  }

  return (
    <div class="stack">
      <Status notice={notice} />
      <p class="warning">
        Let op: berichten en bestanden gaan versleuteld via servers van Tailscale (Tailcat), niet rechtstreeks van
        apparaat naar apparaat. Daarvoor geldt het fair-use-beleid van Tailscale. Stuur daarom geen grote hoeveelheden
        data.
      </p>
      <section class="panel">
        <label class="choice">
          <input type="checkbox" checked={persist} onChange={(event) => remember(event.currentTarget.checked)} />
          Bewaar deze sleutel op dit apparaat
        </label>
        <p class="actions">
          <button type="button" disabled={Boolean(address) || opening} onClick={makeKey}>
            {opening && !address ? 'Sleutel maken…' : 'Maak een sleutel'}
          </button>
          {address ? (
            <button type="button" class="secondary" onClick={() => void copyValue(address, 'Sleutel gekopieerd.')}>
              Kopieer sleutel
            </button>
          ) : null}
          {address ? (
            <button
              type="button"
              class="secondary"
              onClick={() =>
                void copyValue(
                  `#invite=${address}`,
                  'Uitnodiging gekopieerd. De ander plakt die achter het eigen bestand.',
                )
              }
            >
              Kopieer uitnodiging
            </button>
          ) : null}
        </p>
        {address ? (
          <label class="field">
            Jouw sleutel
            <input ref={addressRef} class="key-field" readOnly value={address} spellcheck={false} />
          </label>
        ) : (
          <p class="meta">De sleutel begint met tc. Deel de sleutel, niet het pad van dit bestand.</p>
        )}
      </section>
      <section class="panel">
        <label class="field">
          Sleutel van de ander
          <input
            class="key-field"
            value={peerInput}
            autoComplete="off"
            spellcheck={false}
            onInput={(event) => setPeerInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                usePeer()
              }
            }}
          />
        </label>
        <p class="actions">
          <button type="button" class="secondary" onClick={usePeer}>
            Gebruik deze sleutel
          </button>
        </p>
        <label class="field">
          Je naam
          <input
            value={name}
            maxLength={40}
            autoComplete="off"
            onInput={(event) => {
              const next = event.currentTarget.value
              setName(next)
              roomRef.current?.setName(next)
            }}
          />
        </label>
        <div class="log" ref={logRef}>
          {lines.length === 0 ? (
            <p class="meta">Nog geen berichten.</p>
          ) : (
            lines.map((line) => <LineView key={`${line.kind}-${line.id}`} line={line} />)
          )}
        </div>
        {peerReady ? null : (
          <p class="meta">Zet eerst de sleutel van de ander. Daarna kun je een bericht typen en versturen.</p>
        )}
        {lines.length > 0 ? (
          <p class="actions">
            <button type="button" class="secondary" onClick={() => void handOffTranscript()}>
              Gesprek zwart lakken
            </button>
          </p>
        ) : null}
        <label class="field">
          Bericht
          <textarea
            rows={4}
            value={draft}
            disabled={!peerReady}
            onInput={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void send()
              }
            }}
          />
        </label>
        <p class="actions">
          <button type="button" disabled={!peerReady || sending || !draft.trim()} onClick={() => void send()}>
            {sending ? 'Versturen…' : 'Verstuur'}
          </button>
          <FileButton secondary onFiles={sendFile}>
            Stuur een bestand
          </FileButton>
        </p>
      </section>
    </div>
  )
}

function LineView({ line }: { line: ChatLine }) {
  if (line.kind === 'system') return <p class="meta">{line.text}</p>
  const file = line.file
  return (
    <div class={line.kind === 'you' ? 'log-line you' : 'log-line'}>
      <strong>{line.name}</strong>
      <span class="log-text">{line.text}</span>
      {file ? (
        <button type="button" class="secondary" onClick={() => downloadBlob(file.blob, file.name)}>
          Bewaar bestand
        </button>
      ) : null}
    </div>
  )
}

function readStoredKey(persist: boolean): string {
  if (!persist) return ''
  try {
    return localStorage.getItem(storageKey) ?? ''
  } catch {
    return ''
  }
}

function writeStoredKey(value: string): boolean {
  try {
    localStorage.setItem(storageKey, value)
    return true
  } catch {
    return false
  }
}

function clearStoredKey(): boolean {
  try {
    localStorage.removeItem(storageKey)
    return true
  } catch {
    return false
  }
}
