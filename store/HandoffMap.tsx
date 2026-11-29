import type { HandoffRoute } from '@shared/handoffRoutes'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

/* De kaart van het tabblad Verbindingen: welke apps een bestand aan elkaar
   doorgeven. De pijlen komen uit `src/handoffRoutes.ts`, dezelfde lijst die de
   build controleert tegen de `openInApp`-aanroepen in de apps. Een pijl op deze
   kaart is dus een knop die je echt kunt indrukken.

   De indeling wordt één keer berekend en daarna niet meer aangeraakt: een
   kleine veerkracht-simulatie op een vaste beginsituatie, zonder toeval. De
  zelfde winkel geeft daardoor bij elke herlaadbeurt dezelfde kaart.

   Wat de vorige kaart onleesbaar maakte, waren de namen die over elkaar heen
   schoven. Daarom rekent deze versie met het kader van de naam, niet met het
   rondje: een naam staat in hoogstens twee regels onder de stip, wordt met een
   weglatingsteken afgekapt als hij niet past, en de simulatie duwt net zo lang
   tot geen twee kaders elkaar raken. De kaart wordt in echte pixels getekend
   (de viewBox is even breed als het vlak), dus de letters schalen niet mee en
   blijven op een smal scherm even groot. */

type StoreApp = { slug: string; title: string }
type Point = { x: number; y: number }

type Placed = {
  slug: string
  title: string
  lines: string[]
  x: number
  y: number
  /** Breedte van het kader: de naam of de stip, wat breder is. */
  w: number
  /** Afstand van het middelpunt van de stip tot de boven- en onderkant. */
  top: number
  bottom: number
}

type Edge = { key: string; from: string; to: string; path: string; head: string }
type Layout = { width: number; height: number; nodes: Placed[]; edges: Edge[] }

const dotRadius = 9
const fontSize = 11.5
const lineHeight = 14
const labelWidth = 104
const boxGap = 10
const padding = 16
const minHeight = 360

