import { ExampleButton } from '@shared/_components'

export function CsvHelp() {
  return (
    <>
      <section class="panel">
        <p>Je kiest zelf welke rijen en kolommen meekomen. De rest blijft op je computer.</p>
        <ol>
          <li>Zet een CSV neer. Een puntkomma, komma of tab wordt herkend.</li>
          <li>Vink rijen of kolommen uit. Boven de knoppen zie je hoeveel rijen en kolommen er nog gekozen zijn.</li>
          <li>Kopieer de selectie, of sla haar op als xlsx. Zonder minstens één rij en één kolom staan die knoppen uit.</li>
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
        een spreadsheet zet elke kolom apart.
      </p>
    </>
  )
}
