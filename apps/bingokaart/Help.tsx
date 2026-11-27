import { ExampleButton } from '@shared/_components'

export function BingoHelp() {
  return (
    <>
      <section class="panel">
        <p>Elke kaart pakt 24 situaties uit de appstore. Dezelfde app komt hoogstens twee keer voor. Het middenvak is gratis en heet Bingo.</p>
        <ol>
          <li>Kies Nieuwe kaart voor een andere indeling.</li>
          <li>Klik een vakje als de situatie je overkomt.</li>
          <li>Een volle rij, kolom of diagonaal is bingo.</li>
          <li>Kies Pdf opslaan om de kaart te printen. Op papier staat alleen het middenvak al aangekruist.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Zet een vaste kaart neer, zodat je de vakjes kunt aanklikken.
        </p>
        <ExampleButton />
      </section>
    </>
  )
}
