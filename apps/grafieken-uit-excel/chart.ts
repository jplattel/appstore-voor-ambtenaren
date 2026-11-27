/**
 * Leest de grafiekdefinities uit een xlsx. Excel bewaart een grafiek niet als
 * plaatje maar als een klein xml-bestand met de vorm en de getallen; die
 * getallen staan meestal als cache in hetzelfde bestand. We lezen de cache en
 * vallen terug op de cellen als de cache ontbreekt.
 */

export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'scatter'
export type Stacking = 'clustered' | 'stacked' | 'percent'

export type Series = {
  name: string
  color?: string
  values: (number | null)[]
  /** Alleen bij een spreidingsgrafiek: de waarden op de horizontale as. */
  x?: (number | null)[]
  /** Kleuren per punt, zoals bij een taartgrafiek met eigen kleuren. */
  colors?: string[]
}

export type Chart = {
  id: string
  title: string
  kind: ChartKind
  /** Een staafgrafiek met de staven horizontaal (Excel noemt dat een staaf). */
  horizontal: boolean
  stacking: Stacking
  categories: string[]
  series: Series[]
  xTitle: string
  yTitle: string
  legend: boolean
  donut: boolean
  /** Een spreidingsgrafiek met lijnen tussen de punten. */
  connected: boolean
  /** Een opmerking als de grafiek is vereenvoudigd. */
  note?: string
  /** Gevuld als de grafiek niet te lezen of te tekenen viel. */
  problem?: string
}

/** Zoekt de waarden van een bereik als de cache in het bestand ontbreekt. */
export type RefResolver = (ref: string) => { numbers: (number | null)[]; labels: string[] } | null

type Parent = Document | Element

function all(parent: Parent, name: string): Element[] {
  return Array.from(parent.getElementsByTagNameNS('*', name))
}

function first(parent: Parent | null, name: string): Element | null {
  if (!parent) return null
  return parent.getElementsByTagNameNS('*', name).item(0)
}

function children(parent: Element): Element[] {
  return Array.from(parent.children)
}

function child(parent: Element, name: string): Element | null {
  for (const node of children(parent)) if (node.localName === name) return node
  return null
}

function attr(element: Element | null, name: string): string {
  return element?.getAttribute(name) ?? ''
}

function text(element: Element | null): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

type Cached = { idx: number; value: string }

/** De opmaakcode die Excel bij de getallen bewaart, bijvoorbeeld `mmm-yy`. */
function cacheFormat(element: Element | null): string {
  const cache = element ? (first(element, 'numCache') ?? first(element, 'strCache')) : null
  return text(first(cache, 'formatCode'))
}

/** Herkent een datumopmaak, zodat een getal als 45123 een maand wordt. */
function isDateFormat(code: string) {
  if (code === '') return false
  const clean = code
    .replace(/\[[^\]]*\]/g, '')
    .replace(/"[^"]*"/g, '')
    .toLowerCase()
  if (clean === '' || clean === 'general') return false
  return /[yd]/.test(clean) || /^m+$/.test(clean)
}

const monthYear = new Intl.DateTimeFormat('nl-NL', { month: 'short', year: 'numeric' })
const monthOnly = new Intl.DateTimeFormat('nl-NL', { month: 'long' })
const fullDate = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'numeric', year: 'numeric' })

/** Een Excel-getal naar een leesbare datum, met de korrel uit de opmaakcode. */
function dateLabel(serial: number, code: string) {
  if (!Number.isFinite(serial) || serial < 1) return ''
  // Excel telt dagen vanaf 30 december 1899, met de schrikkeldag van 1900 erbij.
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000)
  if (Number.isNaN(date.getTime())) return ''
  const clean = code.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '').toLowerCase()
  if (clean.includes('d')) return fullDate.format(date)
  if (clean.includes('y')) return monthYear.format(date)
  return monthOnly.format(date)
}

/** De punten uit een numCache of strCache, op volgorde van hun index. */
function cacheOf(element: Element | null): Cached[] {
  if (!element) return []
  const cache = first(element, 'numCache') ?? first(element, 'strCache')
  if (!cache) return []
  const points: Cached[] = []
  for (const point of all(cache, 'pt')) {
    const idx = Number(attr(point, 'idx'))
    const value = text(first(point, 'v'))
    if (Number.isFinite(idx) && value !== '') points.push({ idx, value })
  }
  return points.sort((left, right) => left.idx - right.idx)
}

