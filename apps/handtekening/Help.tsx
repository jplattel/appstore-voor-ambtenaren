import { ExampleButton } from '@shared/_components'

export function SignatureHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app maakt van een foto van je handtekening een PNG met een doorzichtige achtergrond. Het papier valt
          weg en alleen de streek blijft over, zodat je hem in Word of in een PDF kunt zetten zonder wit blok
          eromheen.
        </p>
        <ol>
          <li>Zet een foto neer, of maak eerst een foto van je handtekening op een wit vel.</li>
          <li>
            Kies de kleur van de inkt. Zwart past bij een geprinte brief, blauw lijkt meer op een pen.
          </li>
          <li>
            Schuif aan de donkerte. Blijft er grijs papier staan, zet de drempel hoger. Vallen dunne streken weg, zet
            hem lager. Het voorbeeld laat met ruitjes zien wat doorzichtig is.
          </li>
          <li>Kopieer de handtekening en plak hem in je document, of sla de PNG op.</li>
          <li>
            Met Bewerken onderaan bij Doorgeven open je Afbeelding bewerken met de PNG, om hem bij te snijden of bij te
            werken.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Goede foto.</strong> Leg het vel op een tafel, niet in je hand. Zorg voor gelijk licht van boven of
          opzij, zonder schaduw van de telefoon. Fotografeer recht van boven, zodat de handtekening niet scheef staat.
          Een scheef standpunt is niet erg: de app maakt het beeld niet groter of kleiner, alleen doorzichtig.
        </p>
        <p>
          <strong>Voorbeeld.</strong> Klik hieronder voor een nagemaakte handtekening op papier. Schuif daarna aan de
          donkerte om te zien wat er gebeurt.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Je handtekening is een persoonsgegeven waarmee iemand namens jou kan tekenen. Bewaar het PNG-bestand op een
        plek die anderen niet zomaar kunnen openen, en zet hem niet in een mailhandtekening of op een website. Alles
        gebeurt op dit apparaat; er gaat niets naar een server.
      </p>
    </>
  )
}
