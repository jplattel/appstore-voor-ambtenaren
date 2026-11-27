import icon from './brand/pilot-icon-wit.svg'
import decoration from './brand/pilot-decoratie.svg'

/**
 * De blauwe balk boven elke app en boven de winkel, met het icoon en de naam
 * van de Pilot Informatie Autonomie. Hij staat buiten `.app` en `.page`, zodat
 * hij van rand tot rand loopt en de inhoud van de pagina in de smalle kolom
 * blijft. De tekening rechts is dezelfde als op de site van de Pilot.
 */
export function BrandHeader() {
  return (
    <header class="brand-banner">
      <img class="brand-banner-art" src={decoration} alt="" aria-hidden="true" />
      <div class="brand-banner-inner">
        <img class="brand-banner-icon" src={icon} alt="" aria-hidden="true" />
        <span class="brand-banner-name">Pilot Informatie Autonomie</span>
      </div>
    </header>
  )
}
