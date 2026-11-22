import site from '../site.json'
import './base.css'

/**
 * De voettekst van elke app. Een app is één los bestand dat iemand ook kan
 * doorgeven, dus de footer zegt waar hij vandaan komt. De naam van de winkel is
 * de link: naar de repository als `site.json` die noemt, anders naar de
 * gepubliceerde winkel. Zo belandt je niet op een voorbeeldadres.
 *
 * Daarachter, op dezelfde regel, noemt de footer de Pilot Informatie Autonomie,
 * waar deze winkel één van de projecten is. Het adres staat hier en niet in
 * `site.json`, want het is geen winkeladres: het is de plek waar dit initiatief
 * vandaan komt. De streep tussen de twee zinnen is een scheiding om te zien,
 * geen tekst om voor te lezen, dus hij staat op `aria-hidden`.
 *
 * `subject` zegt waar de footer onder hangt. Onder een app is dat de app, dus
 * wijst de eerste zin terug naar de winkel. Op de winkelpagina zelf is er geen
 * app om naar te wijzen: daar staat alleen de naam, want "deze app" zou daar
 * over de pagina zelf gaan en dat klopt niet.
 */
export function StoreFooter({ subject = 'app' }: { subject?: 'app' | 'store' }) {
  const href = site.github ? `https://github.com/${site.github}` : site.url
  return (
    <footer>
      <p>
        {subject === 'app' ? (
          <>Deze app hoort bij de <a href={href}>{site.name}</a>.{' '}</>
        ) : (
          <><a href={href}>{site.name}</a>{' '}</>
        )}
        <span class="footer-sep" aria-hidden="true">|</span>{' '}
        <a href="https://pilotinformatieautonomie.nl/">One project of many from the Pilot Informatie Autonomie</a>.
      </p>
    </footer>
  )
}