export function HandoffMap({
  apps,
  routes,
  href,
}: {
  apps: StoreApp[]
  routes: HandoffRoute[]
  href: (slug: string) => string
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<string | null>(null)

  /* Het paneel staat verborgen tot iemand het tabblad kiest. Dan is de breedte
     nul; de waarnemer zegt het zodra het vlak echt te zien is. Zo hoeft niets
     te worden geraden en verspringt de kaart niet na het eerste beeld. */
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const update = () => setWidth(element.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(
    () => (width > 0 ? buildLayout(apps, routes, width) : null),
    [apps, routes, width],
  )

  const neighbours = useMemo(() => {
    const set = new Set<string>()
    if (!active) return set
    for (const route of routes) {
      if (route.from === active) set.add(route.to)
      if (route.to === active) set.add(route.from)
    }
    return set
  }, [active, routes])

  return (
    <figure class="handoff-figure">
      <div class="handoff-map-frame" ref={frame}>
        {layout ? (
          <div
            class="handoff-map-canvas"
            style={{ height: `${layout.height}px` }}
            role="group"
            aria-label={`Kaart met ${layout.nodes.length} apps en ${layout.edges.length} verbindingen`}
          >
            {/* De tekening is decoratie: de links liggen als echte knoppen
                bovenop, op dezelfde plek. Een SVG-link krijgt in Chrome geen
                toetsenbordfocus en vuurt geen focus-gebeurtenissen, dus
                toetsenbord en schermlezer werken hier op gewone HTML-links. */}
            <svg
              class="handoff-map"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              aria-hidden="true"
            >
              <g class="handoff-map-edges">
                {layout.edges.map((edge) => {
                  const lit = active !== null && (edge.from === active || edge.to === active)
                  return (
                    <g key={edge.key} class={lit ? 'handoff-edge is-lit' : active ? 'handoff-edge is-dim' : 'handoff-edge'}>
                      <path class="handoff-edge-line" d={edge.path} />
                      <path class="handoff-edge-head" d={edge.head} />
                    </g>
                  )
                })}
              </g>
              <g class="handoff-map-nodes">
                {layout.nodes.map((node) => {
                  const isActive = active === node.slug
                  const dim = active !== null && !isActive && !neighbours.has(node.slug)
                  return (
                    <g
                      key={node.slug}
                      class={dim ? 'handoff-node is-dim' : isActive ? 'handoff-node is-active' : 'handoff-node'}
                    >
                      <circle cx={node.x} cy={node.y} r={dotRadius} />
                      {node.lines.map((line, index) => (
                        <text key={`${node.slug}-${index}`} x={node.x} y={node.y + dotRadius + 13 + index * lineHeight}>
                          {line}
                        </text>
                      ))}
                    </g>
                  )
                })}
              </g>
            </svg>

            {layout.nodes.map((node) => (
              <a
                key={node.slug}
                class="handoff-map-link"
                href={href(node.slug)}
                aria-label={node.title}
                title={node.title}
                style={{
                  left: `${node.x - node.w / 2}px`,
                  top: `${node.y + node.top}px`,
                  width: `${node.w}px`,
                  height: `${node.bottom - node.top}px`,
                }}
                onPointerEnter={() => setActive(node.slug)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(node.slug)}
                onBlur={() => setActive(null)}
              />
            ))}
          </div>
        ) : null}
      </div>
      <figcaption class="handoff-caption">
        Elke pijl is een doorgeefknop. Wijs een app aan met de muis of het toetsenbord om zijn pijlen te lichten. De
        naam van elke knop staat in de lijst.
      </figcaption>
    </figure>
  )
}

/* De namen worden in echte pixels gemeten, met de letter van de pagina. Zo
   klopt het kader dat de simulatie uit elkaar houdt met wat er werkelijk staat.
   Zonder browser valt de maat terug op een schatting. */
let context: CanvasRenderingContext2D | null | undefined

function textWidth(text: string) {
  if (typeof document === 'undefined') return text.length * fontSize * 0.58
  if (context === undefined) {
    try {
      context = document.createElement('canvas').getContext('2d')
      if (context) {
        const family = getComputedStyle(document.documentElement).fontFamily || 'system-ui, sans-serif'
        context.font = `600 ${fontSize}px ${family}`
      }
    } catch {
      context = null
    }
  }
  return context ? context.measureText(text).width : text.length * fontSize * 0.58
}

function trim(text: string) {
  if (textWidth(text) <= labelWidth) return text
  let cut = text
  while (cut.length > 1 && textWidth(`${cut}…`) > labelWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

/* Twee regels is genoeg voor elke naam in de winkel; een langere naam houdt
   zijn eerste regel en de rest wordt afgekapt. */
function wrap(title: string) {
  const words = title.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (!line || textWidth(candidate) <= labelWidth) line = candidate
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length <= 2) return lines.map(trim)
  return [trim(lines[0]), trim(lines.slice(1).join(' '))]
}

function buildLayout(apps: StoreApp[], routes: HandoffRoute[], width: number): Layout {
  const titles = new Map(apps.map((app) => [app.slug, app.title]))
  const slugs: string[] = []
  for (const route of routes) {
    if (!slugs.includes(route.from)) slugs.push(route.from)
    if (!slugs.includes(route.to)) slugs.push(route.to)
  }
  /* Op naam, zodat de tabvolgorde van de kaart voorspelbaar is en niet
     afhangt van de volgorde in `handoffRoutes.ts`. */
  slugs.sort((left, right) =>
    (titles.get(left) ?? left).localeCompare(titles.get(right) ?? right, 'nl'),
  )

  const nodes: Placed[] = slugs.map((slug) => {
    const title = titles.get(slug) ?? slug
    const lines = wrap(title)
    const w = Math.max(dotRadius * 2 + 8, ...lines.map((line) => textWidth(line)))
    return { slug, title, lines, x: 0, y: 0, w, top: -dotRadius - 3, bottom: dotRadius + 6 + lines.length * lineHeight }
  })

  const index = new Map(nodes.map((node, i) => [node.slug, i]))
  const links = routes
    .map((route) => [index.get(route.from), index.get(route.to)] as const)
    .filter((pair): pair is readonly [number, number] => pair[0] !== undefined && pair[1] !== undefined)
  const count = nodes.length
  const left = padding
  const right = width - padding

  // Een zonnebloem als beginstand: gelijkmatig verdeeld en altijd hetzelfde.
  const middle = (left + right) / 2
  nodes.forEach((node, i) => {
    const spread = Math.sqrt((i + 0.5) / count)
    const angle = i * 2.399963229728653
    node.x = middle + Math.cos(angle) * spread * (right - left) * 0.42
    node.y = Math.sin(angle) * spread * Math.min(560, (right - left) * 0.9) * 0.42
  })

  const steps = 900
  for (let step = 0; step < steps; step++) {
    const cool = 1 - step / steps
    const forceX = new Array<number>(count).fill(0)
    const forceY = new Array<number>(count).fill(0)
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        let dx = nodes[j].x - nodes[i].x
        let dy = nodes[j].y - nodes[i].y
        let distance2 = dx * dx + dy * dy
        if (distance2 < 0.01) {
          dx = Math.cos(i + j)
          dy = Math.sin(i + j)
          distance2 = 1
        }
        const distance = Math.sqrt(distance2)
        const reach = (nodes[i].w + nodes[j].w) / 4 + 34
        const push = 5200 / (distance2 + 240) + (distance < reach ? (reach - distance) * 0.5 : 0)
        forceX[i] -= (dx / distance) * push
        forceY[i] -= (dy / distance) * push
        forceX[j] += (dx / distance) * push
        forceY[j] += (dy / distance) * push
      }
    }
    for (const [a, b] of links) {
      const dx = nodes[b].x - nodes[a].x
      const dy = nodes[b].y - nodes[a].y
      const distance = Math.hypot(dx, dy) || 1
      const pull = (distance - 122) * 0.028
      forceX[a] += (dx / distance) * pull
      forceY[a] += (dy / distance) * pull
      forceX[b] -= (dx / distance) * pull
      forceY[b] -= (dy / distance) * pull
    }
    for (let i = 0; i < count; i++) {
      forceX[i] += (middle - nodes[i].x) * 0.006
      forceY[i] -= nodes[i].y * 0.006
      nodes[i].x += Math.max(-16, Math.min(16, forceX[i])) * 0.55 * cool
      nodes[i].y += Math.max(-16, Math.min(16, forceY[i])) * 0.55 * cool
    }
  }

  /* Daarna geen twee kaders dichter bij elkaar dan `boxGap`, ook niet als de
     simulatie ergens een prop maakte. De kaders zijn niet rond het rondje
     gecentreerd: de naam hangt eronder, dus de onderkant telt zwaarder. */
  for (let round = 0; round < 500; round++) {
    let moved = false
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = nodes[i]
        const b = nodes[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const overlapX = (a.w + b.w) / 2 + boxGap - Math.abs(dx)
        const overlapY = Math.min(a.y + a.bottom, b.y + b.bottom) - Math.max(a.y + a.top, b.y + b.top) + boxGap
        if (overlapX <= 0 || overlapY <= 0) continue
        moved = true
        const push = Math.min(overlapX, overlapY) / 2 + 0.5
        if (overlapX < overlapY) {
          const sign = dx >= 0 ? 1 : -1
          a.x -= sign * push
          b.x += sign * push
        } else {
          const sign = dy >= 0 ? 1 : -1
          a.y -= sign * push
          b.y += sign * push
        }
      }
    }
    for (const node of nodes) {
      const half = node.w / 2
      node.x = Math.min(right - half, Math.max(left + half, node.x))
    }
    if (!moved) break
  }

  /* De simulatie levert een ronde pluim op. In een breed vlak laat die aan
     beide kanten veel leegte; daarom wordt de pluim over de breedte uitgerekt
     tot hij het vlak grotendeels vult. Alleen de x-afstanden groeien, dus er
     kan geen kader bij komen. Op een smal scherm is er niets uit te rekken. */
  const boxes = nodes.map((node) => ({ left: node.x - node.w / 2, right: node.x + node.w / 2 }))
  const boxLeft = Math.min(...boxes.map((box) => box.left))
  const boxRight = Math.max(...boxes.map((box) => box.right))
  const room = right - left
  const spanX = boxRight - boxLeft
  if (spanX > 0 && spanX < room * 0.82) {
    const stretch = Math.min(1.5, (room * 0.82) / spanX)
    const centerX = (boxLeft + boxRight) / 2
    /* Rond het midden van het vlak uitrekken, niet rond het midden van de
       pluim: zo komt de pluim precies in het midden te staan en kan geen
       kader buiten de rand belanden. */
    for (const node of nodes) node.x = middle + (node.x - centerX) * stretch
  }

  let minY = Infinity
  let maxY = -Infinity
  for (const node of nodes) {
    minY = Math.min(minY, node.y + node.top)
    maxY = Math.max(maxY, node.y + node.bottom)
  }
  for (const node of nodes) node.y += padding - minY
  const height = Math.max(minHeight, Math.round(maxY - minY + padding * 2))

  return { width, height, nodes, edges: routeEdges(nodes, routes) }
}

