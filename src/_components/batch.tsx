import { useRef, useState } from 'preact/hooks'
import { downloadBlob } from './download'
import { zipFiles } from './zip'

export type BatchResult = { name: string; blob: Blob }
export type BatchFailure = { name: string; message: string }

/* Een reeks bestanden mag je onderbreken. De lus in de app kijkt tussen twee
   bestanden of er op Stop is gedrukt; dit houdt de vlag en de knop bij. Zonder
   dat is een map met honderd foto's een belofte die je niet meer terugdraait. */
export function useBatchCancel() {
  const [stopping, setStopping] = useState(false)
  const stopped = useRef(false)
  return {
    stopping,
    begin() {
      stopped.current = false
      setStopping(false)
    },
    stop() {
      stopped.current = true
      setStopping(true)
    },
    shouldStop() {
      return stopped.current
    },
  }
}

type BatchOutputsProps = {
  total: number
  results: BatchResult[]
  failures: BatchFailure[]
  busy: boolean
  zipName: string
  /* Een stopknop verschijnt zolang de reeks loopt. De app beslist zelf wat
     stoppen betekent: wat al klaar is, blijft staan. */
  onStop?: () => void
  stopping?: boolean
  /* Een extra knop per resultaat, bijvoorbeeld om het bestand meteen aan een
     andere app te geven. Zonder deze prop verandert er niets aan het paneel. */
  onSend?: (result: BatchResult) => void
  sendLabel?: string
}

/**
 * De uitkomsten van een reeks bestanden die met dezelfde instellingen zijn
 * verwerkt. Elk resultaat is los te bewaren; bij meer dan één komt er een zip
 * bij, zodat de browser niet voor elk bestand een aparte download hoeft te
 * openen. De apps bepalen zelf wanneer ze dit paneel tonen.
 */
export function BatchOutputs({
  total,
  results,
  failures,
  busy,
  zipName,
  onStop,
  stopping = false,
  onSend,
  sendLabel = 'Doorgeven',
}: BatchOutputsProps) {
  if (results.length === 0 && failures.length === 0) return null
  const done = results.length + failures.length
  return (
    <div class="batch">
      <p class="meta" aria-live="polite">
        {busy ? `Bezig: ${done} van ${total} klaar.` : `${done} van ${total} klaar.`}
      </p>
      {busy && onStop ? (
        <p class="actions">
          <button type="button" class="secondary" disabled={stopping} onClick={onStop}>
            {stopping ? 'Stoppen…' : 'Stop'}
          </button>
        </p>
      ) : null}
      {!busy && done < total && onStop !== undefined ? (
        <p class="meta">Gestopt. Wat klaar was, staat hieronder; de rest is niet verwerkt.</p>
      ) : null}
      <ul class="batch-list">
        {results.map((result, index) => (
          <li key={`${result.name}-${index}`}>
            <span class="batch-name">{result.name}</span>
            {onSend ? (
              <button type="button" class="secondary" disabled={busy} onClick={() => onSend(result)}>
                {sendLabel}
              </button>
            ) : null}
            <button type="button" class="secondary" onClick={() => downloadBlob(result.blob, result.name)}>
              Bewaar
            </button>
          </li>
        ))}
        {failures.map((failure, index) => (
          <li key={`${failure.name}-${index}`}>
            <span class="batch-name">{failure.name}</span>
            <span class="batch-error">{failure.message}</span>
          </li>
        ))}
      </ul>
      {results.length > 1 ? (
        <p class="actions">
          <button type="button" disabled={busy} onClick={() => void saveZip(results, zipName)}>
            Bewaar alles als zip
          </button>
        </p>
      ) : null}
    </div>
  )
}

async function saveZip(results: BatchResult[], zipName: string) {
  downloadBlob(await zipFiles(results), zipName)
}
