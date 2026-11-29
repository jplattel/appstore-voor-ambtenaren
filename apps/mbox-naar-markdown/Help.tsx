import { ExampleButton } from '@shared/_components'

export function MboxHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Een mbox-bestand bewaart een of meer e-mailberichten in één tekstbestand. Deze app maakt van elk
          bericht een eigen Markdown-bestand. Het archief blijft op je computer; er wordt niets geüpload.
        </p>
        <ol>
          <li>Kies een mbox-bestand, of zet het in het vak.</li>
          <li>Kies een bericht in de lijst om het Markdown-bestand te bekijken.</li>
          <li>Kies een patroon voor de bestandsnamen.</li>
          <li>Download één bestand, of de hele set als zip.</li>
          <li>
            Met Zwart lakken gaat het bericht dat je bekijkt naar Zwart lakken, dat namen, adressen en nummers eruit
            haalt. Handig als je een mail wilt doorsturen of openbaar maken.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Het voorbeeldarchief heeft vier berichten: een gewone e-mail, een
          bericht met een tekst- en een HTML-versie, een uitnodiging met alleen HTML en een bericht met
          een PDF-bijlage. Kies het voorbeeld en blader door de lijst.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Wat er in het Markdown-bestand komt.</strong> Bovenaan staan de afzender, ontvanger,
          datum en het onderwerp als metadata. Daaronder staat de tekst. Een HTML-mail wordt omgezet naar
          Markdown. Een bericht met alleen HTML krijgt dus ook een leesbaar Markdown-bestand.
        </p>
        <p>
          <strong>Bijlagen.</strong> Bijlagen staan nooit in het Markdown-bestand zelf. Zet de keuze in de
          zip aan om ze in de map <code>bijlagen</code> mee te nemen. Dat is handig voor een complete
          bewaarkopie, maar kan de zip groot maken.
        </p>
        <p>
          <strong>Bestandsnamen.</strong> Kies datum en onderwerp, een volgnummer, of alleen het onderwerp.
          Ongeldige tekens worden vervangen en dubbele namen krijgen een nummer. Zo kan de zip altijd
          worden uitgepakt.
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
