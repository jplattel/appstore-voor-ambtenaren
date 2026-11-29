import { ExampleButton } from '@shared/_components'

export function EditHelp() {
  return (
    <>
      <section class="panel">
        <p>De afbeelding blijft op dit apparaat. Draaien, afdekken, formaat en kleur worden in de browser uitgerekend.</p>
        <p>
          Alle bediening staat in de zijbalk naast de foto, in groepjes: Geschiedenis, Afdekken, Tekenen, Bijsnijden,
          Draaien en spiegelen, Formaat, Kleur en Opslaan als. De foto blijft in beeld terwijl je in de
          zijbalk schuift. Op een smal scherm, zoals een telefoon, zakt de zijbalk onder de foto. Onderaan de pagina
          staat de kaart Doorgeven.
        </p>
        <p>
          Met <kbd>Ctrl</kbd>+<kbd>Z</kbd> ga je een stap terug en met <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>{' '}
          weer vooruit. Dat geldt voor draaien, spiegelen, vlakken en tekenen; aan kleur en formaat schuif je gewoon
          opnieuw.
        </p>
        <ol>
          <li>Zet een PNG, JPEG, WebP of GIF neer.</li>
          <li>Kies bij Afdekken Vervagen of Zwart en sleep een vlak over het deel dat weg moet.</li>
          <li>Of kies bij Tekenen een rechthoek, cirkel, pijl of tekstvak. Kies eerst een kleur.</li>
          <li>
            Kies bij Bijsnijden een verhouding en sleep een kader over het deel dat je houdt. Met Toepassen wordt de
            foto dat stuk; met Hele foto haal je het bijsnijden weer weg.
          </li>
          <li>
            Draai of spiegel de afbeelding bij Draaien en spiegelen, recht zo nodig een beetje, en kies bij Formaat de
            nieuwe afmeting.
          </li>
          <li>Schuif bij Kleur helderheid, contrast en verzadiging, of kies Zwart-wit.</li>
          <li>Kies bij Opslaan als PNG, JPEG of WebP. Bij JPEG en WebP stel je de kwaliteit in.</li>
          <li>
            Kies bij Op meer afbeeldingen extra foto's en pas hetzelfde recept toe. Je krijgt een zip met alle
            resultaten.
          </li>
          <li>
            Met Naar PDF onderaan bij Doorgeven zet je de bewerkte afbeelding op een pagina in PDF bewerken, zonder
            eerst op te slaan.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> <code>foto.jpg</code> van 960 × 640 krijgt contrast 140%, breedte 480, een vervaagd
          vlak over het woord FOTO en een pijl naar de zon. Het bestand wordt <code>foto-bewerkt.jpg</code>.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Een GIF wordt een stilstaand beeld van het eerste frame. Een vervaagd of zwart vlak vervangt die pixels in het
        opgeslagen bestand. Rechtzetten snijdt de hoeken bij zodat de foto het kader vult. Breedte en hoogte mogen
        hoogstens 8000 pixels zijn.
      </p>
    </>
  )
}
