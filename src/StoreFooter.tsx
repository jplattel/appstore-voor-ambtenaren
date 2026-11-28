/* Alleen deze drie velden gaan mee de app in. De rest van `site.json` is tekst
   van de winkel zelf; die hoort niet in een appbestand, want dan zou elke
   aanpassing aan een tabblad alle apps opnieuw publiceren. */
import { name as storeName, url as storeUrl, github as storeGithub } from '../site.json'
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
          <>Deze app hoort bij de <a href={storeUrl}>{storeName}</a>.{' '}</>
        ) : (
          <><a href={storeUrl}>{storeName}</a>{' '}</>
        )}
        <span class="footer-sep" aria-hidden="true">|</span>{' '}
        <a href="https://pilotinformatieautonomie.nl/">Pilot Informatie Autonomie</a>
        {storeGithub ? (
          <>
            {' '}
            <span class="footer-sep" aria-hidden="true">|</span>{' '}
            <a href={`https://github.com/${storeGithub}`}>Broncode op GitHub</a>
          </>
        ) : null}
        .
      </p>
    </footer>
  )
}
