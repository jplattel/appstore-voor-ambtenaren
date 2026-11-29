export type Notice = { kind: 'info' | 'success' | 'warning' | 'error'; text: string }

/* De melding is een levend gebied, ook als er nog niets te melden is. Zo
   bestaat het element al voordat de tekst verandert en leest een schermlezer
   het voor; een melding die samen met haar tekst verschijnt, valt soms weg.
   Een fout gaat met `alert` meteen, de rest wacht tot de voorlezer uitgesproken
   is. Zonder melding staat het element buiten beeld met `sr-only`. */
export function Status({ notice }: { notice: Notice | null }) {
  const urgent = notice?.kind === 'error'
  return (
    <p
      class={notice ? `status ${notice.kind}` : 'sr-only'}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      {notice?.text ?? ''}
    </p>
  )
}
