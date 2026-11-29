import { useEffect } from 'preact/hooks'

/* Een herlaadbeurt of een gesloten tabblad gooit het werk van een app weg. De
   browser toont zijn eigen, korte vraag; de tekst hier is wat hij meezendt.
   Alleen aanzetten als er echt iets te verliezen is, anders vraagt elke app om
   bevestiging zonder dat er iets veranderd is. */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      // Niet elke browser leest deze tekst, maar een lege waarde laat Chrome de
      // vraag overslaan. Daarom een korte, niet-lege zin.
      const message = 'Je wijzigingen zijn nog niet opgeslagen.'
      event.returnValue = message
      return message
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
}
