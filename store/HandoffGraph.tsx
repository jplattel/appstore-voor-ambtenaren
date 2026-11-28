import { handoffRoutes, type HandoffRoute } from '@shared/handoffRoutes'
import { Fragment } from 'preact'
import { useEffect, useId, useMemo, useState } from 'preact/hooks'

/* De kaart van het tabblad Samen: welke apps een bestand aan elkaar doorgeven.
   De pijlen komen uit `src/handoffRoutes.ts`, dezelfde lijst die de build
   controleert tegen de `openInApp`-aanroepen in de apps. Een pijl op deze kaart
   is dus een knop die je echt kunt indrukken.

   De indeling wordt één keer berekend: een kleine veerkracht-simulatie zonder
   toeval, zodat dezelfde winkwl bij elke herlaadbeurt dezelfde kaart tekent.
   Daarna schuiven de knoppen uit elkaar tot geen twee kaders overlappen. */

type StoreApp = { slug: string; title: string }
type Point = { x: number; y: number }
type Box = Point & { w: number; h: number }

const boxWidth = 140
const boxHeight = 42
const graphWidth = 720
const graphHeight = 460
const padding = 24

export function HandoffGraph({ apps, href }: { apps: StoreApp[]; href: (slug: string) => string }) {
  const present = new Set(apps.map((app) => app.slug))
  const routes = handoffRoutes.filter((route) => present.has(route.from) && present.has(route.to))
  const titles = new Map(apps.map((app) => [app.slug, app.title]))
  const nodes = useMemo(() => orderNodes(routes), [routes])
  const layout = useMemo(() => place(nodes, routes), [nodes, routes])
  const alone = apps.filter((app) => !nodes.includes(app.slug))
  const [active, setActive] = useState<string | null>(null)

  /* Op een smal scherm is een netwerk met leesbare namen niet te doen: dan
     schaalt de tekst mee omlaag tot onleesbaar klein. Daar staat alleen de
     lijst, die dezelfde informatie geeft en beter leest. */
  const wide = useWide()
  const marker = `handoff-arrow-${useId().replace(/:/g, '')}`
  const markerActive = `${marker}-active`

  if (routes.length === 0) {
    return (
      <p>
        In deze selectie geeft geen enkele app iets door aan een andere. Haal de apps los op om de kaart te zien, of
        open een app en kijk in de zijbalk bij <em>Doorgeven</em>.
      </p>
    )
  }

  const neighbour = new Set<string>()
  if (active) {
    for (const route of routes) {
      if (route.from === active) neighbour.add(route.to)
      if (route.to === active) neighbour.add(route.from)
    }
  }

  return (
    <div class="handoff">
      {wide ? (
        <figure class="handoff-figure">
          <svg
            class="handoff-graph"
            viewBox={`0 0 ${graphWidth} ${graphHeight}`}
            role="group"
            aria-label={`Kaart met ${nodes.length} apps die elkaar bestanden doorgeven`}
          >
            <defs>
              <marker
                id={marker}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
              >
                <path d="M0 0L10 5L0 10Z" class="handoff-arrow" />
              </marker>
              <marker
                id={markerActive}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
              >
                <path d="M0 0L10 5L0 10Z" class="handoff-arrow is-active" />
              </marker>
            </defs>
            {routes.map((route) => {
              const from = layout.get(route.from)
              const to = layout.get(route.to)
              if (!from || !to) return null
              const start = border(from, to, from)
              const end = border(to, from, to)
              const lit = active !== null && (route.from === active || route.to === active)
              return (
                <line
                  key={`${route.from}-${route.to}`}
                  class="handoff-edge"
                  data-lit={lit || undefined}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  marker-end={`url(#${lit ? markerActive : marker})`}
                />
              )
            })}
            {nodes.map((slug) => {
              const box = layout.get(slug)
              const title = titles.get(slug) ?? slug
              if (!box) return null
              const dim = active !== null && active !== slug && !neighbour.has(slug)
              return (
                <a
                  key={slug}
                  class="handoff-node"
                  href={href(slug)}
                  tabindex={-1}
                  data-dim={dim || undefined}
                  onMouseEnter={() => setActive(slug)}
                  onMouseLeave={() => setActive(null)}
                >
                  <title>{title}</title>
                  <rect
                    x={box.x - box.w / 2}
                    y={box.y - box.h / 2}
                    width={box.w}
                    height={box.h}
                    rx="9"
                  />
                  {wrap(title).map((line, index, lines) => (
                    <text
                      aria-hidden="true"
                      x={box.x}
                      y={box.y + 4 - (lines.length - 1) * 7.5 + index * 15}
                      text-anchor="middle"
                    >
                      {line}
                    </text>
                  ))}
                </a>
              )
            })}
          </svg>
          <figcaption class="meta">
            Elke pijl is een doorgeefknop. Wijs een app aan om te zien waar hij naartoe gaat; de naam van elke knop
            staat in de lijst eronder.
          </figcaption>
        </figure>
      ) : null}

      <Routes routes={routes} titles={titles} href={href} />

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

/* De lijst met routes, gegroepeerd per app die opent. Dezelfde gegevens als de
   kaart, maar met de naam van de knop erbij: dat is de informatie die de
   kaart niet kwijt kan. */
function Routes({ routes, titles, href }: { routes: HandoffRoute[]; titles: Map<string, string>; href: (slug: string) => string }) {
  const grouped = useMemo(() => {
    const map = new Map<string, HandoffRoute[]>()
    for (const route of routes) {
      const list = map.get(route.from)
      if (list) list.push(route)
      else map.set(route.from, [route])
    }
    return [...map.entries()]
  }, [routes])

  return (
    <ul class="handoff-routes">
      {grouped.map(([from, list]) => (
        <li key={from}>
          <a class="handoff-from" href={href(from)}>
            {titles.get(from) ?? from}
          </a>
          <ul>
            {list.map((route) => (
              <li key={`${route.from}-${route.to}`}>
                <span class="handoff-label">{route.label}</span>
                <span class="handoff-arrow-glyph" aria-hidden="true">
                  →
                </span>
                <a href={href(route.to)}>{titles.get(route.to) ?? route.to}</a>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

function useWide() {
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 34rem)').matches)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 34rem)')
    const update = () => setWide(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return wide
}

/* De volgorde waarin de apps voor het eerst in de lijst staan. Die volgorde
   bepaalt de beginsituatie van de simulatie, zodat dezelfde lijst altijd
   dezelfde kaart geeft. */
function orderNodes(routes: HandoffRoute[]) {
  const seen: string[] = []
  for (const route of routes) {
    if (!seen.includes(route.from)) seen.push(route.from)
    if (!seen.includes(route.to)) seen.push(route.to)
  }
  return seen
}

/* Een kleine veerkracht-simulatie: elke knoop stoot de andere af, elke pijl
   trekt zijn twee knoppen naar elkaar toe en een zwakke kracht houdt alles
   rond het midden. Daarna schuiven de kaders uit elkaar. Geen toeval, geen
   animatie: de kaart staat stil en is bij elke herlaadbeurt hetzelfde. */
function place(nodes: string[], routes: HandoffRoute[]) {
  const count = nodes.length
  const index = new Map(nodes.map((slug, i) => [slug, i]))
  const points: Point[] = nodes.map((_, i) => {
    const angle = (i / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2
    return { x: Math.cos(angle) * 170, y: Math.sin(angle) * 170 }
  })
  const links = routes
    .map((route) => [index.get(route.from), index.get(route.to)] as const)
    .filter((pair): pair is readonly [number, number] => pair[0] !== undefined && pair[1] !== undefined)

  const spring = 170
  for (let step = 0; step < 600; step++) {
    const cool = 1 - step / 600
    const push = points.map(() => ({ x: 0, y: 0 }))
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        let dx = points[i].x - points[j].x
        let dy = points[i].y - points[j].y
        let distance = Math.hypot(dx, dy)
        if (distance < 0.5) {
          // Twee knopen op dezelfde plek: duw ze deterministisch uit elkaar.
          dx = Math.cos(i + j)
          dy = Math.sin(i + j)
          distance = 1
        }
        const force = (spring * spring * 1.35) / (distance * distance)
        push[i].x += (dx / distance) * force
        push[i].y += (dy / distance) * force
        push[j].x -= (dx / distance) * force
        push[j].y -= (dy / distance) * force
      }
    }
    for (const [a, b] of links) {
      const dx = points[b].x - points[a].x
      const dy = points[b].y - points[a].y
      const distance = Math.hypot(dx, dy) || 1
      const force = (distance - spring) * 0.06
      push[a].x += (dx / distance) * force
      push[a].y += (dy / distance) * force
      push[b].x -= (dx / distance) * force
      push[b].y -= (dy / distance) * force
    }
    for (let i = 0; i < count; i++) {
      push[i].x -= points[i].x * 0.012
      push[i].y -= points[i].y * 0.012
      points[i].x += clamp(push[i].x * 0.5) * cool
      points[i].y += clamp(push[i].y * 0.5) * cool
    }
  }

  // De kaders mogen elkaar niet raken, ook niet na het samentrekken.
  const gap = 22
  for (let round = 0; round < 120; round++) {
    let moved = false
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = points[j].x - points[i].x
        const dy = points[j].y - points[i].y
        const overlapX = boxWidth + gap - Math.abs(dx)
        const overlapY = boxHeight + gap - Math.abs(dy)
        if (overlapX <= 0 || overlapY <= 0) continue
        moved = true
        // Duw langs de as waar de minste ruimte over is; dat geeft de minste
        // beweging en houdt de rest van de kaart in model.
        if (overlapX < overlapY) {
          const sign = dx >= 0 ? 1 : -1
          points[j].x += (sign * overlapX) / 2
          points[i].x -= (sign * overlapX) / 2
        } else {
          const sign = dy >= 0 ? 1 : -1
          points[j].y += (sign * overlapY) / 2
          points[i].y -= (sign * overlapY) / 2
        }
      }
    }
    if (!moved) break
  }

  // Passend maken in het vlak, zonder de tekst te verkleinen: alleen de
  // afstanden krimpen mee als de kaart te wijd is geworden.
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
  }
  const spanX = maxX - minX + boxWidth + padding * 2
  const spanY = maxY - minY + boxHeight + padding * 2
  const scale = Math.min(1, graphWidth / spanX, graphHeight / spanY)
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2

  const boxes = new Map<string, Box>()
  nodes.forEach((slug, i) => {
    boxes.set(slug, {
      x: graphWidth / 2 + (points[i].x - centerX) * scale,
      y: graphHeight / 2 + (points[i].y - centerY) * scale,
      w: boxWidth,
      h: boxHeight,
    })
  })
  return boxes
}

/* Waar de lijn de rand van een kader raakt: vanuit het midden van de knoop in
   de richting van de andere knoop. Zo begint de pijl bij de rand van de ene
   kader en eindigt hij tegen de rand van de andere, in plaats van eronder te
   verdwijnen. */
function border(center: Point, toward: Point, box: Box) {
  const dx = toward.x - center.x
  const dy = toward.y - center.y
  if (dx === 0 && dy === 0) return { x: center.x, y: center.y }
  const halfWidth = box.w / 2 + 5
  const halfHeight = box.h / 2 + 5
  const alongX = dx === 0 ? Infinity : halfWidth / Math.abs(dx)
  const alongY = dy === 0 ? Infinity : halfHeight / Math.abs(dy)
  const share = Math.min(alongX, alongY)
  return { x: center.x + dx * share, y: center.y + dy * share }
}

/* Twee regels in een kader; langere namen worden afgekapt. */
function wrap(title: string, max = 17) {
  const words = title.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (line === '') line = word
    else if (`${line} ${word}`.length <= max) line += ` ${word}`
    else {
      lines.push(line)
      line = word
    }
  }
  if (line !== '') lines.push(line)
  if (lines.length <= 2) return lines
  const rest = lines.slice(1).join(' ')
  return [lines[0], `${rest.slice(0, max - 1).trimEnd()}…`]
}

function clamp(value: number) {
  return Math.max(-14, Math.min(14, value))
}
