import { ExampleButton } from '@shared/_components'

export function DuplicateHelp() {
  return (
    <>
      <section class="panel">
        <p>Zoek bestanden met dezelfde inhoud. De naam mag verschillen. Er wordt niets geüpload.</p>
        <ol>
          <li>Zet een map neer, of kies er een.</li>
          <li>Bestanden met dezelfde inhoud komen in een groep.</li>
          <li>Sla de lijst op als tekst of csv.</li>
          <li>
            Met Naar CSV bekijken gaat dezelfde lijst meteen naar CSV bekijken, om de groepen te filteren en er een
            selectie uit te bewaren of door te geven.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Twee dezelfde brieven.</strong> Voorbeeld: in de map post staan <code>brief.docx</code> en <code>kopie/brief.docx</code> met dezelfde inhoud, en hetzelfde geldt voor twee nota's. <code>uniek.txt</code> staat er niet bij.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">De map blijft zoals hij is. Er wordt niets verwijderd.</p>
    </>
  )
}
