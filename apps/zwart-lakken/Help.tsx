import { ExampleButton } from '@shared/_components'

export function ZwartHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Namen, e-mailadressen, telefoonnummers, BSN’s en rekeningnummers worden op dit apparaat vervangen door zwarte balken. Er wordt niets verstuurd.
        </p>
        <ol>
          <li>Plak tekst, of kies een PDF of Word-bestand (.docx). Dat is stap 1.</li>
          <li>
            Komt het bestand uit een andere app, zoals PDF bewerken of Documenten omzetten, dan staat het hier al in.
            Je hoeft dan alleen nog te lakken.
          </li>
          <li>
            Kies Automatisch persoonlijke gegevens zwart lakken. Selecteer in het vak een extra stuk en kies Lak
            selectie, of druk op <kbd class="lak-key">x</kbd> terwijl het stuk geselecteerd is.
          </li>
          <li>
            Bij stap 3 staat bovenaan wat de app heeft gevonden: per soort hoeveel plekken, en welke waarden. Zo
            controleer je of er niets ontbreekt en of er niets te veel weggaat. Kies Laat staan bij een soort die mag
            blijven staan; het resultaat past zich meteen aan.
          </li>
          <li>
            Controleer het resultaat en kopieer het of sla het op. De gelakte tekst staat daar niet meer in.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Tekst.</strong> Plak <code>Mail jan.jansen@example.com, BSN 123456782.</code> Een balk dekt het adres en het nummer.
        </p>
        <ExampleButton />
        <p>
          <strong>Word.</strong> In <code>brief.docx</code> staat dezelfde zin. Opslaan vervangt die tekst in het Word-bestand door balken.
        </p>
        <ExampleButton id="docx">Klik hier voor een Word-voorbeeld</ExampleButton>
        <p>
          <strong>PDF.</strong> In <code>brief.pdf</code> staat dezelfde zin. Een pagina met een balk wordt een afbeelding, zodat die tekst niet meer te kopiëren is.
        </p>
        <ExampleButton id="pdf">Klik hier voor een PDF-voorbeeld</ExampleButton>
        <p>
          De eerste keer duurt het laden van het model even, en bij een lang document duurt het nalopen langer: het vak erboven zegt welk deel klaar is. Plaats, provincie en postcode blijven staan. Een scan of foto van een pagina wordt niet gelezen. De herkenning is een hulpmiddel: lees het resultaat zelf nog na.
        </p>
      </section>
      <p class="warning">
        Gebaseerd op Rampart van National Design Studio, licentie CC BY 4.0. Het model draait als ONNX in deze pagina.
      </p>
    </>
  )
}
