export function TimezonesHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Vergelijk de tijd op verschillende plekken in de wereld. De app laat je eigen tijdzone zien als
          <em> Hier</em>, en je kiest zelf welke steden je ernaast zet. De selectie blijft op dit apparaat
          bewaard.
        </p>
        <ol>
          <li>Zoek in de zijbalk een stad en klik erop om hem aan de kaart en de kaarten toe te voegen.</li>
          <li>Kies bij <em>Vergelijk met</em> een plek, of klik op een speld op de kaart.</li>
          <li>Bekijk per plek de tijd, de datum, de offset en het verschil met de referentie.</li>
        </ol>
      </section>

      <section class="panel">
        <p>
          <strong>De kaart.</strong> De verticale stroken zijn de tijdzones van UTC−12 tot UTC+12. De
          genummerde spelden horen bij de genummerde kaarten eronder. Beweeg over een speld voor de naam en
          de tijd, of klik erop om die stad als referentie te kiezen.
        </p>
        <p>
          <strong>Halve en afwijkende zones.</strong> Niet elk land houdt hele uren aan. India staat op
          UTC+5:30, Nepal op UTC+5:45 en sommige delen van Australië op een halfuur. De kaart gebruikt vaste
          stroken van een uur; de echte offset staat altijd op de kaart van de stad.
        </p>
      </section>

      <section class="panel">
        <p>
          <strong>Voor of achter.</strong> Bij een kaart staat bijvoorbeeld “6 uur voor”: de klok daar
          staat zes uur verder dan bij de referentie. Staat er “morgen” of “gisteren”, dan valt de datum
          daar net anders.
        </p>
        <p>
          <strong>Zomertijd.</strong> De tijden en onderlinge verschillen komen uit de tijdzonegegevens van
          je browser en apparaat. Daardoor kloppen zomertijd en gebieden met een halfuurzone automatisch.
          Houd je besturingssysteem bijgewerkt voor de nieuwste regels.
        </p>
        <p>
          <strong>Offline.</strong> De app verstuurt niets en werkt zonder internet. De wereldkaart is een
          vereenvoudigde weergave van Natural Earth 1:110m land (publiek domein).
        </p>
      </section>
    </>
  )
}
