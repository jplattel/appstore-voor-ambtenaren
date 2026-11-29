import { ExampleButton } from '@shared/_components'

export function StatsHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Een mbox-bestand bewaart een of meer e-mailberichten in één tekstbestand. Deze app leest het
          archief en telt wat erin zit: berichten per maand, afzenders, ontvangers, woorden, gesprekken
          en bijlagen. Het archief blijft op je computer; er wordt niets geüpload.
        </p>
        <ol>
          <li>Kies een mbox-bestand, of zet het in het vak.</li>
          <li>Bekijk de tegels en grafieken. Filter in de zijbalk op periode, persoon of onderwerp.</li>
          <li>Vul bij “Mijn adressen” je eigen e-mailadres in om verzonden en ontvangen te scheiden.</li>
          <li>Download de cijfers als CSV voor een spreadsheet.</li>
          <li>
            Met Naar PDF onderaan bij Doorgeven gaan dezelfde cijfers als één A4 naar PDF bewerken; die app krijgt
            het verslag meteen mee.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Het voorbeeldarchief bevat 96 berichten over ruim een jaar, van
          acht afzenders, met antwoorden, HTML-mail en een paar bijlagen. Zo zie je meteen hoe de
          grafieken en ranglijsten eruitzien. Kies het voorbeeld en schuif door de pagina.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Hoe de cijfers tot stand komen.</strong> Elk bericht telt één keer mee. De grootte is
          de lengte van het bericht zoals het in het archief staat, dus met kopregels en bijlagen. Een
          bijlage wordt nooit uitgepakt; alleen de soort en de grootte worden geteld. Van een bericht
          met zowel tekst als HTML telt de tekstversie mee.
        </p>
        <p>
          <strong>Wanneer.</strong> De tijd komt uit de datumregel van het bericht en wordt getoond in
          de tijdzone van je eigen computer. Een bericht zonder leesbare datum telt niet mee in de
          tijdgrafieken, maar wel in het totaal.
        </p>
        <p>
          <strong>Reactietijd.</strong> Een bericht is een antwoord wanneer het een verwijzing naar een
          eerder bericht heeft. De reactietijd is het verschil met dat eerdere bericht, maar alleen
          wanneer dat bericht ook in het archief zit. De mediaan is de middelste waarde: de helft van de
          antwoorden was sneller, de helft langzamer.
        </p>
        <p>
          <strong>Gesprekken.</strong> Berichten worden aan elkaar gekoppeld op onderwerp, zonder Re:,
          Fw: of Antw: ervoor. Dat is eenvoudig en begrijpelijk, maar een nieuw bericht met een oud
          onderwerp komt in hetzelfde gesprek terecht.
        </p>
        <p>
          <strong>Waarover.</strong> De app telt woorden van vier letters of meer in de tekst, zonder
          veelvoorkomende tussenwoorden, namen van deelnemers, links, e-mailadressen en geciteerde
          regels. Het is een ruwe indruk van de onderwerpen, geen samenvatting.
        </p>
      </section>
      <p class="warning">
        Deze app leest de gangbare mbox-varianten, met MIME, quoted-printable en base64. Een beschadigd
        bericht wordt overgeslagen; de rest gaat gewoon door. Bij een zeer groot archief kan de browser
        even nodig hebben. Splits zo'n bestand dan in delen van hooguit enkele honderden megabytes.
      </p>
    </>
  )
}
