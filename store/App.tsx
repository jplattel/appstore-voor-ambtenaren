import type { AppMeta } from '@shared/appMeta'
import { useEffect, useRef, useState } from 'preact/hooks'
import site from '../site.json'
import hashes from 'virtual:integrity'
import sizes from 'virtual:sizes'
import { AppSettings } from '@shared/AppSettings'
import { BrandHeader } from '@shared/BrandHeader'
import { StoreFooter } from '@shared/StoreFooter'
import { CardArt, cardArtKind, tagArt } from './CardArt'
import { DownloadDialog } from './DownloadDialog'
import { HandoffViews } from './HandoffViews'
import { IdeaForm } from './IdeaForm'
import { readStorePick } from './pick'

const modules = import.meta.glob('../apps/*/app.json', {
  eager: true,
  import: 'default',
}) as Record<string, AppMeta>

const storePick = readStorePick()

const apps = Object.entries(modules)
  .map(([file, meta]) => {
    const slug = file.match(/apps\/([^/]+)\/app\.json$/)?.[1]
    if (!slug) throw new Error(`Cannot read slug from ${file}`)
    return { slug, ...meta, hash: hashes[slug], bytes: sizes[slug] }
  })
  .filter((app) => storePick === null || storePick.includes(app.slug))
  .sort((left, right) => left.title.localeCompare(right.title, 'nl'))

const tags = [...new Set(apps.flatMap((app) => app.tags))].sort((left, right) => left.localeCompare(right, 'nl'))

/* De tabbladen en de tekst erachter staan in `site.json` onder `pages`, in de
   volgorde van de balk. Zo is de tekst van de winkel aan te passen zonder de
   code aan te raken. `kind` zegt wat voor paneel het is: zonder `kind` is het
   een tekstpagina met een kop en alinea's. */
type SitePage = {
  id: string
  label: string
  kind?: string
  heading?: string
  paragraphs?: string[]
  digests?: boolean
}

const pages: SitePage[] = site.pages
const tabs = pages.map((page) => ({ id: page.id, label: page.label }))
/* De pagina met `kind: 'idea'` is het formulier waar een gemiste app of een
   melding naartoe kan. Zonder repository en zonder e-mailadres is dat
   formulier een lege belofte, dus dan wijst de lege zoekopdracht er niet
   heen. */
const ideaPage = site.github || site.email ? pages.find((page) => page.kind === 'idea') : undefined
type StoreView = 'cards' | 'list'

const viewKey = 'store-view'
const favouritesKey = 'store-favourites'
const recentKey = 'store-recent'
const recentMax = 4

function versionLine(app: { version?: string; stage?: string }) {
  const parts = []
  if (app.stage === 'alpha') parts.push('Alpha')
  if (app.version) parts.push(`Versie ${app.version}`)
  return parts.join(' · ')
}

// De grootte staat naast de versie, zodat je voor het downloaden weet waar je
// aan begint: een paar apps dragen een model van tientallen megabytes in het
// bestand. De getallen komen uit scripts/build.mjs en zijn er alleen in de
// gebouwde winkel; in de ontwikkelserver staat er niets.
const sizeFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 })
const smallSizeFormat = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 })

function formatSize(bytes?: number) {
  if (!bytes) return ''
  const mb = bytes / 1_048_576
  if (mb >= 1) return `${sizeFormat.format(mb)} MB`
  return `${smallSizeFormat.format(bytes / 1024)} kB`
}

/* In de lijst staat de versie achter de titel en blijft de grootte rechts
   staan, dus daar is de grootte alleen nodig. */
function sizeLine(app: { bytes?: number }) {
  return formatSize(app.bytes)
}

function metaLine(app: { version?: string; stage?: string; bytes?: number }) {
  const parts = [versionLine(app), formatSize(app.bytes)]
  return parts.filter(Boolean).join(' · ')
}

function storedView(): StoreView {
  try {
    const value = localStorage.getItem(viewKey)
    if (value === 'cards' || value === 'list') return value
  } catch {
    /* een opgeslagen weergave is optioneel */
  }
  return 'cards'
}