/* De lijnen liggen onder de stippen. Elke pijl zoekt een lichte boog die niet
   door een andere stip of een andere naam heen loopt: een paar standen aan
   weerskanten van de rechte lijn worden beoordeeld, en de rustigste wint. Zo
   blijft de kaart leesbaar zonder dat een pijl langs een handmatige route
   moet worden getekend. De punt is een driehoekje dat met de lijn meedraait. */
function routeEdges(nodes: Placed[], routes: HandoffRoute[]): Edge[] {
  const bySlug = new Map(nodes.map((node) => [node.slug, node]))
  const boxes = new Map(
    nodes.map((node) => [
      node.slug,
      { left: node.x - node.w / 2 - 2, right: node.x + node.w / 2 + 2, top: node.y + node.top - 2, bottom: node.y + node.bottom + 2 },
    ]),
  )
  const edges: Edge[] = []
  for (const route of routes) {
    const from = bySlug.get(route.from)
    const to = bySlug.get(route.to)
    if (!from || !to) continue
    const dx = to.x - from.x
    const dy = to.y - from.y
    const distance = Math.hypot(dx, dy) || 1
    const ux = dx / distance
    const uy = dy / distance
    const start = { x: from.x + ux * (dotRadius + 3), y: from.y + uy * (dotRadius + 3) }
    const end = { x: to.x - ux * (dotRadius + 5), y: to.y - uy * (dotRadius + 5) }
    const middleX = (start.x + end.x) / 2
    const middleY = (start.y + end.y) / 2

    let bend = 0
    let best = Infinity
    for (const side of [1, -1]) {
      for (const share of [0.08, 0.16, 0.26, 0.38, 0.52]) {
        const candidate = Math.min(110, distance * share) * side
        const control = { x: middleX - uy * candidate, y: middleY + ux * candidate }
        const score = curveScore(start, control, end, route, nodes, boxes) + Math.abs(candidate) * 0.08
        if (score < best - 1e-6) {
          best = score
          bend = candidate
        }
      }
    }

    const control = { x: middleX - uy * bend, y: middleY + ux * bend }
    const angle = Math.atan2(end.y - control.y, end.x - control.x)
    const tip = { x: end.x + Math.cos(angle) * 4, y: end.y + Math.sin(angle) * 4 }
    const base = { x: tip.x - Math.cos(angle) * 6.5, y: tip.y - Math.sin(angle) * 6.5 }
    const nx = -Math.sin(angle) * 3.1
    const ny = Math.cos(angle) * 3.1
    edges.push({
      key: `${route.from}-${route.to}`,
      from: route.from,
      to: route.to,
      path: `M${round(start.x)} ${round(start.y)}Q${round(control.x)} ${round(control.y)} ${round(base.x)} ${round(base.y)}`,
      head: `M${round(tip.x)} ${round(tip.y)}L${round(base.x + nx)} ${round(base.y + ny)}L${round(base.x - nx)} ${round(base.y - ny)}Z`,
    })
  }
  return edges
}

/* Hoe slechter een boog langs andere stippen of namen loopt, hoe hoger de
   straf. De eigen begin- en eindapp tellen niet mee: een pijl vertrekt nu
   eenmaal vlak bij zijn eigen stip. */
function curveScore(
  start: Point,
  control: Point,
  end: Point,
  route: HandoffRoute,
  nodes: Placed[],
  boxes: Map<string, { left: number; right: number; top: number; bottom: number }>,
) {
  let score = 0
  const samples = 64
  for (let i = 1; i < samples; i++) {
    const t = i / samples
    const u = 1 - t
    const x = u * u * start.x + 2 * u * t * control.x + t * t * end.x
    const y = u * u * start.y + 2 * u * t * control.y + t * t * end.y
    for (const node of nodes) {
      if (node.slug === route.from || node.slug === route.to) continue
      const gap = Math.hypot(x - node.x, y - node.y)
      if (gap < dotRadius + 10) score += (dotRadius + 10 - gap) * 3
      const box = boxes.get(node.slug)
      if (box && x > box.left && x < box.right && y > box.top && y < box.bottom) score += 5
    }
  }
  return score
}

function round(value: number) {
  return Math.round(value * 10) / 10
}
