import { ExampleButton } from '@shared/_components'

export function ShrinkHelp() {
  return (
    <>
      <section class="panel">
        <p>
          Deze app maakt van elke pagina een afbeelding en zet die afbeeldingen in een nieuwe PDF. Daardoor wordt het
          bestand meestal veel kleiner, maar de tekst is daarna niet meer te selecteren of te doorzoeken.
        </p>
        <ol>
          <li>Zet een PDF neer.</li>
          <li>Kies onder Kwaliteit hoe scherp de pagina's moeten blijven.</li>
          <li>Kies Verkleinen. Je ziet meteen hoe groot het resultaat is.</li>
          <li>
            Past het nog niet? Kies een lagere kwaliteit en probeer opnieuw. Daarna sla je het bestand op, of je geeft
            het onderaan bij Doorgeven meteen door aan PDF naar afbeeldingen.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Wat de standen doen.</strong> Licht is 96 dpi en bedoeld voor een scherm of een e-mail. Normaal is
          144 dpi en blijft goed leesbaar. Hoog is 200 dpi en houdt ook kleine letters en dunne lijnen scherp.
        </p>
        <p>
          <strong>Voorbeeld.</strong> Klik hieronder voor een PDF met twee fotopagina's. Kies Normaal en daarna
          Verkleinen; het verschil in grootte staat meteen in de zijbalk.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        De tekstlaag, links, formuliervelden en een digitale handtekening verdwijnen. Bewaar het origineel als je die
        later nog nodig hebt. Een beveiligde PDF gaat niet open. Een PDF met alleen tekst wordt door deze omzetting
        juist groter: de letters worden dan plaatjes.
      </p>
    </>
  )
}
