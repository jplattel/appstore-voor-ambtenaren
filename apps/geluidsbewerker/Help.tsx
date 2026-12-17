export function GeluidsbewerkerHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app bewerkt geluid op je eigen apparaat. Kies een audiobestand, bekijk de golfvorm en knip of wijzig het.
          Er wordt niets verstuurd en er is geen internetverbinding nodig.
        </p>
        <ol>
          <li>Zet een WAV-, MP3-, OGG- of M4A-bestand neer, of kies het met de knop.</li>
          <li>
            Sleep over de golfvorm om een stuk te selecteren. Klik zonder te slepen om de afspeelkop te verzetten.
            Gebruik anders de vakjes Vanaf en Tot in de zijbalk voor een precieze selectie.
          </li>
          <li>
            Kies in de zijbalk wat je met de selectie wilt doen: knippen, alleen de selectie houden of omkeren. Zonder
            selectie gelden omkeren, volume, normaliseren en fade voor het hele bestand.
          </li>
          <li>Kies Bewaar WAV om het resultaat op te slaan. De app maakt altijd een 16-bits WAV-bestand.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Afspelen.</strong> Met Afspelen hoor je de selectie, of anders het stuk vanaf de afspeelkop tot het
          einde. Druk nog een keer om te stoppen.
        </p>
        <p>
          <strong>Volume en fade.</strong> Met de volumeschuif zet je het volume van de selectie of het hele bestand
          tussen 0 en 200 procent. Normaliseren maakt de luidste piek ongeveer 95 procent, zodat het geluid niet
          clipt. Een fade in of uit werkt op de selectie, of anders op het hele bestand.
        </p>
      </section>
      <p class="warning">
        De app bewaart je bestand niet: sluit je het tabblad, dan is het weg. Grote bestanden vragen veel geheugen.
        De kwaliteit kan niet beter worden dan het bronbestand: een MP3 blijft na het opslaan als WAV dezelfde
        kwaliteit houden, maar wordt wel groter. Bewaar het origineel voordat je gaat knippen of wijzigen.
      </p>
    </>
  )
}
