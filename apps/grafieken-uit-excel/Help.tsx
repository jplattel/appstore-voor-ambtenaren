import { ExampleButton } from '@shared/_components'

export function ExcelHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Excel bewaart een grafiek niet als plaatje, maar als een klein bestandje met de vorm en de getallen erin. Deze
          app leest dat en tekent de grafiek opnieuw. Zo krijg je een scherpe afbeelding zonder dat je iets hoeft te
          kopiëren of te plakken.
        </p>
        <ol>
          <li>Zet een Excel-werkmap neer (.xlsx of .xlsm). Dat is genoeg; je hoeft niets te selecteren.</li>
          <li>
            Elke grafiek uit het bestand komt in de lijst te staan. Kies de verhouding en de scherpte in de kolom
            ernaast.
          </li>
          <li>
            Kies bij een grafiek Kopieer om hem meteen in je verslag te plakken, of PNG of SVG om hem op te slaan. Met
            de knoppen onder Opslaan krijg je alle grafieken in één zip.
          </li>
          <li>
            Met Bewerken bij een grafiek open je Afbeelding bewerken met de PNG, om er bijvoorbeeld een pijl of een
            tekst bij te zetten.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Welke grafieken.</strong> Kolommen, staven (ook gestapeld en in procenten), lijnen, vlakken, taarten,
          ringen en spreidingsgrafieken. Een 3D-grafiek wordt plat getekend. Van een combinatiegrafiek wordt het eerste
          type getekend. Een radargrafiek, watervalgrafiek of trechtergrafiek kan de app niet namaken.
        </p>
        <p>
          <strong>Waarom het er iets anders uitziet.</strong> De getallen, de reeksnamen, de titels en de kleuren komen
          uit je bestand. De opmaak eromheen maakt de app zelf: een rustig raster, Nederlandse getallen en een leesbare
          legenda. Zo ziet de afbeelding er in elk document hetzelfde uit.
        </p>
        <p>
          <strong>Grafiek als plaatje.</strong> Staat er een grafiek in het werkblad die iemand als afbeelding heeft
          geplakt, dan vind je die onderaan bij de afbeeldingen in het bestand. Die wordt niet opnieuw getekend, maar
          wel uitgepakt.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Oud .xls-formaat.</strong> Een bestand dat eindigt op .xls kan de app niet lezen. Open het in Excel en
          kies Opslaan als, Excel-werkmap (.xlsx).
        </p>
        <p>
          <strong>Niets gevonden.</strong> Een grafiek uit een draaitabel, een sparkline in een cel of een grafiek van
          een invoegtoepassing staat niet als grafiek in het bestand. Klik de grafiek in Excel aan en kies Grafiek
          ontwerpen, Grafiek verplaatsen, Nieuw werkblad. Daarna vindt de app hem wel.
        </p>
      </section>
      <p class="warning">
        Het bestand wordt op dit apparaat gelezen. Er gaat niets naar een server, ook niet als je een grafiek kopieert.
        Let wel op wat er in de werkmap staat: de afbeelding kan getallen tonen die je niet wilt delen.
      </p>
    </>
  )
}
