import { ExampleButton } from '@shared/_components'

export function LinksHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app zoekt koppelingen in Word-, PowerPoint- en Excel-bestanden en zet er een nieuw adres in. Denk aan een
          intranet dat is verhuisd, een map die anders heet, of een site die van <code>.html</code> naar een schone link
          gaat. Je bewaart een kopie; de originelen blijven staan.
        </p>
        <ol>
          <li>Zet je bestanden neer en bekijk welke koppelingen erin staan.</li>
          <li>Vul in wat er veranderd is, bijvoorbeeld het oude en het nieuwe webadres.</li>
          <li>Vink aan wat goed is en download de bijgewerkte bestanden.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> In <code>werkwijze.docx</code> staan twee koppelingen naar{' '}
          <code>wiki.oude-intranet.nl</code> en één adres als gewone tekst. Kies Website verhuisd, vul{' '}
          <code>wiki.oude-intranet.nl</code> en <code>wiki.nieuwe-intranet.nl</code> in, en de drie adressen staan goed.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Twee soorten.</strong> Een echte koppeling heeft een adres achter de tekst. Staat het adres zelf in het
          document, dan noemt de app dat <em>als tekst</em>. Beide worden gevonden en aangepast.
        </p>
        <p>
          <strong>Meerdere regels.</strong> Een document heeft soms linkjes naar twee oude sites. Voeg dan een tweede regel
          toe; de regels gelden na elkaar. Met <em>Meer opties</em> kies je ook een andere manier van zoeken, zoals{' '}
          <em>de link bevat</em> of een patroon.
        </p>
      </section>
      <p class="warning">
        De app vervangt alleen het adres; de opmaak en de rest van het bestand blijven zoals ze waren. Lees de
        voorstellen bij stap 3 wel na: een regel die te ruim is, pakt ook linkjes aan die je wilde houden. Een koppeling
        die niet gevonden wordt, blijft op het oude adres staan en de app zegt dat na het opslaan.
      </p>
    </>
  )
}
