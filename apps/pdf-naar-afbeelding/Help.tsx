import { ExampleButton } from '@shared/_components'

export function ImagesHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Elke gekozen pagina wordt een losse afbeelding. Heb je één pagina, dan sla je één bestand op. Zijn het er
          meer, dan krijg je ze samen in een zip.
        </p>
        <ol>
          <li>Zet een PDF neer.</li>
          <li>Kies het formaat: PNG, JPEG of WebP.</li>
          <li>
            Kies de resolutie. Scherm is klein en snel, Normaal is goed voor de meeste documenten, Print is scherp
            genoeg om te drukken.
          </li>
          <li>Vul bij Pagina's welke pagina's je wilt, of laat het leeg voor alle pagina's.</li>
          <li>Kies Maak afbeeldingen. Daarna kun je ze één voor één of samen opslaan.</li>
          <li>
            Met Bewerken bij een afbeelding open je Afbeelding bewerken; die app krijgt het bestand meteen mee.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Met de voorbeeld-PDF maak je van pagina 1 een PNG. Zet bij Pagina's{' '}
          <code>1</code> en kies Scherm.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Een beveiligde PDF gaat niet open. Bij veel pagina's op een hoge resolutie heeft de browser veel geheugen
        nodig; kies dan eerst een lagere resolutie of een kleiner aantal pagina's. De app toont de pagina zoals hij
        eruitziet, ook als de tekst in de PDF zelf staat.
      </p>
    </>
  )
}
