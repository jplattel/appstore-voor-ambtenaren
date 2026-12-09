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
            Controleer het tekstvoorbeeld en kopieer het of exporteer het bestand. De app controleert het exportbestand opnieuw voordat downloaden mogelijk is.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Tekst.</strong> Plak <code>Mail jan.jansen@example.com, BSN 123456782.</code> Een balk dekt het adres en het nummer.
        </p>
        <ExampleButton />
        <p>
          <strong>Wat je dan ziet.</strong> Boven het resultaat staat <em>Gevonden (2 plekken)</em>: één e-mailadres en
          één nummer, met de waarden erbij. Kies Laat staan bij Nummers, dan blijft <code>123456782</code> staan en wordt
          alleen het adres een balk. Zo haal je terug wat niet weg hoeft.
        </p>
        <p>
          <strong>Een brief met meer soorten.</strong> Plak{' '}
          <code>Beste mevrouw Jansen, belt u mij terug op 06 12 34 56 78? Mijn rekeningnummer is NL91 ABNA 0417 1643 00.</code>{' '}
          In het overzicht staan dan drie soorten: Namen, Telefoonnummers en Nummers. Elke soort heeft een eigen knop,
          dus je kunt de naam laten staan en de rest lakken. Mist de app iets, dan lak je dat stuk zelf met de selectie.
        </p>
        <p>
          <strong>Wat de app herkent.</strong> De app groepeert wat hij vindt. Per soort zie je hoeveel plekken het zijn
          en welke waarden; dezelfde waarde staat één keer in de lijst, met <code>×2</code> erachter als hij vaker
          voorkomt.
        </p>
        <div class="help-table-scroll" role="region" aria-label="Tabel met voorbeelden" tabIndex={0}>
          <table class="help-table">
            <caption>Voorbeelden per soort, en wat de app ermee doet.</caption>
            <thead>
              <tr>
                <th scope="col">Soort</th>
                <th scope="col">Voorbeeld</th>
                <th scope="col">Resultaat</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Namen</th>
                <td>
                  <code>Jan Jansen</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">E-mailadressen</th>
                <td>
                  <code>jan.jansen@example.com</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Telefoonnummers</th>
                <td>
                  <code>06 12 34 56 78</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Nummers</th>
                <td>
                  <code>123456782</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Adres</th>
                <td>
                  <code>Lange Voorhout 12</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Documentnummers</th>
                <td>
                  <code>Paspoort NN1234567</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Links</th>
                <td>
                  <code>https://example.com/afspraak</code>
                </td>
                <td>zwarte balk</td>
              </tr>
              <tr>
                <th scope="row">Plaats, provincie en postcode</th>
                <td>
                  <code>2514 EA Den Haag</code>
                </td>
                <td>blijft staan</td>
              </tr>
              <tr>
                <th scope="row">Organisatie</th>
                <td>
                  <code>Gemeente Den Haag</code>
                </td>
                <td>blijft staan</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="meta">
          De balk is even lang als de waarde die eronder zat, dus je ziet terug waar iets is weggehaald. Plaats,
          provincie en postcode blijven staan: die zeggen niet wie het is. Een organisatie herkent de app niet als
          persoonsgegeven, dus die blijft staan. Staat er iets in dat er niet in hoort, dan lak je het zelf met de
          selectie.
        </p>
      </section>
      <section class="panel">
        <p>
          <strong>Word.</strong> In <code>brief.docx</code> staat dezelfde zin. Opslaan vervangt de geselecteerde tekst door balken en controleert de Word-onderdelen op resten van die tekst. Bij onzekere linkdoelen, velden of ingesloten gegevens stopt de export. Bestanden met afbeeldingen, macro’s of andere niet-controleerbare onderdelen worden niet opgeslagen.
        </p>
        <ExampleButton id="docx">Klik hier voor een Word-voorbeeld</ExampleButton>
        <p>
          <strong>PDF.</strong> In <code>brief.pdf</code> staat dezelfde zin. Pagina’s zonder balk worden ongewijzigd overgenomen, met hun eigen tekst, links en opmaak. Op een pagina met een balk verdwijnen alleen de geselecteerde tekens uit het bestand: de rest van de tekstlaag blijft origineel en doorzoekbaar, en de balk is een zwart vlak. Kan de app de plaats van de tekens niet zeker vaststellen (bijvoorbeeld bij tekst in een vorm, een Type3-lettertype of een lettertype zonder breedtes), dan wordt die pagina een afbeelding met een onzichtbare tekstlaag. De app stopt wanneer de geselecteerde tekens niet eenduidig overeenkomen met de getekende tekens. Bekijk de gelakte pagina’s vóór het downloaden. Tekst op afbeeldingen wordt niet herkend.
        </p>
        <ExampleButton id="pdf">Klik hier voor een PDF-voorbeeld</ExampleButton>
        <p>
          De eerste keer duurt het laden van het model even, en bij een lang document duurt het nalopen langer: het vak erboven zegt welk deel klaar is. Een scan of foto van een pagina wordt niet gelezen. De herkenning en exportcontrole zijn hulpmiddelen. Controleer ook niet-gelakte pagina’s, afbeeldingen en informatie die niet in de tekstselectie staat, voordat je het bestand deelt.
        </p>
      </section>
      <p class="warning">
        Gebaseerd op Rampart van National Design Studio, licentie CC BY 4.0. Het model draait als ONNX in deze pagina.
      </p>
    </>
  )
}
