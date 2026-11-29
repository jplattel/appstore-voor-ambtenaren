import { ExampleButton } from '@shared/_components'

export function CsvHelp() {
  return (
    <>
      <section class="panel">
        <p>Je kiest zelf welke rijen en kolommen meekomen. De rest blijft op je computer.</p>
        <ol>
          <li>
            Zet een of meer CSV's neer. Een puntkomma, komma of tab wordt herkend. Bestanden met dezelfde kop worden
            samengevoegd; een bestand met andere kolommen wordt overgeslagen en in de melding genoemd.
          </li>
          <li>
            Typ in een kolom boven de tabel om te zoeken. Hoofdletters en accenten maken niet uit, en de kolommen
            werken samen: elke kolom met tekst moet kloppen. Onder het zoekveld staat bij veel kolommen een keuzelijst
            met de waarden uit het bestand; kies er één om alleen die rijen te zien.
          </li>
          <li>
            Klik op een kolomkop om te sorteren: eerst omhoog, nog eens omlaag, en een derde keer terug naar de
            volgorde van het bestand. Kopiëren en opslaan nemen die volgorde over.
          </li>
          <li>
            Met Voeg gevonden rijen toe kies je in één keer alle rijen die bij de zoekopdracht passen. Laat gevonden
            rijen los haalt ze weer uit de keuze.
          </li>
          <li>Vink rijen of kolommen uit. Boven de knoppen zie je hoeveel rijen en kolommen er nog gekozen zijn.</li>
          <li>
            Onder de tabel staat bij elke getalkolom het totaal van de rijen die je nu ziet. Filter je, dan telt het
            totaal alleen de gevonden rijen.
          </li>
          <li>
            Kopieer de selectie, of sla haar op als xlsx, CSV, PDF of platte tekst. Bij CSV kies je de scheiding:
            puntkomma voor Excel, komma of tab. De PDF is een A4-tabel met de kop op elke pagina en echte tekst, dus
            zoeken en kopiëren werken. In de tekst staan de kolommen onder elkaar uitgelijnd, één regel per rij. Zonder
            minstens één rij en één kolom staan die knoppen uit.
          </li>
          <li>
            Onderaan bij Doorgeven gaat het resultaat meteen naar een andere app. Naar PDF bewerken legt de PDF als pagina's in
            PDF bewerken, om hem bij een brief te leggen of te splitsen. Taalniveau checken opent Tekstniveau checken
            met de tekst erin, om te zien hoe makkelijk die leest. Zwart lakken opent Zwart lakken met dezelfde tekst,
            om telefoonnummers, namen of andere persoonsgegevens eruit te halen voordat je de selectie deelt.
          </li>
          <li>
            Komt de lijst uit een andere app, zoals Bestanden zoeken of Dubbele bestanden, dan opent deze app met dat
            CSV-bestand er al in.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> In <code>adressen.csv</code> zet je de kolom telefoon uit en kiest opslaan. Het
          bestand heet <code>adressen.xlsx</code>.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Alleen de eerste 200 rijen staan in beeld. Kopiëren en opslaan gebruiken wel alle aangevinkte rijen. Plakken in
        een spreadsheet zet elke kolom apart. In de PDF gaan hoogstens 5.000 rijen; is de selectie groter, dan zegt de
        melding dat.
      </p>
    </>
  )
}
