import { ExampleButton } from '@shared/_components'
import { sheetColumnLimit, sheetRowLimit } from './xlsx'

export function PdfHelp() {
  return (
    <>
      <section class="panel">
        <p>Je wijzigt de pagina's. De woorden op een pagina blijven staan.</p>
        <p>
          De paginalijst staat in het werkvlak. De acties staan in de zijbalk ernaast, in drie groepjes:
          <strong>Geschiedenis</strong>, <strong>Toevoegen</strong> en <strong>Opslaan en splitsen</strong>. De lijst
          blijft in beeld terwijl je in de zijbalk werkt. Op een smal scherm, zoals een telefoon, zakt de zijbalk onder
          de lijst.
        </p>
        <p>
          Met <kbd>Ctrl</kbd>+<kbd>Z</kbd> zet je de laatste wijziging terug en met{' '}
          <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> zet je hem weer terug. Dat werkt ook als je net een pagina
          verwijderde.
        </p>
        <ol>
          <li>Zet PDF's, afbeeldingen, Word- of Excel-bestanden neer, of begin met een lege pagina.</li>
          <li>Bij <strong>Toevoegen</strong> zet je een lege pagina, extra bestanden of een afbeelding erbij.</li>
          <li>Kies een pagina en draai, verplaats of verwijder hem. Bij <strong>Opslaan en splitsen</strong> sla je de PDF op.</li>
          <li>
            Kies eerst een pagina in de lijst en splits daarna, of bewaar elke pagina apart. Zonder keuze staat splitsen
            uit en lees je in de zijbalk waarom.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Samenvoegen.</strong> Zet <code>brief.pdf</code> en <code>bijlage.pdf</code> samen neer. Je krijgt één PDF,{' '}
          <code>samengevoegd.pdf</code>.
        </p>
        <ExampleButton id="merge" />
        <p>
          <strong>Splitsen.</strong> Open <code>brief.pdf</code> met vier pagina's, kies pagina 2 en kies splitsen. Je krijgt{' '}
          <code>brief-gesplitst.zip</code> met deel 1 (pagina 1 en 2) en deel 2 (pagina 3 en 4).
        </p>
        <ExampleButton id="split" />
        <p>
          <strong>Afbeelding, Word en Excel.</strong> Zet <code>foto.png</code>, <code>nota.docx</code> en <code>begroting.xlsx</code>{' '}
          samen neer. Je krijgt één PDF, <code>samengevoegd.pdf</code>.
        </p>
        <ExampleButton id="sources" />
      </section>
      <p class="warning">
        Een beveiligde PDF blijft dicht. Een afbeelding komt op een A4-pagina. WebP en GIF worden eerst een PNG. Een
        Word-bestand levert de tekst op. Een Excel-blad wordt een tabel met de eerste {sheetRowLimit} rijen en{' '}
        {sheetColumnLimit} kolommen. Sla .doc en .xls eerst op als DOCX en XLSX. Het euroteken wordt EUR.
      </p>
    </>
  )
}
