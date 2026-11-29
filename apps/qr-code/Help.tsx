import { ExampleButton } from '@shared/_components'

export function QrHelp() {
  return (
    <>
      <section class="panel">
        <p>De code wordt op dit apparaat gemaakt. Er wordt niets verstuurd.</p>
        <ol>
          <li>Kies tekst of wifi.</li>
          <li>Vul de tekst in, of de netwerknaam, de beveiliging en het wachtwoord.</li>
          <li>Kies Maak de QR-code. Het voorbeeld verschijnt.</li>
          <li>Kies Download de PNG om de afbeelding te bewaren.</li>
          <li>Met Naar PDF onderaan bij Doorgeven zet je de code op een A4 in PDF bewerken, om hem af te drukken.</li>
          <li>
            Met Bewerken onderaan bij Doorgeven open je de PNG in Afbeelding bewerken, om er een pijl, kader of tekst
            bij te zetten. De afbeelding gaat meteen mee.
          </li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Tekst.</strong> <code>https://example.com/</code> wordt <code>qr-code.png</code>.
        </p>
        <ExampleButton />
      </section>
      <section class="panel">
        <p>
          <strong>Wifi.</strong> Een telefoon leest de code en kan op het netwerk. <code>Gastnetwerk</code> wordt{' '}
          <code>qr-wifi.png</code>.
        </p>
        <ExampleButton id="wifi" />
        <p>
          Kies dezelfde beveiliging als het netwerk. WPA/WPA2 past bij de meeste netwerken. WPA3 is voor een netwerk
          dat geen oudere apparaten toelaat. Zet verborgen netwerk aan als de naam niet in de lijst staat.
        </p>
      </section>
      <p class="warning">
        Een heel lange tekst past niet in één code. Deel een wifi-code alleen met mensen die op het netwerk mogen.
      </p>
    </>
  )
}
