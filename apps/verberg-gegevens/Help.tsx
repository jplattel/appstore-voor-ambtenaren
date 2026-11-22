import { ExampleButton } from '@shared/_components'

export function VerbergHelp() {
  return (
    <>
      <section class="panel">
        <p>Namen, e-mailadressen, telefoonnummers, BSN’s en rekeningnummers worden op dit apparaat vervangen. Er wordt niets verstuurd.</p>
        <p>Kies bovenin één modus. Je ziet dan alleen het pad dat daarbij hoort.</p>
        <ol>
          <li><strong>Verbergen:</strong> plak een tekst en kies Verbergen. Kopieer daarna de tekst met placeholders, bijvoorbeeld <code>[VOORNAAM_1]</code>.</li>
          <li><strong>Terugzetten:</strong> plak die tekst in het vak en kies Zet terug.</li>
        </ol>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          De pagina onthoudt de oorspronkelijke waarden tot je haar ververst of in de modus Terugzetten op Vergeet de waarden drukt. Dezelfde naam krijgt steeds dezelfde placeholder.
        </p>
        <p>
          Namen met de, van of van der worden meegenomen. Plaats, provincie en postcode blijven staan. De herkenning is een hulpmiddel: lees de tekst zelf nog na. Tekst in een ander schrift dan het Latijnse wordt niet herkend.
        </p>
      </section>
      <p class="warning">
        Gebaseerd op Rampart van National Design Studio, licentie CC BY 4.0. Het model draait als ONNX in deze pagina.
      </p>
    </>
  )
}
