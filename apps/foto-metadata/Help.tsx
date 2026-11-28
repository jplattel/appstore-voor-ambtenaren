import { ExampleButton } from '@shared/_components'

export function FotoHelp() {
  return (
    <>
      <section class="panel">
        <p>De foto wordt op dit apparaat gelezen. Er wordt niets verstuurd.</p>
        <ol>
          <li>Zet een PNG, JPEG, WebP of GIF neer.</li>
          <li>Lees camera, locatie, auteur en andere tekst.</li>
          <li>Kies Opslaan zonder metadata voor een kopie waarin dat is verwijderd.</li>
          <li>Met Bewerken gaat de foto meteen naar Afbeelding bewerken, zonder eerst op te slaan.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Een JPEG met auteur, GPS en een opmerking wordt een bestand zonder die velden. De pixels worden niet opnieuw gecomprimeerd.
        </p>
        <ExampleButton />
        <p>Een kleurprofiel blijft staan, zodat de kleuren niet verschuiven.</p>
      </section>
      <p class="warning">
        Staat de foto op zijn kant door een draai-stand, dan kan een viewer hem na het wissen anders tonen. HEIC en AVIF worden niet gelezen.
      </p>
    </>
  )
}
