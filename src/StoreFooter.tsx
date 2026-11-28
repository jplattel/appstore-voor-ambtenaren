import site from '../site.json'
import './base.css'

/**
 * De voettekst van elke app. Een app is één los bestand dat iemand ook kan
 * doorgeven, dus de footer zegt waar hij vandaan komt. De eerste link is de
 * winkel zelf, op het adres uit `site.json`. Daarachter noemt de footer de
 * Pilot Informatie Autonomie, waar deze winkel één van de projecten is; dat
 * adres staat hier en niet in `site.json`, want het is geen winkeladres: het is
 * de plek waar dit initiatief vandaan komt. Als laatste staat de broncode op
 * GitHub, maar alleen als `site.json` een repository noemt.
 *
 * De strepen tussen de drie zijn een scheiding om te zien, geen tekst om voor
 * te lezen, dus ze staan op `aria-hidden`.
 *
 * `subject` zegt waar de footer onder hangt. Onder een app is dat de app, dus
 * wijst de eerste zin terug naar de winkel. Op de winkelpagina zelf is er geen
 * app om naar te wijzen: daar staat alleen de naam, want "deze app" zou daar
 * over de pagina zelf gaan en dat klopt niet.
 */
export function StoreFooter({ subject = 'app' }: { subject?: 'app' | 'store' }) {
  return (
    <footer>
      <p>
        {subject === 'app' ? (
          <>Deze app hoort bij de <a href={site.url}>{site.name}</a>.{' '}</>
        ) : (
          <><a href={site.url}>{site.name}</a>{' '}</>
        )}
        <span class="footer-sep" aria-hidden="true">|</span>{' '}
        <a href="https://pilotinformatieautonomie.nl/">Pilot Informatie Autonomie</a>
        {site.github ? (
          <>
            {' '}
            <span class="footer-sep" aria-hidden="true">|</span>{' '}
            <a href={`https://github.com/${site.github}`}>Broncode op GitHub</a>
          </>
        ) : null}
        .
      </p>
    </footer>
  )
}
