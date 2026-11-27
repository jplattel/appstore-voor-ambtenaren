import { ExampleButton } from '@shared/_components'

export function LinksHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app vervangt tekst in Word-, PowerPoint- en Excel-bestanden. Dat kan gewone tekst zijn — een projectnaam
          die is veranderd, een afdeling die anders heet, een typefout in een standaardzin — of een koppeling die naar
          een oud adres wijst. Je bewaart een kopie; de originelen blijven staan.
        </p>
        <ol>
          <li>Zet je bestanden neer. De app leest alle tekst, ook kop- en voetteksten, notities en celtekst.</li>
          <li>Vul in wat er nu staat en wat ervoor in de plaats komt. Dat kan ook een heel webadres zijn.</li>
          <li>Vink aan wat goed is en download de bijgewerkte bestanden.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> In <code>werkwijze.docx</code> staat twee keer{' '}
          <code>Programma Digitale Weerbaarheid</code>, en er staan drie koppelingen naar{' '}
          <code>wiki.oude-intranet.nl</code>. Kies Tekst vervangen om de projectnaam aan te passen, of Website verhuisd
          om de adressen goed te zetten.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Gewone tekst of een koppeling.</strong> Een tekstregel pakt elk stuk tekst dat je intypt, waar het ook
          staat. Een linkregel pakt de adressen. Staat een adres als gewone tekst in het document, dan noemt de app dat
          <em> als tekst</em>; ook dat wordt gevonden en aangepast.
        </p>
        <p>
          <strong>Woorden die verdeeld zijn.</strong> Word bewaart een woord soms in twee stukjes, bijvoorbeeld omdat
          één letter vet is. De app zet de alinea eerst weer aan elkaar, zoekt daarin en schrijft het resultaat terug.
          Daardoor wordt ook zo'n woord in één keer goed vervangen.
        </p>
        <p>
          <strong>Meerdere regels.</strong> Voeg een tweede regel toe als er meer moet veranderen; de regels gelden na
          elkaar. Met <em>Meer opties</em> kies je een andere manier van zoeken, of laat je hoofdletters buiten
          beschouwing.
        </p>
      </section>
      <p class="warning">
        De opmaak en de rest van het bestand blijven zoals ze waren. Lees de voorstellen bij stap 3 wel na: een regel
        die te ruim is, pakt ook plekken aan die je wilde houden. Een wijziging die niet gevonden wordt, blijft staan en
        de app zegt dat na het opslaan.
      </p>
    </>
  )
}
