import { ExampleButton } from '@shared/_components'

export function DrawHelp() {
  return (
    <>
      <section class="panel">
        <p>Je tekent op de pagina. De tekening wordt vast op de PDF gezet.</p>
        <p>
          De pagina staat links in het werkvlak en houdt de volle breedte van dat vlak. Het gereedschap staat in de
          zijbalk ernaast, in groepjes: Gereedschap, Pagina, Geschiedenis en Opslaan. Onderaan de pagina staat de kaart
          Doorgeven. Op een smal scherm, zoals een telefoon, zakt de zijbalk onder de pagina en kun je gewoon door
          blijven tekenen.
        </p>
        <ol>
          <li>Zet een PDF neer.</li>
          <li>
            Kies bij Gereedschap pen of markeerstift en teken. De gum haalt een lijn weg. Bij de pen kies je ook een
            kleur.
          </li>
          <li>
            Ongedaan maakt de laatste stap ongedaan. Blader bij Pagina naar een andere pagina om daar te tekenen.
          </li>
          <li>
            Sla de PDF op bij Opslaan, of geef hem onderaan bij Doorgeven meteen door aan PDF verkleinen.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Markeren.</strong> Voorbeeld: <code>brief.pdf</code> heeft een gele markering door Gemeentebrief en een rode streep op pagina 1.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Een beveiligde PDF gaat niet open. Een digitale handtekening op de PDF blijft daarna niet geldig. Na het opslaan staat de tekening vast op de pagina.
      </p>
    </>
  )
}
