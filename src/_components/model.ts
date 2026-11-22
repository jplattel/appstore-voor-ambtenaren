import { useEffect, useState } from 'preact/hooks'

/**
 * Zet een model klaar nadat het eerste beeld staat, en houd bij of het lukt.
 *
 * De bytes van een model zitten al in het HTML-bestand; dit kost alleen
 * rekenwerk. Zo hoeft de eerste klik niet te wachten tot het model is opgebouwd.
 * Mislukt het laden, dan geldt het model als klaar: de knop blijft bruikbaar en
 * de echte fout komt bij het starten tevoorschijn, in plaats van een knop die
 * voor altijd uit staat.
 */
export function useModelReady(preload: () => Promise<unknown>) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      void preload()
        .catch(() => undefined)
        .then(() => {
          if (alive) setReady(true)
        })
    }, 0)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  return ready
}
