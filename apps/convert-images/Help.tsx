import { ExampleButton } from '@shared/_components'
import { outputs } from './formats'

export function ImageHelp() {
  return (
    <>
      <section class="panel">
        <p>PNG, JPEG, WebP of GIF erin. PNG, JPEG of WebP eruit.</p>
        <ol>
          <li>Zet een of meer afbeeldingen neer, of kies bestanden. De eerste staat als voorbeeld.</li>
          <li>Kies PNG, JPEG of WebP. Die keuze geldt voor alle afbeeldingen.</li>
          <li>Sla het nieuwe bestand op, of bewaar alles in één zip.</li>
          <li>Met Bewerken bij een resultaat gaat dat bestand meteen naar Afbeelding bewerken.</li>
        </ol>
      </section>
      {outputs.map((output) => (
        <section class="panel" key={output.id}>
          <p>
            <strong>Naar {output.label}</strong>
          </p>
          <p class="meta">Voorbeeld: {output.example}</p>
          <ExampleButton id={output.id} />
          <p>{output.detail}</p>
        </section>
      ))}
      <p class="warning">Een GIF wordt een stilstaand beeld van het eerste frame.</p>
    </>
  )
}
