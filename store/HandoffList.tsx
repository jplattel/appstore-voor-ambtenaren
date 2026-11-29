import { handoffRoutes, type HandoffRoute } from '@shared/handoffRoutes'

/* De verbindingen op het tabblad Verbindingen, als een lijst. De gegevens komen
   uit `src/handoffRoutes.ts`, dezelfde lijst die de build controleert tegen de
   `openInApp`-aanroepen in de apps. Een regel hier is dus een knop die je echt
   kunt indrukken.

   Elke app die iets doorgeeft is een kop, met daaronder zijn knoppen als losse
   regels. De ontvanger staat achter de pijl, de naam van de knop staat ernaast
   en de regel eronder zegt wat de ontvanger ermee doet. Die uitleg is de
   omschrijving van de ontvangende app zelf: zo krijgt een nieuwe verbinding
   vanzelf een regel, zonder een tweede lijst die bijgehouden moet worden.

   Geen absolute plaatsing en geen vaste hoogtes: een regel groeit mee met de
   tekst en zakt op een smal scherm onder elkaar in plaats van te knijpen. */

type StoreApp = { slug: string; title: string; description: string }

export function HandoffList({
  routes,
  bySlug,
  href,
}: {
  routes: HandoffRoute[]
  bySlug: Map<string, StoreApp>
  href: (slug: string) => string
}) {
  const groups = groupBySender(routes, bySlug)

  return (
    <div class="handoff-list">
      <p class="handoff-list-note">
        Achter de pijl staat de naam van de knop in de app; de regel eronder zegt wat de ontvanger ermee doet.
      </p>

      <ul class="handoff-senders">
        {groups.map(([from, list]) => {
          const sender = bySlug.get(from)
          if (!sender) return null
          return (
            <li class="handoff-sender" key={from}>
              <h3 class="handoff-sender-name">
                <a href={href(sender.slug)}>{sender.title}</a>{' '}
                <span class="handoff-sender-count">{counting(list.length, 'verbinding', 'verbindingen')}</span>
              </h3>
              <ul class="handoff-rows">
                {list.map((route) => {
                  const receiver = bySlug.get(route.to)
                  if (!receiver) return null
                  return (
                    <li class="handoff-row" key={`${route.from}-${route.to}`}>
                      <span class="handoff-target">
                        <span class="handoff-arrow" aria-hidden="true">
                          →
                        </span>
                        <a href={href(receiver.slug)}>{receiver.title}</a>
                      </span>
                      <span class="handoff-button">{route.label}</span>
                      <p class="handoff-row-note">{receiver.description}</p>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* De apps op alfabet, zodat een naam terug te vinden is zonder de hele lijst te
   lezen. Binnen een app staan de ontvangers ook op alfabet. */
export function groupBySender(routes: HandoffRoute[], bySlug: Map<string, StoreApp>) {
  const groups = new Map<string, HandoffRoute[]>()
  for (const route of routes) {
    const list = groups.get(route.from)
    if (list) list.push(route)
    else groups.set(route.from, [route])
  }
  const title = (slug: string) => bySlug.get(slug)?.title ?? slug
  return [...groups.entries()]
    .sort(([left], [right]) => title(left).localeCompare(title(right), 'nl'))
    .map(([from, list]) => {
      const sorted = [...list].sort((left, right) => title(left.to).localeCompare(title(right.to), 'nl'))
      return [from, sorted] as const
    })
}

export function handoffRoutesFor(apps: StoreApp[]) {
  const bySlug = new Map(apps.map((app) => [app.slug, app]))
  return {
    bySlug,
    routes: handoffRoutes.filter((route) => bySlug.has(route.from) && bySlug.has(route.to)),
  }
}

export function counting(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}