function reference(element: Element | null): string {
  return text(first(element, 'f'))
}

function numericValues(element: Element | null, resolve: RefResolver): (number | null)[] {
  if (!element) return []
  const cached = cacheOf(element)
  if (cached.length > 0) {
    const out: (number | null)[] = new Array(cached[cached.length - 1].idx + 1).fill(null)
    for (const point of cached) {
      const value = Number(point.value.replace(',', '.'))
      out[point.idx] = Number.isFinite(value) ? value : null
    }
    return out
  }
  const ref = reference(element)
  if (ref === '') return []
  return resolve(ref)?.numbers ?? []
}

function labelsOf(element: Element | null, resolve: RefResolver): string[] {
  if (!element) return []
  const cached = cacheOf(element)
  if (cached.length > 0) {
    const out: string[] = new Array(cached[cached.length - 1].idx + 1).fill('')
    const format = cacheFormat(element)
    const dates = isDateFormat(format)
    for (const point of cached) {
      out[point.idx] = dates ? dateLabel(Number(point.value), format) || point.value : point.value
    }
    return out
  }
  const ref = reference(element)
  if (ref === '') return []
  return resolve(ref)?.labels ?? []
}

function titleText(element: Element | null): string {
  if (!element) return ''
  const title = child(element, 'title') ?? first(element, 'title')
  if (!title) return ''
  const rich = first(title, 'rich')
  if (rich) {
    const parts = all(rich, 't').map(text)
    if (parts.length > 0) return parts.join('')
  }
  const cached = cacheOf(title)
  if (cached.length > 0) return cached.map((point) => point.value).join('')
  return ''
}

function seriesName(ser: Element): string {
  const tx = child(ser, 'tx')
  if (!tx) return ''
  const rich = first(tx, 'rich')
  if (rich) {
    const parts = all(rich, 't').map(text)
    if (parts.length > 0) return parts.join('')
  }
  const cached = cacheOf(tx)
  return cached.map((point) => point.value).join(' ')
}

function seriesColor(ser: Element): string | undefined {
  return colorOf(child(ser, 'spPr'))
}

function colorOf(style: Element | null): string | undefined {
  if (!style) return undefined
  const solid = first(style, 'srgbClr')
  const value = attr(solid, 'val')
  return /^[0-9a-f]{6}$/i.test(value) ? `#${value}` : undefined
}

/** De kleur van losse punten, zoals de parten van een taart. */
function pointColors(ser: Element): string[] {
  const colors: string[] = []
  for (const point of children(ser)) {
    if (point.localName !== 'dPt') continue
    const index = Number(attr(child(point, 'idx'), 'val'))
    const color = colorOf(child(point, 'spPr'))
    if (Number.isFinite(index) && color) colors[index] = color
  }
  return colors
}

const kinds: { name: string; kind: ChartKind }[] = [
  { name: 'barChart', kind: 'bar' },
  { name: 'bar3DChart', kind: 'bar' },
  { name: 'lineChart', kind: 'line' },
  { name: 'line3DChart', kind: 'line' },
  { name: 'areaChart', kind: 'area' },
  { name: 'area3DChart', kind: 'area' },
  { name: 'pieChart', kind: 'pie' },
  { name: 'pie3DChart', kind: 'pie' },
  { name: 'doughnutChart', kind: 'pie' },
  { name: 'ofPieChart', kind: 'pie' },
  { name: 'scatterChart', kind: 'scatter' },
  { name: 'bubbleChart', kind: 'scatter' },
]

