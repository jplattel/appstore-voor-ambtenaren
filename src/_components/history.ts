import { useEffect } from 'preact/hooks'

/**
 * Ctrl+Z en Ctrl+Shift+Z (of Ctrl+Y) voor terug en vooruit. In een tekstveld
 * blijven de toetsen van de browser: daar hoort de eigen undo van het veld.
 *
 * Zonder `redo` doet de vooruit-toets niets en blijft hij van de browser: een
 * app die alleen kan terugzetten, zoals een bingokaart waar één knop alles
 * leegmaakt, hoeft de toets niet op te vangen om hem daarna te negeren.
 *
 * `inFields` laat de toetsen ook in een tekstveld werken. Dat is nodig waar de
 * handeling zelf in dat veld begint: bij Zwart lakken selecteer je tekst, dus
 * staat de cursor daar, en de browser heeft in dat veld niets te herstellen.
 * Zet hem alleen aan zolang er echt iets terug te zetten is, anders pakt de
 * app de undo van het typen af.
 */
export function useUndoKeys(undo: () => void, redo?: () => void, options?: { inFields?: boolean }) {
  const inFields = options?.inFields ?? false
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      if (!inFields) {
        const target = event.target as HTMLElement | null
        const tag = target?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      }
      if (key === 'y' || event.shiftKey) {
        if (!redo) return
        event.preventDefault()
        redo()
        return
      }
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, inFields])
}
