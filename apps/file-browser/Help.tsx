import { ExampleButton } from '@shared/_components'

export function BrowserHelp() {
  return (
    <>
      <section class="panel">
        <p>Bekijk een map op deze computer. Er wordt niets geüpload.</p>
        <ol>
          <li>Zet een map neer, of kies er een.</li>
          <li>Zoek op paden, markeer favorieten, of open een submap.</li>
          <li>Exporteer de lijst, of sla de huidige map, zoekopdracht of favorieten op als zip.</li>
          <li>
            Met Naar CSV bekijken gaat dezelfde lijst meteen naar CSV bekijken, om te filteren, kolommen uit te zetten
            en een selectie te bewaren of door te geven.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Zoek paden.</strong> Voorbeeld: zet <code>post</code> neer en zoek daarna op <code>2024 pdf</code>. Beide woorden mogen ergens in het pad staan.
        </p>
        <ExampleButton id="search" />
      </section>
      <section class="panel">
        <p>
          <strong>Favorieten.</strong> Voorbeeld: markeer <code>brief.docx</code> in de map post en toon daarna alleen gemarkeerde paden.
        </p>
        <ExampleButton id="favorites" />
      </section>
      <section class="panel">
        <p>
          <strong>Lijst exporteren.</strong> Voorbeeld: <code>post.txt</code> is één pad per regel. <code>post.csv</code> voegt soort en grootte toe.
        </p>
        <ExampleButton id="list" />
      </section>
      <section class="panel">
        <p>
          <strong>Opslaan als zip.</strong> Voorbeeld: de map waar je in zit, de zoekopdracht of de favorieten worden <code>post.zip</code>.
        </p>
        <ExampleButton id="zip" />
      </section>
      <p class="warning">De oorspronkelijke map blijft zoals hij is.</p>
    </>
  )
}
