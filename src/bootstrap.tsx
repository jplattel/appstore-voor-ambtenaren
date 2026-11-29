import { render } from 'preact'
import type { ComponentChildren } from 'preact'
import { ErrorBoundary } from './_components'
import type { AppMeta } from './appMeta'
import { AppShell } from './AppShell'
import { startHandoff } from './handoff'
import type { Shortcut } from './Shortcuts'

/* De vierde parameter is optioneel: de toetsen die de app zelf kent, voor het
   overzicht dat met `?` opengaat. Zonder die lijst noemt het overzicht alleen
   de toetsen die overal gelden. */
export function bootstrap(
  view: ComponentChildren,
  meta: AppMeta,
  help?: ComponentChildren,
  shortcuts?: Shortcut[],
) {
  // Een app die door een andere app is geopend, kan hier bestanden van die
  // andere app overnemen. Apps die er niets mee doen, melden zich niet.
  startHandoff()
  const root = document.getElementById('app')
  if (!root) throw new Error('Missing #app')
  // De grens staat om het werkvlak en niet om de hele pagina: de titel, de
  // uitleg en de voettekst blijven staan als een app vastloopt.
  render(
    <AppShell meta={meta} help={help} shortcuts={shortcuts}>
      <ErrorBoundary>{view}</ErrorBoundary>
    </AppShell>,
    root,
  )
}
