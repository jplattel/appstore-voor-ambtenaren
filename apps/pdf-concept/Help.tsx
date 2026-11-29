import { ExampleButton } from '@shared/_components'

export function ConceptHelp() {
  return (
    <>
      <section class="panel">
        <p>Het watermerk komt over de tekst heen. De tekst blijft leesbaar.</p>
        <p>
          De pagina staat links in het werkvlak en blijft daar staan terwijl je aanpast. Alle bediening staat in de
          zijbalk ernaast, in groepjes: Tekst, Opmaak, Pagina en Opslaan. Het voorbeeld werkt direct mee met elke
          wijziging. Op een smal scherm, zoals een telefoon, zakt de zijbalk onder de pagina.
        </p>
        <ol>
          <li>Zet een PDF neer.</li>
          <li>
            Komt de PDF uit PDF bewerken, dan staat hij hier al in: daar kies je Concept stempelen en gaat de PDF
            meteen mee.
          </li>
          <li>Kies bij Tekst de tekst of een van de voorbeelden.</li>
          <li>Kies bij Opmaak de kleur en hoe sterk het watermerk is.</li>
          <li>
            Bekijk de pagina's in het werkvlak. Met Vorige en Volgende bij Pagina blader je, en je kiest of elke pagina
            een watermerk krijgt of alleen de pagina die je ziet. Het voorbeeld is wat er opgeslagen wordt.
          </li>
          <li>Sla de PDF op bij Opslaan, of geef hem onderaan bij Doorgeven meteen aan Zwart lakken.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Concept.</strong> Voorbeeld: <code>brief.pdf</code> krijgt schuin het woord CONCEPT op beide pagina's.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Een beveiligde PDF gaat niet open. Een digitale handtekening op de PDF blijft daarna niet geldig.
      </p>
    </>
  )
}
