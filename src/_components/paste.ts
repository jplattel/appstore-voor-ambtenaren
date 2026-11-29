import { useEffect, useRef } from 'preact/hooks'

/* Plakken met Ctrl+V (of Cmd+V) is voor een schermafbeelding of een bestand de
   kortste weg naar binnen. Alleen als het klembord echt bestanden bevat wordt
   de plak onderschept; tekst plakken blijft gewoon tekst, ook in een veld.
   Daarom luistert deze haak op het document en niet op een vlak: je hoeft niet
   eerst ergens in te klikken voordat je plakt. */
export function usePasteFiles(onFiles: (files: File[]) => void, enabled = true) {
  const latest = useRef(onFiles)
  latest.current = onFiles

  useEffect(() => {
    if (!enabled) return
    function onPaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (files.length === 0) return
      event.preventDefault()
      latest.current(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [enabled])
}