/** Leest één chart1.xml. Gooit niet: een onleesbare grafiek krijgt een `problem`. */
export function parseChart(xml: string, id: string, resolve: RefResolver): Chart {
  const empty: Chart = {
    id,
    title: '',
    kind: 'bar',
    horizontal: false,
    stacking: 'clustered',
    categories: [],
    series: [],
    xTitle: '',
    yTitle: '',
    legend: true,
    donut: false,
    connected: false,
  }

  let doc: Document
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml')
  } catch {
    return { ...empty, problem: 'Deze grafiek kon niet worden gelezen.' }
  }
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return { ...empty, problem: 'Deze grafiek kon niet worden gelezen.' }
  }

  const root = doc.documentElement
  const chart = child(root, 'chart')
  if (!chart) return { ...empty, problem: 'Deze grafiek kon niet worden gelezen.' }

  const plot = child(chart, 'plotArea')
  if (!plot) return { ...empty, problem: 'Deze grafiek heeft geen gegevensvlak.' }

  let group: Element | null = null
  let kind: ChartKind = 'bar'
  let typeName = ''
  for (const node of children(plot)) {
    const found = kinds.find((entry) => entry.name === node.localName)
    if (found) {
      group = node
      kind = found.kind
      typeName = node.localName
      break
    }
  }
  if (!group) {
    return {
      ...empty,
      problem: 'Deze grafiek heeft een vorm die de app niet tekent, zoals een radargrafiek of een watervalgrafiek.',
    }
  }

  const seriesElements = children(group).filter((node) => node.localName === 'ser')
  if (seriesElements.length === 0) return { ...empty, kind, problem: 'Deze grafiek heeft geen reeksen met getallen.' }

  const categories = labelsOf(child(seriesElements[0], 'cat'), resolve)

  const series: Series[] = seriesElements.map((ser, index) => {
    const name = seriesName(ser)
    const label = name === '' ? `Reeks ${index + 1}` : name
    const color = seriesColor(ser)
    const colors = pointColors(ser)
    if (kind === 'scatter') {
      return {
        name: label,
        color,
        colors: colors.length > 0 ? colors : undefined,
        values: numericValues(child(ser, 'yVal'), resolve),
        x: numericValues(child(ser, 'xVal'), resolve),
      }
    }
    return { name: label, color, colors: colors.length > 0 ? colors : undefined, values: numericValues(child(ser, 'val'), resolve) }
  })

  const axes = children(plot)
  const catAxes = axes.filter((node) => node.localName === 'catAx' || node.localName === 'dateAx')
  const valAxes = axes.filter((node) => node.localName === 'valAx')

  let xTitle = ''
  let yTitle = ''
  if (kind === 'scatter') {
    const bottom = valAxes.find((axis) => attr(child(axis, 'axPos'), 'val') === 'b')
    const left = valAxes.find((axis) => attr(child(axis, 'axPos'), 'val') === 'l')
    xTitle = titleText(bottom ?? valAxes[0] ?? null)
    yTitle = titleText(left ?? valAxes[1] ?? null)
  } else if (kind === 'bar' && attr(child(group, 'barDir'), 'val') === 'bar') {
    xTitle = titleText(valAxes[0] ?? null)
    yTitle = titleText(catAxes[0] ?? null)
  } else {
    xTitle = titleText(catAxes[0] ?? null)
    yTitle = titleText(valAxes[0] ?? null)
  }

  const grouping = attr(child(group, 'grouping'), 'val')
  const stacking: Stacking =
    grouping === 'stacked' ? 'stacked' : grouping === 'percentStacked' ? 'percent' : 'clustered'

  const legendElement = child(chart, 'legend')
  const legend = legendElement !== null && attr(child(legendElement, 'delete'), 'val') !== '1'

  let note: string | undefined
  if (typeName.endsWith('3DChart')) note = 'De 3D-weergave is als platte grafiek getekend.'
  else if (typeName === 'ofPieChart') note = 'Alleen de eerste taart is getekend.'
  else if (typeName === 'bubbleChart') note = 'De grootte van de bellen is weggelaten.'

  const scatterStyle = attr(child(group, 'scatterStyle'), 'val')

  return {
    id,
    title: titleText(chart),
    kind,
    horizontal: kind === 'bar' && attr(child(group, 'barDir'), 'val') === 'bar',
    stacking,
    categories,
    series,
    xTitle,
    yTitle,
    legend,
    donut: typeName === 'doughnutChart',
    connected: scatterStyle === 'lineMarker' || scatterStyle === 'line' || scatterStyle === 'smoothMarker' || scatterStyle === 'smooth',
    note,
    problem: series.every((item) => item.values.length === 0) ? 'Deze grafiek heeft geen getallen om te tekenen.' : undefined,
  }
}
