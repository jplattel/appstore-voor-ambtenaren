import { ExampleButton } from '@shared/_components'

export function TextHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app kijkt naar de vorm van een tekst, niet naar de inhoud. Hij telt woorden en zinnen en zoekt naar
          lange zinnen, lange woorden, ambtelijke woorden en zinnen met 'worden'.
        </p>
        <ol>
          <li>
            Plak een tekst of open een bestand. Elk tekstbestand kan: TXT, Markdown, CSV, JSON, HTML en meer. DOCX en
            PDF worden ook gelezen.
          </li>
          <li>
            Komt de tekst uit een andere app, zoals een selectie uit CSV bekijken of een stuk uit de
            Markdown-bewerker, dan staat hij er al in. Je kunt hem hier meteen aanpassen.
          </li>
          <li>Bekijk de indruk links in de zijbalk. Groen leest vlot, oranje kan eenvoudiger, rood is nog taai.</li>
          <li>
            Loop de lijsten na: begin bij de langste zinnen. Hak ze in tweeën en vervang ambtelijke woorden door het
            gewone alternatief dat ernaast staat.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Wat de app telt.</strong> Een zin van 25 woorden of meer is lang. Een woord van 13 letters of meer
          is lang. Bij ambtelijke woorden staat een gewoon alternatief, zoals <code>derhalve</code> wordt{' '}
          <code>daarom</code>. De score weegt die punten samen.
        </p>
        <p>
          <strong>Voorbeeld.</strong> Klik hieronder voor een korte ambtelijke brief. Je ziet meteen lange zinnen en
          woorden als <code>overeenkomstig</code> en <code>teneinde</code>.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Dit is een indicatie, geen officiële B1-toets. De app controleert geen spelling, grammatica of feiten. Een scan
        of foto in een PDF wordt niet gelezen; oudere .doc-bestanden ook niet.
      </p>
    </>
  )
}
