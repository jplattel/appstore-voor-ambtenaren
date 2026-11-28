import { ExampleButton } from '@shared/_components'
import { groups, inputLabels } from './formats'

export function DocumentHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Zet een of meer DOCX-, PDF- of PPTX-bestanden neer. De woorden blijven behouden. De oorspronkelijke opmaak
          wordt niet gekopieerd.
        </p>
        <ol>
          <li>
            Zet de bestanden neer, of kies ze. Kies daarna de uitvoer. Bij verschillende typen zie je alleen uitvoer die
            ze allemaal ondersteunen.
          </li>
          <li>
            Kies Omzetten. De app zet de bestanden om en laat het resultaat meteen zien: bij tekst de eerste regels, bij
            Word of PDF de naam, het formaat en de grootte.
          </li>
          <li>
            Controleer het resultaat en kies Download het bestand. Wat je downloadt is precies wat je net zag; de app zet
            bij het downloaden niets opnieuw om.
          </li>
        </ol>
        <p class="meta">
          Eén bestand wordt als los bestand gedownload. Meerdere bestanden worden samen documenten.zip; elk bestand heeft
          daar ook een eigen downloadknop.
        </p>
        <p class="meta">
          Is de uitvoer een PDF, dan staat er bij het resultaat ook Naar PDF bewerken. Daarmee open je PDF bewerken en
          gaat het PDF meteen mee, om pagina's te draaien, te splitsen of samen te voegen. Bij PDF, Word, Markdown en
          TXT staat ook Zwart lakken: dan gaat het bestand naar Zwart lakken, dat namen en nummers eruit haalt.
        </p>
      </section>
      {groups.flatMap((group) =>
        group.outputs.map((output) => (
          <section class="panel" key={`${group.from}-${output.id}`}>
            <p>
              <strong>
                Van {inputLabels[group.from]} naar {output.label}
              </strong>
            </p>
            <p class="meta">Voorbeeld: {output.example}</p>
            <ExampleButton id={`${group.from}-${output.id}`} />
            <p>{output.detail}</p>
          </section>
        )),
      )}
      <p class="warning">Gescande PDF's en .doc- en .ppt-bestanden worden niet omgezet.</p>
    </>
  )
}
