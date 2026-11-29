import { useEffect, useRef } from 'preact/hooks'
import { setHandoffSource, type HandoffSend } from '@shared/handoff'

export type HandoffOptions = {
  /* Of er nu iets te geven valt. Zolang dit false is, staat de kaart onderaan
     de app uit en zegt `hint` wat er nog moet gebeuren. */
  ready: boolean
  hint?: string
  /* Maakt de bestanden voor de gekozen app. `to` is de slug van de ontvanger,
     zodat een app per verbinding een ander bestand kan maken. */
  send: HandoffSend
}

/**
 * Meld de app aan bij de doorgeefkaart onderaan de pagina. De kaart zelf staat
 * in `AppShell`, dus elke app krijgt dezelfde kaart en dezelfde knoppen; de app
 * levert alleen de bestanden die bij deze stand horen.
 *
 * De kaart onthoudt de laatste `send` in een ref. Een app hoeft daardoor niet
 * opnieuw aan te melden zodra zijn inhoud verandert; alleen `ready` en `hint`
 * bepalen wanneer de knoppen aan of uit staan.
 */
export function useHandoff({ ready, hint, send }: HandoffOptions) {
  const latest = useRef({ ready, hint, send })
  latest.current = { ready, hint, send }

  useEffect(() => {
    setHandoffSource({
      ready,
      hint,
      send: (to) => latest.current.send(to),
    })
  }, [ready, hint])

  useEffect(() => () => setHandoffSource(null), [])
}
