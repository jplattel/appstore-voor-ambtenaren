import { downloadBlob, FileButton, Status, useModelReady, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { useEffect, useRef, useState } from 'preact/hooks'
import { example } from './example'
import { forget, preload, protect, restoreTable, reveal, snapshotTable, tableSize } from './guard'
import { openKey, passwordHint, passwordIsStrong, sealKey } from './keyfile'

/* De tekst wordt per modelvenster gescand en de voortgang staat in de melding,
   dus een lang verslag mag. Honderdduizend tekens is ongeveer twintig
   pagina's: ruim genoeg voor een dossier. */
const maxLength = 100_000
const maxLengthLabel = maxLength.toLocaleString('nl-NL')

export function App() {
  const [mode, setMode] = useState<'hide' | 'restore'>('hide')
  const [source, setSource] = useState('')
  const [hidden, setHidden] = useState('')
  const [restored, setRestored] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy
  const modelReady = useModelReady(preload)

  useEffect(
    () =>
      setExampleFiller('default', () => {
        if (busyRef.current) return false
        setMode('hide')
        setSource(example)
        setHidden('')
        setRestored('')
        setNotice({ kind: 'info', text: 'Het voorbeeld staat in het tekstvak. Kies Verbergen.' })
        return true
      }),
    [],
  )

  async function hide() {
    if (source.trim() === '') {
      setNotice({ kind: 'error', text: 'Plak eerst een tekst.' })
      return
    }
    if (source.length > maxLength) {
      setNotice({ kind: 'error', text: `Deze tekst is te lang. Plak maximaal ${maxLengthLabel} tekens per keer.` })
      return
    }
    setBusy(true)
    setRestored('')
    setNotice({ kind: 'info', text: 'Tekst nalopen… De eerste keer duurt het laden van het model even.' })
    try {
      const result = await protect(source, (done, total) => {
        if (total > 1) setNotice({ kind: 'info', text: `Tekst nalopen… deel ${done + 1} van ${total}.` })
      })
      setHidden(result.text)
      const count = result.placeholders.length
      setNotice({
        kind: count === 0 ? 'info' : 'success',
        text:
          count === 0
            ? 'Geen namen of nummers gevonden. Lees de tekst zelf nog na.'
            : `${count} ${count === 1 ? 'plek' : 'plekken'} vervangen. De oorspronkelijke waarden blijven in deze pagina.`,
      })
    } catch (cause) {
      setNotice({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon de tekst niet verbergen.',
      })
    } finally {
      setBusy(false)
    }
  }

  function restore() {
    if (hidden.trim() === '') {
      setNotice({ kind: 'error', text: 'Plak eerst een tekst met placeholders.' })
      return
    }
    const result = reveal(hidden)
    if (!result.restored) {
      setRestored('')
      setNotice({
        kind: 'info',
        text: 'Geen bekende placeholders gevonden. Verberg eerst een tekst in deze pagina.',
      })
      return
    }
    setRestored(result.text)
    setNotice({
      kind: 'success',
      text: result.pending
        ? 'Bekende placeholders zijn teruggezet. Onbekende placeholders blijven staan.'
        : 'De placeholders zijn teruggezet.',
    })
  }

  function wipe() {
    forget()
    setNotice({ kind: 'info', text: 'De onthouden waarden zijn gewist. Oude placeholders komen niet meer terug.' })
  }

  async function saveKey() {
    try {
      const blob = await sealKey(snapshotTable(), password)
      downloadBlob(blob, 'verberg-gegevens-sleutel.json')
      setNotice({
        kind: 'success',
        text: 'Sleutel bewaard. Zonder het wachtwoord is het bestand niet te openen; bewaar dat dus apart van het bestand.',
      })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de sleutel niet bewaren.' })
    }
  }

  async function loadKey(list: FileList | null) {
    const file = list?.[0]
    if (!file) return
    setBusy(true)
    try {
      const snapshot = await openKey(file, password)
      restoreTable(snapshot)
      setMode('restore')
      const count = snapshot.forward.length
      setNotice({
        kind: 'success',
        text: `Sleutel geopend: ${count} ${count === 1 ? 'waarde is' : 'waarden zijn'} weer bekend. Plak de tekst met placeholders om ze terug te zetten.`,
      })
    } catch (cause) {
      setNotice({ kind: 'error', text: cause instanceof Error ? cause.message : 'Kon de sleutel niet openen.' })
    } finally {
      setBusy(false)
    }
  }

  function choose(next: 'hide' | 'restore') {
    setMode(next)
    setNotice(null)
  }

  return (
    <div class="stack">
      <section class="panel">
        <p>
          <strong>Wat wil je doen?</strong>
        </p>
        <p class="actions" role="group" aria-label="Kies een modus">
          <button
            type="button"
            class={mode === 'hide' ? undefined : 'secondary'}
            aria-pressed={mode === 'hide'}
            onClick={() => choose('hide')}
          >
            Verbergen
          </button>
          <button
            type="button"
            class={mode === 'restore' ? undefined : 'secondary'}
            aria-pressed={mode === 'restore'}
            onClick={() => choose('restore')}
          >
            Terugzetten
          </button>
        </p>
        <p class="meta">
          {mode === 'hide'
            ? 'Vervang namen en nummers door placeholders.'
            : 'Zet placeholders terug naar de waarden die je in deze pagina verborg.'}
        </p>
      </section>
      {mode === 'hide' ? (
        <>
          <section class="panel">
            <label class="field">
              Tekst
              <textarea
                rows={8}
                value={source}
                disabled={busy}
                onInput={(event) => setSource(event.currentTarget.value)}
              />
            </label>
            <p class="actions">
              <button type="button" disabled={busy || !modelReady} onClick={() => void hide()}>
                {busy ? 'Bezig…' : modelReady ? 'Verbergen' : 'Model laden…'}
              </button>
            </p>
            {modelReady ? null : (
              <p class="meta">
                Het model wordt eenmalig klaargezet. Dat duurt even; daarna werkt dit bestand zonder internet.
              </p>
            )}
          </section>
          {hidden !== '' ? (
            <section class="panel">
              <label class="field">
                Tekst met placeholders
                <textarea rows={8} readOnly value={hidden} />
              </label>
              <p class="meta">Kopieer deze tekst. De oorspronkelijke waarden blijven in deze pagina.</p>
            </section>
          ) : null}
        </>
      ) : (
        <>
          <section class="panel">
            <label class="field">
              Met placeholders
              <textarea
                rows={8}
                value={hidden}
                disabled={busy}
                onInput={(event) => {
                  setHidden(event.currentTarget.value)
                  setRestored('')
                }}
              />
            </label>
            <p class="meta">
              Plak de tekst met placeholders. Alleen waarden die je in deze pagina hebt verborgen, komen terug.
            </p>
            <p class="actions">
              <button type="button" disabled={busy} onClick={restore}>
                Zet terug
              </button>
              <button type="button" class="secondary" disabled={busy} onClick={wipe}>
                Vergeet de waarden
              </button>
            </p>
          </section>
          {restored !== '' ? (
            <section class="panel">
              <label class="field">
                Teruggezet
                <textarea rows={8} readOnly value={restored} />
              </label>
            </section>
          ) : null}
        </>
      )}
      <section class="panel">
        <h2>Bewaar de sleutel</h2>
        <p class="meta">
          De koppeling tussen placeholders en echte waarden staat alleen in deze pagina. Wil je hem later of op een
          ander apparaat terugzetten, bewaar dan een sleutelbestand. Het bestand is versleuteld met een wachtwoord
          dat je zelf kiest; zonder dat wachtwoord is het niet te openen.
        </p>
        <label class="field">
          Wachtwoord
          <input
            type="password"
            value={password}
            autocomplete="new-password"
            aria-describedby="wachtwoord-eis"
            onInput={(event) => setPassword(event.currentTarget.value)}
          />
        </label>
        <p class="meta" id="wachtwoord-eis">
          {passwordHint}
        </p>
        <p class="actions">
          <button
            type="button"
            disabled={busy || !passwordIsStrong(password) || tableSize() === 0}
            onClick={() => void saveKey()}
          >
            Bewaar sleutel
          </button>
          <FileButton
            secondary
            accept=".json,application/json"
            disabled={busy}
            onFiles={(files) => void loadKey(files)}
          >
            Open sleutel
          </FileButton>
        </p>
        <p class="meta">
          {tableSize() === 0
            ? 'Er is nog niets om te bewaren. Verberg eerst een tekst met namen of nummers.'
            : `Deze pagina kent nu ${tableSize()} ${tableSize() === 1 ? 'waarde' : 'waarden'}.`}
        </p>
      </section>
      <Status notice={notice} />
    </div>
  )
}
