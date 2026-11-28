import { ExampleButton } from '@shared/_components'

export function ImageHelp() {
  return (
    <>
      <section class="panel">
        <p>Je haalt de ingebedde afbeeldingen uit het bestand. Het bestand zelf blijft staan.</p>
        <ol>
          <li>Zet een PDF, een Word-bestand of een PowerPoint neer.</li>
          <li>Bekijk welke afbeeldingen erin zitten.</li>
          <li>Sla er één op, of kies Deze afbeeldingen als zip voor één bron. Met Alle afbeeldingen als zip bewaar je alles in één keer.</li>
          <li>Met Bewerken bij een afbeelding open je Afbeelding bewerken; die app krijgt het bestand meteen mee.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>PDF.</strong> <code>brief.pdf</code> met een logo erin.
        </p>
        <ExampleButton id="pdf" />
        <p>
          <strong>Word.</strong> <code>brief.docx</code> met een logo erin.
        </p>
        <ExampleButton id="docx" />
        <p>
          <strong>PowerPoint.</strong> <code>presentatie.pptx</code> met een logo erin.
        </p>
        <ExampleButton id="pptx" />
      </section>
      <p class="warning">
        Een oud .doc of .ppt gaat niet. Een beveiligde PDF gaat niet. Een EMF of WMF heeft geen voorbeeld. Dezelfde
        afbeelding komt één keer terug, en een plaatje van een paar pixels blijft achterwege.
      </p>
    </>
  )
}
