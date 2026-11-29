import { downloadUrl, Status, type Notice } from '@shared/_components'
import { setExampleFiller } from '@shared/exampleFill'
import { openInApp } from '@shared/handoff'
import { useEffect, useRef, useState } from 'preact/hooks'
import QRCode from 'qrcode'
import './qr.css'
import { wifiCode, type WifiSecurity } from './wifi'

type Kind = 'text' | 'wifi'

const wifiExample = {
  ssid: 'Gastnetwerk',
  password: 'voorbeeld-wachtwoord',
  security: 'WPA' as WifiSecurity,
  hidden: false,
}

export function App() {
  const [kind, setKind] = useState<Kind>('text')
  const [text, setText] = useState('')
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [security, setSecurity] = useState<WifiSecurity>('WPA')
  const [hidden, setHidden] = useState(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [filename, setFilename] = useState('qr-code.png')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(() => {
    const stopText = setExampleFiller('default', () => {
      if (busyRef.current) return false
      setKind('text')
      setText('https://example.com/')
      setImageUrl(null)
      setNotice({ kind: 'info', text: 'Het voorbeeld staat in het vak. Kies Maak de QR-code.' })
      return true
    })
    const stopWifi = setExampleFiller('wifi', () => {
      if (busyRef.current) return false
      setKind('wifi')
      setSsid(wifiExample.ssid)
      setPassword(wifiExample.password)
      setSecurity(wifiExample.security)
      setHidden(wifiExample.hidden)
      setImageUrl(null)
      setNotice({ kind: 'info', text: 'Het voorbeeld staat in de vakken. Kies Maak de QR-code.' })
      return true
    })
    return () => {
      stopText()
      stopWifi()
    }
  }, [])

  function choose(next: Kind) {
    setKind(next)
    setImageUrl(null)
    setNotice(null)
  }

  async function make() {
    const ready = kind === 'text' ? textCode(text) : wifiCode({ ssid, password, security, hidden })
    if ('error' in ready) {
      setImageUrl(null)
      setNotice({ kind: 'error', text: ready.error })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const url = await QRCode.toDataURL(ready.value, { errorCorrectionLevel: 'M', margin: 2, width: 512 })
      setImageUrl(url)
      setFilename(ready.filename)
      setNotice({ kind: 'success', text: 'De QR-code staat klaar. Kies Download de PNG om hem te bewaren.' })
    } catch {
      setImageUrl(null)
      setNotice({ kind: 'error', text: 'Deze tekst is te lang voor een QR-code.' })
    } finally {
      setBusy(false)
    }
  }

  function download() {
    if (!imageUrl) return
    downloadUrl(imageUrl, filename)
    setNotice({ kind: 'success', text: `${filename} opgeslagen.` })
  }

  /* De code meteen aan een andere app geven, zonder eerst op te slaan: als
     pagina in PDF bewerken om hem af te drukken, of als beeld in Afbeelding
     bewerken om er iets bij te zetten. */
  async function handOff(slug: string, app: string) {
    if (!imageUrl || busy) return
    setBusy(true)
    setNotice(null)
    try {
      const outcome = await openInApp(slug, [new File([dataUrlBlob(imageUrl)], filename, { type: 'image/png' })])
      if (outcome === 'sent') {
        setNotice({ kind: 'success', text: `De QR-code is naar ${app} gestuurd als ${filename}.` })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setNotice({
          kind: 'warning',
          text: `Kon de code niet doorgeven. Open ${app} zelf en kies de PNG daar.`,
        })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="stack">
      <section class="panel">
        <fieldset class="kind">
          <legend>Soort</legend>
          <div class="choices">
            <label class="choice">
              <input type="radio" name="qr-soort" checked={kind === 'text'} onChange={() => choose('text')} />
              Tekst of adres
            </label>
            <label class="choice">
              <input type="radio" name="qr-soort" checked={kind === 'wifi'} onChange={() => choose('wifi')} />
              Wifi
            </label>
          </div>
        </fieldset>
        {kind === 'text' ? (
          <label class="field">
            Tekst of adres
            <textarea
              rows={4}
              value={text}
              placeholder="https://example.com/"
              onInput={(event) => setText(event.currentTarget.value)}
            />
          </label>
        ) : (
          <>
            <label class="field">
              Netwerknaam
              <input
                value={ssid}
                placeholder="Gastnetwerk"
                autoComplete="off"
                spellcheck={false}
                onInput={(event) => setSsid(event.currentTarget.value)}
              />
            </label>
            <label class="field">
              Beveiliging
              <select value={security} onChange={(event) => setSecurity(event.currentTarget.value as WifiSecurity)}>
                <option value="WPA">WPA/WPA2</option>
                <option value="SAE">WPA3</option>
                <option value="WEP">WEP</option>
                <option value="nopass">Geen wachtwoord</option>
              </select>
            </label>
            {security === 'nopass' ? null : (
              <label class="field">
                Wachtwoord
                <input
                  value={password}
                  autoComplete="off"
                  spellcheck={false}
                  onInput={(event) => setPassword(event.currentTarget.value)}
                />
              </label>
            )}
            <label class="choice gap">
              <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.currentTarget.checked)} />
              Verborgen netwerk
            </label>
            <p class="meta hint">{wifiHint(security)}</p>
          </>
        )}
        <p class="actions">
          <button type="button" disabled={busy} onClick={() => void make()}>
            {busy ? 'Bezig…' : 'Maak de QR-code'}
          </button>
          <button type="button" class="secondary" disabled={!imageUrl || busy} onClick={download}>
            Download de PNG
          </button>
          <button
            type="button"
            class="secondary"
            disabled={!imageUrl || busy}
            onClick={() => void handOff('edit-pdf', 'PDF bewerken')}
          >
            Naar PDF
          </button>
          <button
            type="button"
            class="secondary"
            disabled={!imageUrl || busy}
            onClick={() => void handOff('edit-image', 'Afbeelding bewerken')}
          >
            Naar Afbeelding bewerken
          </button>
        </p>
        {imageUrl ? (
          <p class="meta">
            Met Naar PDF zet je de code op een A4 in PDF bewerken, om hem af te drukken. Met Naar Afbeelding bewerken
            open je de PNG in Afbeelding bewerken, om er een pijl, kader of tekst bij te zetten. De afbeelding gaat
            meteen mee.
          </p>
        ) : null}
        {imageUrl ? (
          <img class="preview" src={imageUrl} alt={kind === 'wifi' ? 'QR-code voor het wifi-netwerk' : 'QR-code'} />
        ) : null}
      </section>
      <Status notice={notice} />
    </div>
  )
}

/* De QR-code staat als data-URL in het beeld. Voor een handoff is een File
   nodig; die maken we hier zelf, zonder de data opnieuw op te halen. */
function dataUrlBlob(url: string): Blob {
  const comma = url.indexOf(',')
  const binary = atob(url.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: 'image/png' })
}

function textCode(value: string): { value: string; filename: string } | { error: string } {  const trimmed = value.trim()
  if (trimmed === '') return { error: 'Vul een tekst of adres in.' }
  return { value: trimmed, filename: 'qr-code.png' }
}

function wifiHint(security: WifiSecurity) {
  if (security === 'nopass') return 'Dit netwerk heeft geen wachtwoord. Iedereen met de code kan verbinden.'
  if (security === 'WEP') {
    return 'Een WEP-wachtwoord is 5 of 13 tekens, of 10 of 26 tekens uit 0-9 en a-f. Het komt in de afbeelding te staan.'
  }
  return 'Een wachtwoord heeft 8 tot 63 tekens. Het komt in de afbeelding te staan.'
}
