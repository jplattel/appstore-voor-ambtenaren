import { useEffect, useState } from 'preact/hooks'

/**
 * Zet een model klaar nadat het eerste beeld staat, en houd bij of het lukt.
 *
 * De bytes van een model zitten al in het HTML-bestand; dit kost alleen rekenwerk.
 * Zo hoeft de eerste klik niet te wachten tot het model is opgebouwd. Mislukt
 * het laden, dan geldt het model als klaar: de knop blijft bruikbaar en de
 * echte fout komt bij het starten tevoorschijn, in plaats van een knop die voor
 * altijd uit staat.
 *
 * Het opbouwen gebeurt als de browser niets anders te doen heeft. Een model van
 * twintig tot dertig megabyte hoeft niet te draaien terwijl iemand alleen de
 * uitleg leest; met een bovengrens van drie seconden is het alsnog klaar voordat
 * de eerste klik valt.
 */
export function useModelReady(preload: () => Promise<unknown>) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    const start = () => {
      void preload()
        .catch(() => undefined)
        .then(() => {
          if (alive) setReady(true)
        })
    }
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(start, { timeout: 3000 })
      return () => {
        alive = false
        window.cancelIdleCallback(handle)
      }
    }
    const timer = window.setTimeout(start, 0)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [])

  return ready
}
