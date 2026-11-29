import { useEffect, useState } from 'preact/hooks'
import { Status, type Notice } from './_components/notice'
import { currentAppSlug, currentHandoffSource, openInApp, subscribeHandoffSource } from './handoff'
import { handoffRoutes } from './handoffRoutes'

/* De doorgeefkaart onderaan elke app. De knoppen komen uit
   `src/handoffRoutes.ts`, dezelfde lijst die de winkel op het tabblad
   Verbindingen toont en die de build tegen de apps controleert. Zo krijgt elke
   app dezelfde kaart, ook als er later een verbinding bij komt.

   De app meldt met `useHandoff` wanneer er iets klaarstaat en hoe hij het
   bestand maakt. Pas dan komt de kaart in beeld: een app waar nog niets in
   staat toont geen rij uitgeschakelde knoppen. Tijdens het doorgeven blijft de
   kaart staan, ook als de app `ready` even op false zet omdat hij bezig is,
   zodat de melding die eruit komt niet met de kaart verdwijnt. */
export function HandoffCard() {
  const slug = currentAppSlug()
  const routes = slug ? handoffRoutes.filter((route) => route.from === slug) : []
  const source = useHandoffSource()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Notice | null>(null)

  if (routes.length === 0 || (!source.ready && !busy)) return null

  async function give(to: string, label: string) {
    setBusy(true)
    setMessage(null)
    try {
      const files = await source.send(to)
      if (!files || files.length === 0) {
        setMessage({ kind: 'warning', text: source.hint ?? 'Er is nog niets om door te geven.' })
        return
      }
      const outcome = await openInApp(to, files)
      if (outcome === 'sent') {
        setMessage({
          kind: 'success',
          text:
            files.length === 1
              ? `${label}: het bestand is verstuurd.`
              : `${label}: ${files.length} bestanden zijn verstuurd.`,
        })
      } else if (outcome === 'same-tab') {
        // De andere app staat nu in deze tab; een melding is niet meer te zien.
        return
      } else {
        setMessage({
          kind: 'warning',
          text: 'Kon het bestand niet doorgeven. Open de app zelf en kies het bestand daar.',
        })
      }
    } catch (cause) {
      setMessage({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Kon het bestand niet doorgeven.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section class="handoff-card" aria-labelledby="handoff-card-title">
      <header class="handoff-card-head">
        <h2 id="handoff-card-title">Doorgeven</h2>
        <p class="meta">
          {source.ready
            ? 'Geef het resultaat meteen mee. Je hoeft het niet eerst op te slaan.'
            : 'Bezig met doorgeven…'}
        </p>
      </header>
      <ul class="handoff-card-list">
        {routes.map((route) => (
          <li key={route.to}>
            <button
              type="button"
              class="secondary handoff-card-button"
              disabled={!source.ready || busy}
              onClick={() => void give(route.to, route.label)}
            >
              {route.label}
              <span class="handoff-card-arrow" aria-hidden="true">
                →
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Status notice={message} />
    </section>
  )
}

/* De kaart leest de stand uit `handoff.ts` en tekent opnieuw zodra een app
   zich aanmeldt of zijn `ready` verandert. De app die de kaart tekent, meldt
   zich eerder aan dan deze kaart luistert; daarom leest de eerste effect de
   stand nog één keer, meteen na het abonneren. */
function useHandoffSource() {
  const [source, setSource] = useState(() => currentHandoffSource())
  useEffect(() => {
    const read = () => setSource(currentHandoffSource())
    read()
    return subscribeHandoffSource(read)
  }, [])
  return source
}
