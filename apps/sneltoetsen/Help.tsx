export function SneltoetsenHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app verzamelt de sneltoetsen van de programma's die hier het meest gebruikt worden. Je kiest een kaart,
          kiest voor welk systeem hij is, en bewaart hem als PDF. Die PDF kun je uitprinten en naast je toetsenbord
          leggen.
        </p>
        <ol>
          <li>
            Kies links een kaart: Word, Excel, PowerPoint, Outlook, Chrome, Edge, Firefox, Windows 11, macOS of
            Verkenner.
          </li>
          <li>
            Kies boven de kaart <strong>Windows</strong>, <strong>macOS</strong> of <strong>Beide</strong>. Op de Mac is
            ⌘ de toets waar Ctrl op Windows zit; daarom heeft elke kaart twee versies. Bij <em>Beide</em> zet de PDF
            Windows en macOS in twee kolommen naast elkaar, voor een team dat door elkaar heen werkt.
          </li>
          <li>
            Klik op <strong>Bewaar als PDF</strong>. De kaart komt als A4 in je map Downloads te staan, met het merk van
            de Pilot bovenaan en de datum eronder.
          </li>
        </ol>
      </section>

      <section class="panel">
        <p>
          <strong>Een eigen kaart.</strong> Met <em>Kopieer en pas aan</em> maak je van een bestaande kaart een eigen
          versie: regels weghalen, toetsen aanpassen, groepen toevoegen. Met <em>Nieuwe kaart</em> begin je leeg. Elke
          regel bestaat uit twee velden: de toetsen en wat ze doen. Schrijf de toetsen met een plus ertussen, zoals{' '}
          <code>Ctrl + Shift + S</code>; elk stukje komt in de PDF in een eigen vakje.
        </p>
        <p>
          Je eigen kaarten blijven in deze browser bewaard, ook als je de app sluit. Met{' '}
          <strong>Bewaar als bestand</strong> zet je ze allemaal in één JSON-bestand, om ze naar een collega te sturen
          of op een andere computer te openen met <strong>Open een bestand</strong>. Er gaat niets naar een server.
        </p>
      </section>

      <section class="panel">
        <p>
          <strong>Over de inhoud.</strong> Elke kaart noemt de meest gebruikte sneltoetsen, niet alle. Fabrikanten
          veranderen ze weleens tussen versies, en instellingen kunnen ze laten afwijken. Klopt iets niet, kijk dan in
          het menu van het programma: daar staat de toets achter de opdracht. Een eigen kaart is de plek om de
          afspraken van je eigen afdeling vast te leggen.
        </p>
        <p class="meta">
          Voor de PDF gaat het lettertype DejaVu Sans mee in het bestand. Dat is nodig omdat de standaardlettertypen in
          een PDF geen ⌘, ⇧ of pijl kennen. De app zelf gebruikt gewoon de letter van je systeem.
        </p>
      </section>
    </>
  )
}
