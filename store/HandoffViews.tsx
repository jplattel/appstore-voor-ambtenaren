import { Fragment } from 'preact'
import { useState } from 'preact/hooks'
import { HandoffList, counting, handoffRoutesFor } from './HandoffList'
import { HandoffMap } from './HandoffMap'

/* Het tabblad Verbindingen in twee gedaanten: een kaart met pijlen en een lijst
   met regels. Dezelfde gegevens, dezelfde links, alleen een andere manier om
   ernaar te kijken. De keuze blijft op dit apparaat staan, net als de keuze
   tussen kaarten en lijst op het tabblad Apps, maar onder een eigen sleutel:
   wie de apps als lijst wil, hoeft de verbindingen niet ook als lijst te zien.

   De telling erboven hoort bij geen van de twee: hij zegt hoeveel
   verbindingen er zijn en tussen hoeveel apps, en blijft dus staan als je
   wisselt. */

type StoreApp = { slug: string; title: string; description: string }
type View = 'kaart' | 'lijst'

const viewKey = 'verbindingen-view'

function storedView(): View {
  try {
    const value = localStorage.getItem(viewKey)
    if (value === 'kaart' || value === 'lijst') return value
  } catch {
    /* een opgeslagen weergave is optioneel */
  }
  return 'kaart'
}

function rememberView(view: View) {
  try {
    localStorage.setItem(viewKey, view)
  } catch {
    /* doorgaan zonder geheugen */
  }
}

export function HandoffViews({ apps, href }: { apps: StoreApp[]; href: (slug: string) => string }) {
  const [view, setView] = useState<View>(storedView)
  const { bySlug, routes } = handoffRoutesFor(apps)

  const involved = new Set<string>()
  for (const route of routes) {
    involved.add(route.from)
    involved.add(route.to)
  }
  const alone = apps.filter((app) => !involved.has(app.slug))

  function choose(next: View) {
    setView(next)
    rememberView(next)
  }

  if (routes.length === 0) {
    return (
      <div class="handoff">
        <p>
          In deze selectie geeft geen enkele app iets door aan een andere. Haal de apps los op om de verbindingen te
          zien, of open een app en kijk in de zijbalk bij <em>Doorgeven</em>.
        </p>
      </div>
    )
  }

  return (
    <div class="handoff">
      <div class="handoff-bar">
        <p class="handoff-summary">
          <strong>{counting(routes.length, 'verbinding', 'verbindingen')}</strong> tussen{' '}
          <strong>{counting(involved.size, 'app', 'apps')}</strong>. Elke verbinding is een knop in de ene app die een
          bestand aan een andere app geeft.
        </p>
        <div class="view-switch view-switch--labeled" role="group" aria-label="Weergave">
          <button type="button" class="view-toggle" aria-pressed={view === 'kaart'} onClick={() => choose('kaart')}>
            <MapIcon />
            <span>Kaart</span>
          </button>
          <button type="button" class="view-toggle" aria-pressed={view === 'lijst'} onClick={() => choose('lijst')}>
            <ListIcon />
            <span>Lijst</span>
          </button>
        </div>
      </div>

      {view === 'kaart' ? (
        <HandoffMap apps={apps} routes={routes} href={href} />
      ) : (
        <HandoffList routes={routes} bySlug={bySlug} href={href} />
      )}

      {alone.length > 0 ? (
        <p class="handoff-alone">
          <strong>Zonder doorgeefknop.</strong> Deze apps werken op zichzelf:{' '}
          {alone.map((app, index) => (
            <Fragment key={app.slug}>
              <a href={href(app.slug)}>{app.title}</a>
              {index < alone.length - 1 ? ', ' : '.'}
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  )
}

function MapIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4 5.2L12 4.1M4.6 6.4L8.6 10.8M12 5.4L9.2 10.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
      <circle cx="3.6" cy="5.2" r="1.7" fill="none" stroke="currentColor" stroke-width="1.3" />
      <circle cx="12.4" cy="4.5" r="1.7" fill="none" stroke="currentColor" stroke-width="1.3" />
      <circle cx="8.6" cy="11.4" r="1.7" fill="none" stroke="currentColor" stroke-width="1.3" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M2 3.5h12M2 8h12M2 12.5h12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  )
}