function rememberView(view: StoreView) {
  try {
    localStorage.setItem(viewKey, view)
  } catch {
    /* doorgaan zonder geheugen */
  }
}

/* Wat iemand bewaart en laatst opende, blijft op dit apparaat: twee lijstjes
   met slugs in `localStorage`, zonder naam en zonder server. Een app die
   intussen uit de winkel is, valt vanzelf uit de lijst omdat hij niet meer in
   `apps` staat. */
function readSlugs(key: string) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

function writeSlugs(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* doorgaan zonder geheugen */
  }
}

export function App() {
  const [tab, setTab] = useState(tabs[0].id)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [view, setView] = useState<StoreView>(storedView)
  const [favourites, setFavourites] = useState<string[]>(() => readSlugs(favouritesKey))
  const [recent, setRecent] = useState<string[]>(() => readSlugs(recentKey))

  function chooseView(next: StoreView) {
    setView(next)
    rememberView(next)
  }

  function toggleFavourite(slug: string) {
    setFavourites((current) => {
      const next = current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug]
      writeSlugs(favouritesKey, next)
      return next
    })
  }

  function noteRecent(slug: string) {
    setRecent((current) => {
      const next = [slug, ...current.filter((item) => item !== slug)].slice(0, recentMax)
      writeSlugs(recentKey, next)
      return next
    })
  }
  const [downloadOpen, setDownloadOpen] = useState(false)
  // De zoekopdracht waarmee iemand niets vond, gaat mee naar het ideeformulier:
  // de titel staat dan alvast klaar en hoeft niet opnieuw getypt te worden.
  const [ideaSeed, setIdeaSeed] = useState('')
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const visible = apps.filter((app) => {
    const text = `${app.title} ${app.description} ${app.slug} ${app.tags.join(' ')}`.toLowerCase()
    return terms.every((term) => text.includes(term)) && selected.every((tag) => app.tags.includes(tag))
  })

  /* De snelkoppelingen boven de lijst: eerst wat iemand zelf bewaarde, anders
     de apps die hij het laatst opende. Eén regel, geen tweede lijst met alle
     apps er nog eens in. */
  const appBySlug = new Map(apps.map((app) => [app.slug, app]))
  const savedApps = favourites.flatMap((slug) => {
    const app = appBySlug.get(slug)
    return app ? [app] : []
  })
  const recentApps = recent.flatMap((slug) => {
    const app = appBySlug.get(slug)
    return app ? [app] : []
  })
  const shortcuts =
    savedApps.length > 0
      ? { label: 'Bewaard', apps: savedApps }
      : recentApps.length > 0
        ? { label: 'Laatst geopend', apps: recentApps }
        : null

  function toggleTag(tag: string) {
    setSelected((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]))
  }

  function clearFilters() {
    setQuery('')
    setSelected([])
  }

  /* De lege zoekopdracht noemt in één zin wat er niet gevonden is en biedt
     daaronder twee uitwegen als gewone links, geen knoppen: het is een
     terzijde, geen actiebalk. */
  const trimmedQuery = query.trim()
  const hasFilters = trimmedQuery !== '' || selected.length > 0
  const clearLabel =
    trimmedQuery && selected.length > 0
      ? 'wis de zoekopdracht en tags'
      : trimmedQuery
        ? 'wis de zoekopdracht'
        : 'wis de tags'

  /* Naar het ideeformulier, met de zoekopdracht als begin van de titel. De
     focus gaat mee naar het tabblad, net als bij pijltjestoetsen in de balk,
     zodat de toetsenbordgebruiker niet ergens achterblijft. */
  function suggestIdea() {
    if (!ideaPage) return
    setIdeaSeed(query.trim())
    setTab(ideaPage.id)
    document.getElementById(`tab-${ideaPage.id}`)?.focus()
  }

  function onTabKey(event: KeyboardEvent) {
    const index = tabs.findIndex((item) => item.id === tab)
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    const id = tabs[next].id
    setTab(id)
    document.getElementById(`tab-${id}`)?.focus()
  }

  return (
    <>
      <BrandHeader />
      <main class="page">
        <header class="page-header">
          <h1>{site.name}</h1>
          <p class="actions download-open">
            <button type="button" class="secondary" aria-haspopup="dialog" onClick={() => setDownloadOpen(true)}>
              Download alle apps
            </button>
          </p>
        </header>
        <p class="status warning" role="note">
          Gebruik van een app is je eigen afweging en verantwoordelijkheid. Controleer zelf of een app veilig en geschikt
          is voor jouw situatie, je organisatie en de gegevens die je erin zet. De apps worden aangeboden zoals ze zijn,
          zonder garantie op veiligheid of werking.
        </p>
        <p class="status error" role="note">
          <strong>Let op: oude PDF's van Zwart lakken.</strong> De PDF-lakfunctie van eerdere versies van Zwart lakken
          bleek niet veilig: de oorspronkelijke tekst kan nog in het gelakte PDF-bestand zitten. Verwijder PDF's die je
          met een eerdere versie van Zwart lakken hebt gelakt, deel ze niet, en verwijder een oude download van de app.
          De nieuwste versie van Zwart lakken verwerkt geen PDF- of Word-bestanden meer.
        </p>
        <DownloadDialog
          open={downloadOpen}
          apps={apps}
          completeZip={storePick === null}
          onClose={() => setDownloadOpen(false)}
        />
        <div class="tabs" role="tablist" aria-label={site.name}>
          {tabs.map((item) => (
            <button
              id={`tab-${item.id}`}
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`panel-${item.id}`}
              tabindex={tab === item.id ? 0 : -1}
              onClick={() => setTab(item.id)}
              onKeyDown={onTabKey}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div id="panel-apps" class="tab-panel" role="tabpanel" aria-labelledby="tab-apps" hidden={tab !== 'apps'}>
          {apps.length === 0 ? (
            <p>Nog geen apps.</p>
          ) : (
            <>
              {shortcuts && !hasFilters ? (
                <nav class="shortcuts" aria-label="Snel naar een app">
                  <span class="shortcuts-label">{shortcuts.label}</span>
                  <ul>
                    {shortcuts.apps.map((app) => (
                      <li key={app.slug}>
                        <a href={appHref(app)} onClick={() => noteRecent(app.slug)}>
                          {app.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null}
              <div class="toolbar">
                <label class="field search">
                  Zoeken
                  <input
                    type="search"
                    value={query}
                    placeholder="Naam, omschrijving of tag"
                    onInput={(event) => setQuery(event.currentTarget.value)}
                  />
                </label>
                {tags.length > 0 ? <TagPicker tags={tags} selected={selected} onToggle={toggleTag} /> : null}
                <p class="app-count">{countLabel(visible.length, apps.length)}</p>
                <div class="view-switch" role="group" aria-label="Weergave">
                  <button
                    type="button"
                    class="view-toggle"
                    aria-pressed={view === 'cards'}
                    aria-label="Kaarten"
                    onClick={() => chooseView('cards')}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="view-toggle"
                    aria-pressed={view === 'list'}
                    aria-label="Lijst"
                    onClick={() => chooseView('list')}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M2 3.5h12M2 8h12M2 12.5h12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                    </svg>
                  </button>
                </div>
              </div>
              {visible.length === 0 ? (
                <div class="empty-search">
                  <p>
                    Geen apps gevonden
                    {trimmedQuery ? ` voor “${trimmedQuery}”` : ''}
                    {selected.length > 0 ? ` met de tags ${selected.join(', ')}` : ''}.
                  </p>
                  {ideaPage ? (
                    <p>
                      Mis je een app die hier zou moeten staan, of ging er iets mis?{' '}
                      <button type="button" class="link-button" onClick={suggestIdea}>
                        Stuur een idee of melding
                      </button>
                      .
                    </p>
                  ) : null}
                  {hasFilters ? (
                    <p>
                      Of{' '}
                      <button type="button" class="link-button" onClick={clearFilters}>
                        {clearLabel}
                      </button>{' '}
                      om alles weer te zien.
                    </p>
                  ) : null}
                </div>
              ) : view === 'cards' ? (
                <ul class="cards">
                  {visible.map((app) => {
                    return (
                      <li class="card" key={app.slug}>
                        <CardArt kind={cardArtKind(app)} />
                        <div class="card-body">
                          <h2>
                            <a class="app-title-link" href={appHref(app)} onClick={() => noteRecent(app.slug)}>
                              {app.title}
                            </a>
                          </h2>
                          <p>{app.description}</p>
                        </div>
                        <div class="card-footer">
                          <AppActions
                            app={app}
                            compact
                            favourite={favourites.includes(app.slug)}
                            onFavourite={() => toggleFavourite(app.slug)}
                            onOpen={() => noteRecent(app.slug)}
                          />
                          <div class="card-footer-info">
                            <AppTags app={app} selected={selected} onToggle={toggleTag} />
                            {metaLine(app) ? <p class="card-meta">{metaLine(app)}</p> : null}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <ul class="app-list">
                  {visible.map((app) => (
                    <li key={app.slug}>
                      <CardArt
                        kind={cardArtKind(app)}
                        viewBox="158 6 136 68.8"
                        preserveAspectRatio="xMidYMid meet"
                      />
                      <div class="list-main">
                        <div class="card-top">
                          <h2>
                            <a class="app-title-link" href={appHref(app)} onClick={() => noteRecent(app.slug)}>
                              {app.title}
                            </a>
                            {versionLine(app) ? <span class="version">{versionLine(app)}</span> : null}
                          </h2>
                          <div class="list-meta">
                            <AppTags app={app} selected={selected} onToggle={toggleTag} />
                            {sizeLine(app) ? <p class="version">{sizeLine(app)}</p> : null}
                          </div>
                        </div>
                        <p>{app.description}</p>
                      </div>
                      <AppActions
                        app={app}
                        favourite={favourites.includes(app.slug)}
                        onFavourite={() => toggleFavourite(app.slug)}
                        onOpen={() => noteRecent(app.slug)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        {/* De apps-pagina staat hierboven en hoort bij de state van deze pagina.
            De overige panelen komen uit `site.json`, in dezelfde volgorde als de
            balk. `kind: 'idea'` is het formulier; `kind: 'graph'` zijn de
            verbindingen tussen de apps, met een kaart en een lijst;
            `kind: 'contributors'` zijn de mensen achter de apps, uit de
            `contributors` in elke app.json; elk ander paneel is tekst met een
            kop, alinea's en eventueel de vingerafdrukken uit de build. */}
        {pages
          .filter((page) => page.kind !== 'apps')
          .map((page) => (
            <div
              id={`panel-${page.id}`}
              key={page.id}
              class="tab-panel"
              role="tabpanel"
              aria-labelledby={`tab-${page.id}`}
              hidden={tab !== page.id}
            >
              {page.kind === 'idea' ? (
                <IdeaForm repo={site.github} email={site.email} seed={ideaSeed} />
              ) : page.kind === 'contributors' ? (
                <section class={`panel ${page.id}`}>
                  <h2>{page.heading}</h2>
                  {(page.paragraphs ?? []).map((text, index) => (
                    <p key={`${page.id}-${index}`}>{text}</p>
                  ))}
                  <Contributors apps={apps} onOpen={noteRecent} />
                </section>
              ) : page.kind === 'graph' ? (
                <section class={`panel ${page.id}`}>
                  <h2>{page.heading}</h2>
                  {(page.paragraphs ?? []).map((text, index) => (
                    <p key={`${page.id}-${index}`}>{text}</p>
                  ))}
                  <HandoffViews apps={apps} href={(slug) => appHref({ slug })} />
                </section>
              ) : (
                <section class={`panel ${page.id}`}>
                  <h2>{page.heading}</h2>
                  {(page.paragraphs ?? []).map((text, index) => (
                    <p key={`${page.id}-${index}`}>{text}</p>
                  ))}
                  {page.digests ? <Digests apps={apps} /> : null}
                </section>
              )}
            </div>
          ))}
        {/* Dezelfde voettekst als onder elke app, zodat een losse app en de
            winkel waar hij vandaan komt hetzelfde slot hebben. Hier hangt hij
            onder de winkel zelf, dus zonder "deze app"; hij staat binnen `main`
            en daardoor op dezelfde breedte als de rest van de pagina. */}
        <StoreFooter subject="store" />
        <AppSettings />
      </main>
    </>
  )
}

type StoreApp = (typeof apps)[number]

/* De vingerafdrukken komen uit de build en niet uit `site.json`: ze horen bij
   het bestand dat net gemaakt is en veranderen bij elke build. De tekst
   eromheen staat in de Beveiliging-pagina, met `digests: true`. */
function Digests({ apps }: { apps: StoreApp[] }) {
  return (
    <details class="digests-more">
      <summary>De vingerafdruk van elke app (SHA-256)</summary>
      <p class="meta">
        Voor wie het bestand met de hand wil nalopen. Open de map <code>apps</code> uit de zip en controleer een
        bestand met <code>shasum -a 256 -c naam.html.sha256</code>.
      </p>
      {apps.some((app) => app.hash) ? (
        <ul class="digests">
          {apps
            .filter((app) => app.hash)
            .map((app) => (
              <li key={app.slug}>
                <span>{app.title}</span>
                <code>{app.hash}</code>
              </li>
            ))}
        </ul>
      ) : (
        <p>De codes staan hier na het publiceren van de pagina.</p>
      )}
    </details>
  )
}

function countLabel(shown: number, total: number) {
  const totalText = total === 1 ? '1 app' : `${total} apps`
  if (shown === total) return totalText
  return `${shown} van ${totalText}`
}

/* De titel en de knop Openen wijzen naar dezelfde plek: in de ontwikkelserver
   naar de map van de app, in de gebouwde winkel naar het losse HTML-bestand.
   Eén functie, zodat de twee nooit uit elkaar lopen. */
/* De mensen achter de apps, uit `contributors` in elke app.json. Dezelfde
   namen staan in het tandwiel van de app en in de README van de repository,
   zodat er één bron is voor wie waaraan werkte. */
function Contributors({ apps, onOpen }: { apps: StoreApp[]; onOpen: (slug: string) => void }) {
  const byName = new Map<string, StoreApp[]>()
  for (const app of apps) {
    for (const name of app.contributors ?? []) {
      byName.set(name, [...(byName.get(name) ?? []), app])
    }
  }
  const people = [...byName].sort(([left], [right]) => left.localeCompare(right, 'nl'))
  if (people.length === 0) {
    return <p class="meta">De namen staan hier zodra een app ze in zijn app.json noemt.</p>
  }
  return (
    <ul class="contributors">
      {people.map(([name, worked]) => (
        <li key={name}>
          <h3>
            {name}
            <span class="version">{worked.length === 1 ? '1 app' : `${worked.length} apps`}</span>
          </h3>
          <p>
            {worked
              .slice()
              .sort((left, right) => left.title.localeCompare(right.title, 'nl'))
              .map((app, index) => (
                <span key={app.slug}>
                  {index > 0 ? ', ' : ''}
                  <a class="app-title-link" href={appHref(app)} onClick={() => onOpen(app.slug)}>
                    {app.title}
                  </a>
                </span>
              ))}
          </p>
        </li>
      ))}
    </ul>
  )
}

function appHref(app: { slug: string }) {
  return import.meta.env.DEV ? `/apps/${app.slug}/` : `./apps/${app.slug}.html`
}

/* De twee acties delen een rand en vormen samen één groep, zodat de voettekst
   van de kaart rustig blijft. In de kaart staan alleen de symbolen; in de
   lijst staat het woord ernaast, want daar is ruimte genoeg. De ster bewaart
   een app bovenaan de pagina, zodat de drie apps van elke dag niet tussen
   eenendertig andere hoeven te worden gezocht. */
function AppActions({
  app,
  compact = false,
  favourite = false,
  onFavourite,
  onOpen,
}: {
  app: StoreApp
  compact?: boolean
  favourite?: boolean
  onFavourite?: () => void
  onOpen?: () => void
}) {
  const href = appHref(app)
  return (
    <div class={`actions app-actions${compact ? ' app-actions--compact' : ''}`} role="group" aria-label={app.title}>
      <a class="button" href={href} aria-label="Openen" title="Openen" onClick={onOpen}>
        <OpenIcon />
        {compact ? null : <span>Openen</span>}
      </a>
      {import.meta.env.DEV ? null : (
        <a
          class="button secondary"
          href={href}
          download={`${app.slug}.html`}
          aria-label="Downloaden"
          title="Downloaden"
          onClick={onOpen}
        >
          <DownloadIcon />
          {compact ? null : <span>Downloaden</span>}
        </a>
      )}
      {onFavourite ? (
        <button
          type="button"
          class={favourite ? 'button favourite' : 'button secondary favourite'}
          aria-pressed={favourite}
          aria-label={favourite ? 'Niet meer bewaren' : 'Bewaren'}
          title={favourite ? 'Niet meer bewaren' : 'Bewaren'}
          onClick={onFavourite}
        >
          <StarIcon filled={favourite} />
          {compact ? null : <span>{favourite ? 'Bewaard' : 'Bewaren'}</span>}
        </button>
      ) : null}
    </div>
  )
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg class="app-action-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M8 2.2l1.77 3.59 3.96.58-2.87 2.79.68 3.95L8 11.24l-3.54 1.87.68-3.95L2.27 6.37l3.96-.58z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
    </svg>
  )
}

/* Dezelfde lijnstijl als de iconen in de werkbalk: 16 bij 16, ronde lijnen en
   geen vulling, zodat ze in hetzelfde ritme staan. */
function OpenIcon() {
  return (
    <svg class="app-action-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M13.5 9.25V12.25A1.25 1.25 0 0 1 12.25 13.5H3.75A1.25 1.25 0 0 1 2.5 12.25V4.75A1.25 1.25 0 0 1 3.75 3.5H6.75" />
      <path d="M9.5 2.5H13.5V6.5" />
      <path d="M13.5 2.5L8 8" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg class="app-action-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 2.5V9.5" />
      <path d="M5 6.5L8 9.5L11 6.5" />
      <path d="M2.75 10.5V12.25A1.25 1.25 0 0 0 4 13.5H12A1.25 1.25 0 0 0 13.25 12.25V10.5" />
    </svg>
  )
}

function AppTags({
  app,
  selected,
  onToggle,
}: {
  app: StoreApp
  selected: string[]
  onToggle: (tag: string) => void
}) {
  if (app.tags.length === 0) return null
  return (
    <p class="card-tags">
      {app.tags.map((tag) => (
        <button
          key={tag}
          type="button"
          class="tag"
          data-art={tagArt(tag) ?? undefined}
          aria-pressed={selected.includes(tag)}
          onClick={() => onToggle(tag)}
        >
          {tag}
        </button>
      ))}
    </p>
  )
}

function TagPicker({
  tags,
  selected,
  onToggle,
}: {
  tags: string[]
  selected: string[]
  onToggle: (tag: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const needle = filter.trim().toLowerCase()
  const matches = needle ? tags.filter((tag) => tag.toLowerCase().includes(needle)) : tags
  const summary = selected.length === 0 ? 'Alle tags' : selected.join(', ')

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => root.current?.querySelector('input')?.focus())
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div class="tag-picker" ref={root}>
      <span>Tags</span>
      <button
        type="button"
        class="tag-toggle"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={selected.length === 0 ? 'Tags, alle tags' : `Tags: ${summary}`}
        title={summary}
        onClick={() =>
          setOpen((current) => {
            if (!current) setFilter('')
            return !current
          })
        }
      >
        <span class="tag-summary">{summary}</span>
        <span class="tag-caret" aria-hidden="true" />
      </button>
      {open ? (
        <div class="tag-menu">
          <input
            type="search"
            value={filter}
            placeholder="Zoek een tag"
            aria-label="Zoek een tag"
            onInput={(event) => setFilter(event.currentTarget.value)}
          />
          {matches.length === 0 ? (
            <p class="tag-empty">Geen tags gevonden.</p>
          ) : (
            <ul>
              {matches.map((tag) => (
                <li key={tag}>
                  <label data-art={tagArt(tag) ?? undefined}>
                    <input type="checkbox" checked={selected.includes(tag)} onChange={() => onToggle(tag)} />
                    {tagArt(tag) ? <span class="tag-swatch" aria-hidden="true" /> : null}
                    {tag}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}
