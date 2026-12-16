import { ExampleButton } from '@shared/_components'
import { ocideckUrl } from './ocideck'

export function PresentatieHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Je schrijft de presentatie als Markdown en ziet elke dia meteen. De tekst wordt op dit apparaat
          bewaard, ook als je de app sluit. Er gaat niets naar een server.
        </p>
        <ol>
          <li>Typ je dia’s in het vak Markdown, of open een bestaand .md- of .ocideck-bestand.</li>
          <li>Kies bij Opmaak een licht of donker vlak en een accentkleur.</li>
          <li>Kies PowerPoint (.pptx), PDF of Marp (.md) om het bestand te bewaren.</li>
        </ol>
        <ExampleButton>Klik hier voor een voorbeeld</ExampleButton>
      </section>

      <section class="panel">
        <p>
          <strong>Een nieuwe dia.</strong> Zet een regel met alleen <code>---</code> tussen twee dia’s. Het
          eerste blad is het titelblad: daar staat de eerste kop groot, met de eerste alinea eronder.
        </p>
        <p>
          <strong>Kop.</strong> <code># Kop van de dia</code> of <code>## Kop van de dia</code>. De eerste kop
          van een dia is de titel. Een dia met alleen een kop wordt een uitspraakblad met grote letters.
        </p>
        <p>
          <strong>Punten.</strong> <code>- een punt</code>, <code>* een punt</code> of <code>+ een punt</code>.
          Zet twee spaties voor een subpunt. Met <code>1.</code> begin je een genummerde lijst, en{' '}
          <code>- [ ]</code> maakt er een afvinklijst van.
        </p>
        <p>
          <strong>Nadruk.</strong> <code>**vet**</code>, <code>*cursief*</code> en <code>`code`</code>.
        </p>
        <p>
          <strong>Citaat.</strong> <code>&gt; Een zin om te onthouden.</code> Alleen een citaat op een dia wordt
          een citatenblad; de alinea eronder is dan de bron.
        </p>
        <p>
          <strong>Codeblok.</strong> Drie accenten boven en onder een blok maken het monospace. Dat is handig
          voor een stukje tekst dat letterlijk moet blijven.
        </p>
        <p>
          <strong>Tabel.</strong> Een rij met <code>|</code> tussen de kolommen, met een streep eronder:
          <code>| Actie | Wie |</code>. Dat is dezelfde tabel als in Markdown en in OciDeck.
        </p>
        <p>
          <strong>Formule.</strong> Zet <code>$$</code> boven en onder een regel wiskunde. De formule komt
          letterlijk op de dia; deze app rekent hem niet uit.
        </p>
      </section>

      <section class="panel">
        <p>
          <strong>Afbeeldingen.</strong> Zet een foto naast de tekst met{' '}
          <code>![](images/foto.png)</code>, of over de hele dia met <code>![bg](foto.png)</code>. Zet
          de bestanden erbij met <em>Afbeeldingen toevoegen</em>, sleep ze in de app of plak een
          schermopname; ze blijven in deze presentatie zolang je het tabblad openhoudt en gaan mee in de
          PowerPoint en de PDF.
        </p>
        <p>
          <strong>Twee kolommen.</strong> Met <code>&lt;!-- _class: split --&gt;</code> boven een dia staan
          de tekst links en het beeld rechts, zoals OciDeck dat doet. Een dia met een foto achter de tekst
          krijgt een lichte waas, zodat de tekst leesbaar blijft.
        </p>
      </section>

      <section class="panel">
        <p>
          <strong>OciDeck en Marp.</strong> OciDeck is een open presentatie-app die presentaties als Marp
          Markdown bewaart. Dit gereedschap leest en schrijft hetzelfde formaat, dus je kunt een presentatie
          hier beginnen en in OciDeck afmaken, of omgekeerd. Met <em>Marp / OciDeck (.md)</em> bewaar je de
          bron met de bovenkop die OciDeck verwacht. Open dat bestand in OciDeck of in een andere
          Marp-lezer.
        </p>
        <p>
          Wat uit OciDeck meekomt: koppen, punten, genummerde lijsten, afvinklijsten, citaten, tabellen,
          codeblokken, formules, afbeeldingen, sprekersnotities en de titel, auteur en datum uit de
          bovenkop. De vormgeving van OciDeck zelf laat deze app los: hier kies je je eigen vlak en
          accentkleur.
        </p>
        <p>
          <strong>Wat hier niet wordt getekend.</strong> Grafieken, cockpits, vragen en
          Mermaid-diagrammen horen bij OciDeck. De app slaat ze niet stuk: van een grafiek blijft de titel
          staan, van een vraag de vraag met de antwoorden, en de rest blijft als bron bewaard. Open zulke
          dia’s in OciDeck om ze echt te zien.
        </p>
        <p>
          <a href={ocideckUrl} target="_blank" rel="noreferrer">
            Meer over OciDeck op librekat.nl
          </a>
        </p>
      </section>

      <section class="panel">
        <p>
          <strong>Wat er in het bestand komt.</strong> De PowerPoint is 16:9, met Arial, en je kunt hem
          daarna in PowerPoint, Keynote of LibreOffice verder bewerken. Elke dia is een aparte dia met
          tekstvakken. De PDF heeft dezelfde indeling en gebruikt een lettertype dat elke lezer kent.
        </p>
        <p>
          <strong>Wat niet meegaat.</strong> Notities voor de spreker komen in de Markdown terecht, niet in
          de PowerPoint of de PDF. Van een link blijft alleen de tekst staan. Zet zulke dingen in de
          PowerPoint zelf, of schrijf ze als punten.
        </p>
        <p>
          <strong>Te veel tekst?</strong> De app waarschuwt als een dia vol raakt. Maak de dia korter of
          splits hem in tweeën; een dia leest het prettigst met een paar regels.
        </p>
      </section>
    </>
  )
}
