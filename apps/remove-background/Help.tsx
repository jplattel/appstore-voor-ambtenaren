import { ExampleButton } from '@shared/_components'

export function BackgroundHelp() {
  return (
    <>
      <section class="panel">
        <p>De achtergrond wordt transparant. Het resultaat is een PNG. Er wordt niets verstuurd.</p>
        <ol>
          <li>Zet een of meer PNG-, JPEG-, WebP- of GIF-bestanden neer, of kies bestanden.</li>
          <li>Kies Verwijder de achtergrond. Bij meer foto's gebeurt dat één voor één.</li>
          <li>Bewaar de PNG's los, of als één zip. Het raster laat de transparantie zien.</li>
          <li>Met Bewerken bij een resultaat gaat die PNG meteen naar Afbeelding bewerken.</li>
        </ol>
      </section>
      <section class="panel">
        <p>
          <strong>Voorbeeld.</strong> <code>foto.jpg</code> wordt <code>foto.png</code>. Een persoon of voorwerp op een rustige achtergrond werkt het best.
        </p>
        <ExampleButton />
      </section>
      <p class="warning">
        Dit is een klein U²-Net-model, niet de volledige versie van 176 MB, zodat de app één bestand blijft. Haar, fijne randen en een drukke achtergrond kunnen blijven staan. Een GIF wordt het eerste frame.
      </p>
    </>
  )
}
