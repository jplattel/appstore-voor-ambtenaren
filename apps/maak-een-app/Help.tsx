export function MaakEenAppHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze gids helpt je van een idee naar een app in de store. Je hoeft niet te kunnen programmeren, maar je moet
          wel precies kunnen zeggen wat de app moet doen. De gids gaat ervan uit dat je met een LLM-assistent in deze
          repository werkt.
        </p>
        <ol>
          <li>
            <strong>Kies je taak.</strong> Eén taak die je vaker doet, met één invoer en één uitvoer.
          </li>
          <li>
            <strong>Schrijf de opdracht.</strong> Zeven onderdelen: context, taak, voor wie, invoer, uitvoer,
            randvoorwaarden en wanneer het klaar is.
          </li>
          <li>
            <strong>Maak de prompt.</strong> Vul de velden in, kopieer de prompt en plak hem in de LLM. De vaste regels
            van deze store zitten er al in.
          </li>
          <li>
            <strong>Maak de app af.</strong> Titel, omschrijving, tags, hulp, voorbeelddata, randgevallen, toegankelijkheid
            en privacy.
          </li>
          <li>
            <strong>Controleer en deel.</strong> Vink de klaar-check af en zet de app in een pull request naar{' '}
            <code>main</code>.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> Je wilt elke week adressen uit een brief halen. Je vult in dat de invoer een
          .docx-bestand is en de uitvoer een lijst om te kopiëren. De gemaakte prompt vraagt de LLM om een plan, om de
          app in stappen te bouwen en om te eindigen met een groene <code>npm run build</code>.
        </p>
      </section>
      <p class="warning">
        Plak nooit echte persoonsgegevens, vertrouwelijke stukken of staatsgeheimen in een publieke LLM. Gebruik
        verzonnen voorbeelden. De vinkjes van de klaar-check worden alleen in deze browser bewaard en gaan nergens
        heen.
      </p>
    </>
  )
}
