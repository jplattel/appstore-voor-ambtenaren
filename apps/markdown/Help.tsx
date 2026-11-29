import { ExampleButton } from '@shared/_components'

export function MarkdownHelp() {
  return (
    <>
      <section class="panel">
        <p>Lees en bewerk Markdown in een map op deze computer. Er wordt niets geüpload.</p>
        <ol>
          <li>Zet een map neer, of kies er een.</li>
          <li>Klik een Markdownbestand in de boom.</li>
          <li>Kies Bron voor de tekst, Opmaak om met iconen te bewerken, of Lezen voor het resultaat.</li>
          <li>Kies Sla op in de map, of gebruik Ctrl+S of Cmd+S. Het bestand in de map wordt gewijzigd.</li>
          <li>
            Met Zwart lakken gaat de tekst die je ziet naar Zwart lakken, dat namen, adressen en nummers eruit haalt. Met
            Taalniveau checken opent Tekstniveau checken en gaat dezelfde tekst mee.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> De map notulen heeft een verslag en een actielijst. De link in het verslag opent de lijst. Het voorbeeld staat niet op je computer, dus de knop heet Download een kopie.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Afbeeldingen uit de map worden getoond. Afbeeldingen op internet niet. Kan de browser de map niet wijzigen, dan heet de knop Download een kopie en bewaart die een kopie. Een andere map of het verlaten van de pagina wist wijzigingen die je niet hebt opgeslagen.
      </p>
    </>
  )
}
