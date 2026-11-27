import type { Chart } from './chart'

/**
 * Tekent de grafiek opnieuw uit de getallen. Excel bewaart geen plaatje, dus
 * dit is de enige manier om er een afbeelding van te maken: de vorm en de
 * getallen komen uit het bestand, de opmaak is van de app.
 */

const font =
  "'Rijksoverheid Sans','RijksoverheidSans','RO Sans',system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"
const palette = ['#3f66e6', '#0f9d8f', '#d99a2b', '#cf4b3f', '#7b5cd6', '#1f8fb8', '#6b9e2f', '#c2478f']
const ink = '#1c1917'
const muted = '#57534e'
const grid = '#e7e5e4'
const paper = '#ffffff'

const decimals = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 })
const whole = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 })

export function chartSvg(chart: Chart, width = 960, height = 600): string {
  const w = Math.max(320, Math.round(width))
  const h = Math.max(240, Math.round(height))
  const body = chart.problem
    ? problem(chart, w, h)
    : chart.kind === 'pie'
      ? pie(chart, w, h)
      : chart.kind === 'scatter'
        ? scatter(chart, w, h)
        : cartesian(chart, w, h)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${font}"><title>${escapeText(chart.title)}</title><rect width="${w}" height="${h}" fill="${paper}"/>${body}</svg>`
}

/** Zet de SVG om in een PNG. De SVG is vector, dus dit schaalt zonder verlies. */
export function svgToPng(svg: string, width: number, height: number, scale: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('Kon geen afbeelding maken.'))
        return
      }
      context.fillStyle = paper
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Kon geen PNG maken.'))
      }, 'image/png')
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Kon de grafiek niet als afbeelding maken.'))
    }
    image.src = url
  })
}

type DrawSeries = { name: string; color: string; values: (number | null)[]; colors?: string[] }

function prepare(chart: Chart): DrawSeries[] {
  const list: DrawSeries[] = chart.series.map((series, index) => ({
    name: series.name,
    color: series.color ?? palette[index % palette.length],
    values: series.values.slice(),
    colors: series.colors,
  }))
  if (chart.stacking !== 'percent') return list
  const length = Math.max(0, ...list.map((series) => series.values.length))
  const totals = new Array<number>(length).fill(0)
  for (const series of list) {
    series.values.forEach((value, index) => {
      if (value !== null && value > 0) totals[index] += value
    })
  }
  for (const series of list) {
    series.values = series.values.map((value, index) =>
      value === null ? null : totals[index] > 0 ? (Math.max(0, value) / totals[index]) * 100 : 0,
    )
  }
  return list
}

/** De onderkant van elke staaf of elk vlak, zodat stapelen klopt. */
function bases(series: DrawSeries[], length: number, stacked: boolean) {
  const out = series.map(() => new Array<number>(length).fill(0))
  if (!stacked) return out
  for (let index = 0; index < length; index += 1) {
    let positive = 0
    let negative = 0
    series.forEach((item, itemIndex) => {
      const value = item.values[index]
      if (value === null || value === undefined) return
      out[itemIndex][index] = value >= 0 ? positive : negative
      if (value >= 0) positive += value
      else negative += value
    })
  }
  return out
}

function extent(series: DrawSeries[], stacking: Chart['stacking'], length: number) {
  let min = 0
  let max = 0
  if (stacking === 'clustered') {
    for (const item of series) {
      for (const value of item.values) {
        if (value === null) continue
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
    }
  } else {
    for (let index = 0; index < length; index += 1) {
      let positive = 0
      let negative = 0
      for (const item of series) {
        const value = item.values[index]
        if (value === null || value === undefined) continue
        if (value >= 0) positive += value
        else negative += value
      }
      max = Math.max(max, positive)
      min = Math.min(min, negative)
    }
  }
  if (stacking === 'percent') return { min: 0, max: 100 }
  return { min, max }
}

function cartesian(chart: Chart, W: number, H: number) {
  const size = Math.min(W, H)
  const titleSize = Math.round(clamp(size * 0.036, 14, 28))
  const labelSize = Math.round(clamp(size * 0.024, 11, 18))
  const tickSize = Math.round(clamp(size * 0.022, 10, 16))
  const series = prepare(chart)
  const stacked = chart.stacking !== 'clustered'
  const length = Math.max(chart.categories.length, ...series.map((item) => item.values.length), 0)
  const categories = Array.from({ length }, (_, index) => chart.categories[index] ?? String(index + 1))
  const starts = bases(series, length, stacked)
  const { min, max } = extent(series, chart.stacking, length)
  const scale = niceScale(min, max, 5)
  const ticks = scale.ticks
  const percent = chart.stacking === 'percent'
  const tickLabels = ticks.map((value) => (percent ? `${whole.format(value)}%` : formatTick(value)))

  const horizontal = chart.horizontal
  const legendItems = series.map((item) => ({ label: item.name, color: item.color }))
  const showLegend = chart.legend && legendItems.length > 1
  const legend = layoutLegend(legendItems, W - 48, labelSize)
  const legendHeight = showLegend ? legend.rows.length * Math.round(labelSize * 1.9) + 10 : 0
  const noteHeight = chart.note ? Math.round(tickSize * 1.8) : 0
  const top = chart.title.trim() === '' ? Math.round(size * 0.05) : Math.round(titleSize * 2.3)

  let left = Math.round(size * 0.04)
  let bottom = noteHeight + legendHeight + Math.round(labelSize * 0.6)
  let rotateLabels = false
  let labelHeight = Math.round(labelSize * 1.8)
  // Hoeveel tekens er langs de categorische as passen; de rest valt weg met een puntje.
  let categoryChars = 26

  if (horizontal) {
    const room = Math.round(W * 0.3)
    categoryChars = Math.max(4, Math.floor(room / (labelSize * 0.55)))
    const widest = Math.min(
      room,
      Math.max(...categories.map((label) => measure(ellipsize(label, categoryChars), labelSize)), 0),
    )
    left += widest + Math.round(labelSize * 0.8) + (chart.yTitle ? Math.round(labelSize * 1.7) : 0)
    bottom += Math.round(tickSize * 1.9) + (chart.xTitle ? Math.round(labelSize * 1.9) : 0)
  } else {
    const widestTick = Math.max(...tickLabels.map((label) => measure(label, tickSize)), 0)
    left += widestTick + 10 + (chart.yTitle ? Math.round(labelSize * 1.7) : 0)
    const band = (W - left - Math.round(size * 0.04)) / Math.max(1, length)
    const widestLabel = Math.max(...categories.map((label) => measure(label, labelSize)), 0)
    rotateLabels = length > 6 && (widestLabel > band - 6 || widestLabel > W * 0.12)
    // Een gedraaide regel zakt even ver als zijn breedte maal de sinus van de hoek.
    const shown = Math.min(widestLabel, 18 * labelSize * 0.55)
    labelHeight = rotateLabels
      ? Math.round(shown * 0.63 + labelSize * 1.4)
      : Math.round(labelSize * 1.8)
    bottom += labelHeight + (chart.xTitle ? Math.round(labelSize * 1.9) : 0)
  }

  const plotLeft = Math.round(left)
  const plotRight = Math.round(W - size * 0.04)
  const plotTop = top
  const plotBottom = Math.round(H - bottom)
  const plotW = Math.max(40, plotRight - plotLeft)
  const plotH = Math.max(40, plotBottom - plotTop)
  const span = scale.max - scale.min || 1

  const xBand = plotW / Math.max(1, length)
  const yBand = plotH / Math.max(1, length)
  const atValue = (value: number) => (horizontal ? plotLeft + ((value - scale.min) / span) * plotW : plotTop + plotH - ((value - scale.min) / span) * plotH)
  const atCategory = (index: number) => (horizontal ? plotTop + (index + 0.5) * yBand : plotLeft + (index + 0.5) * xBand)

  const parts: string[] = []

  if (chart.title.trim() !== '') {
    parts.push(
      text(plotLeft, Math.round(titleSize * 1.35), chart.title, {
        size: titleSize,
        weight: 700,
        fill: ink,
        anchor: 'start',
      }),
    )
  }

  // Rasterlijnen en de getallen langs de as.
  for (const [index, value] of ticks.entries()) {
    const position = atValue(value)
    if (horizontal) {
      parts.push(`<line x1="${round(position)}" y1="${plotTop}" x2="${round(position)}" y2="${plotBottom}" stroke="${grid}" stroke-width="1"/>`)
      parts.push(
        text(position, plotBottom + Math.round(tickSize * 1.6), tickLabels[index], {
          size: tickSize,
          fill: muted,
          anchor: 'middle',
        }),
      )
    } else {
      parts.push(`<line x1="${plotLeft}" y1="${round(position)}" x2="${plotRight}" y2="${round(position)}" stroke="${grid}" stroke-width="1"/>`)
      parts.push(
        text(plotLeft - 8, position, tickLabels[index], {
          size: tickSize,
          fill: muted,
          anchor: 'end',
          baseline: 'middle',
        }),
      )
    }
  }

  // De nullijn is sterker dan het raster, zodat je ziet waar het nulpunt ligt.
  if (scale.min < 0) {
    const zero = atValue(0)
    if (horizontal) {
      parts.push(`<line x1="${round(zero)}" y1="${plotTop}" x2="${round(zero)}" y2="${plotBottom}" stroke="${muted}" stroke-width="1.3"/>`)
    } else {
      parts.push(`<line x1="${plotLeft}" y1="${round(zero)}" x2="${plotRight}" y2="${round(zero)}" stroke="${muted}" stroke-width="1.3"/>`)
    }
  }

  if (chart.kind === 'bar') {
    const inner = (horizontal ? yBand : xBand) * 0.78
    const slot = stacked ? inner : inner / Math.max(1, series.length)
    series.forEach((item, itemIndex) => {
      for (let index = 0; index < length; index += 1) {
        const value = item.values[index]
        if (value === null || value === undefined) continue
        const from = stacked ? starts[itemIndex][index] : 0
        const to = from + value
        const start = atValue(from)
        const end = atValue(to)
        const thickness = stacked ? slot : slot * 0.9
        const offset = stacked ? 0 : itemIndex * slot + slot * 0.05
        const x = horizontal
          ? Math.min(start, end)
          : atCategory(index) - inner / 2 + offset
        const y = horizontal
          ? atCategory(index) - inner / 2 + offset
          : Math.min(start, end)
        const width = horizontal ? Math.abs(end - start) : thickness
        const height = horizontal ? thickness : Math.abs(end - start)
        if (width < 0.4 || height < 0.4) continue
        const radius = Math.min(3, width / 5, height / 5)
        parts.push(
          `<rect x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}" rx="${round(radius)}" fill="${item.color}"/>`,
        )
      }
    })
  }

  if (chart.kind === 'area') {
    series.forEach((item, itemIndex) => {
      const upper: { x: number; y: number }[] = []
      const lower: { x: number; y: number }[] = []
      for (let index = 0; index < length; index += 1) {
        const value = item.values[index]
        if (value === null || value === undefined) continue
        const base = starts[itemIndex][index]
        const x = atCategory(index)
        upper.push({ x, y: atValue(base + value) })
        lower.unshift({ x, y: atValue(base) })
      }
      const points = [...upper, ...lower]
      if (points.length < 3) return
      parts.push(
        `<polygon points="${points.map((point) => `${round(point.x)},${round(point.y)}`).join(' ')}" fill="${item.color}" fill-opacity="0.35"/>`,
      )
      parts.push(
        `<polyline points="${upper.map((point) => `${round(point.x)},${round(point.y)}`).join(' ')}" fill="none" stroke="${item.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
      )
    })
  }

  if (chart.kind === 'line') {
    series.forEach((item, itemIndex) => {
      const segments: { x: number; y: number }[][] = []
      let current: { x: number; y: number }[] = []
      for (let index = 0; index < length; index += 1) {
        const value = item.values[index]
        if (value === null || value === undefined) {
          if (current.length > 0) segments.push(current)
          current = []
          continue
        }
        current.push({ x: atCategory(index), y: atValue(starts[itemIndex][index] + value) })
      }
      if (current.length > 0) segments.push(current)
      for (const segment of segments) {
        if (segment.length === 1) {
          parts.push(`<circle cx="${round(segment[0].x)}" cy="${round(segment[0].y)}" r="3" fill="${item.color}"/>`)
          continue
        }
        parts.push(
          `<polyline points="${segment.map((point) => `${round(point.x)},${round(point.y)}`).join(' ')}" fill="none" stroke="${item.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`,
        )
        for (const point of segment) {
          parts.push(`<circle cx="${round(point.x)}" cy="${round(point.y)}" r="2.6" fill="${item.color}" stroke="${paper}" stroke-width="1"/>`)
        }
      }
    })
  }

  // De namen langs de categorische as.
  for (let index = 0; index < length; index += 1) {
    const label = categories[index]
    if (label === '') continue
    if (horizontal) {
      parts.push(
        text(plotLeft - 8, atCategory(index), ellipsize(label, categoryChars), {
          size: labelSize,
          fill: muted,
          anchor: 'end',
          baseline: 'middle',
        }),
      )
    } else if (rotateLabels) {
      const x = atCategory(index)
      const y = plotBottom + Math.round(labelSize * 0.9)
      parts.push(
        `<text x="${round(x)}" y="${round(y)}" font-size="${labelSize}" fill="${muted}" text-anchor="end" transform="rotate(-38 ${round(x)} ${round(y)})">${escapeText(ellipsize(label, 18))}</text>`,
      )
    } else {
      parts.push(
        text(atCategory(index), plotBottom + Math.round(labelSize * 1.15), ellipsize(label, Math.max(4, Math.floor(xBand / (labelSize * 0.55)))), {
          size: labelSize,
          fill: muted,
          anchor: 'middle',
        }),
      )
    }
  }

  if (chart.yTitle !== '') {
    const x = Math.round(labelSize * 1.1)
    const y = plotTop + plotH / 2
    parts.push(
      `<text x="${x}" y="${round(y)}" font-size="${labelSize}" fill="${muted}" text-anchor="middle" transform="rotate(-90 ${x} ${round(y)})">${escapeText(chart.yTitle)}</text>`,
    )
  }
  if (chart.xTitle !== '') {
    const y = horizontal
      ? plotBottom + Math.round(tickSize * 1.9) + Math.round(labelSize * 1.1)
      : plotBottom + labelHeight + Math.round(labelSize * 1.1)
    parts.push(text(plotLeft + plotW / 2, y, chart.xTitle, { size: labelSize, fill: muted, anchor: 'middle' }))
  }

  if (showLegend) {
    parts.push(legendSvg(legend, (W - legend.width) / 2, H - noteHeight - legendHeight + 8, labelSize))
  }
  if (chart.note) {
    parts.push(text(W / 2, H - Math.round(tickSize * 0.6), chart.note, { size: tickSize, fill: muted, anchor: 'middle', italic: true }))
  }

  return parts.join('')
}

function scatter(chart: Chart, W: number, H: number) {
  const size = Math.min(W, H)
  const titleSize = Math.round(clamp(size * 0.036, 14, 28))
  const labelSize = Math.round(clamp(size * 0.024, 11, 18))
  const tickSize = Math.round(clamp(size * 0.022, 10, 16))

  const series = prepare(chart).map((item, index) => {
    const source = chart.series[index]
    const points = item.values
      .map((y, pointIndex) => ({ x: source.x?.[pointIndex] ?? pointIndex + 1, y }))
      .filter((point): point is { x: number; y: number } => point.y !== null && Number.isFinite(point.x))
    return { name: item.name, color: item.color, points }
  })
  const all = series.flatMap((item) => item.points)
  if (all.length === 0) {
    return problem({ ...chart, problem: 'Deze spreidingsgrafiek heeft geen getallen om te tekenen.' }, W, H)
  }

  const xScale = niceScale(Math.min(...all.map((point) => point.x)), Math.max(...all.map((point) => point.x)), 5)
  const yScale = niceScale(Math.min(...all.map((point) => point.y)), Math.max(...all.map((point) => point.y)), 5)
  const xLabels = xScale.ticks.map(formatTick)
  const yLabels = yScale.ticks.map(formatTick)

  const legendItems = series.map((item) => ({ label: item.name, color: item.color }))
  const showLegend = chart.legend && legendItems.length > 1
  const legend = layoutLegend(legendItems, W - 48, labelSize)
  const legendHeight = showLegend ? legend.rows.length * Math.round(labelSize * 1.9) + 10 : 0
  const noteHeight = chart.note ? Math.round(tickSize * 1.8) : 0
  const top = chart.title.trim() === '' ? Math.round(size * 0.05) : Math.round(titleSize * 2.3)

  const left =
    Math.round(size * 0.04) +
    Math.max(...yLabels.map((label) => measure(label, tickSize)), 0) +
    10 +
    (chart.yTitle ? Math.round(labelSize * 1.7) : 0)
  const bottom =
    noteHeight +
    legendHeight +
    Math.round(tickSize * 1.9) +
    Math.round(labelSize * 0.6) +
    (chart.xTitle ? Math.round(labelSize * 1.9) : 0)

  const plotLeft = Math.round(left)
  const plotRight = Math.round(W - size * 0.04)
  const plotTop = top
  const plotBottom = Math.round(H - bottom)
  const plotW = Math.max(40, plotRight - plotLeft)
  const plotH = Math.max(40, plotBottom - plotTop)
  const xSpan = xScale.max - xScale.min || 1
  const ySpan = yScale.max - yScale.min || 1
  const xAt = (value: number) => plotLeft + ((value - xScale.min) / xSpan) * plotW
  const yAt = (value: number) => plotTop + plotH - ((value - yScale.min) / ySpan) * plotH
  const radius = clamp(size * 0.006, 3, 6)

  const parts: string[] = []
  if (chart.title.trim() !== '') {
    parts.push(
      text(plotLeft, Math.round(titleSize * 1.35), chart.title, { size: titleSize, weight: 700, fill: ink, anchor: 'start' }),
    )
  }

  for (const [index, value] of yScale.ticks.entries()) {
    const y = yAt(value)
    parts.push(`<line x1="${plotLeft}" y1="${round(y)}" x2="${plotRight}" y2="${round(y)}" stroke="${grid}" stroke-width="1"/>`)
    parts.push(text(plotLeft - 8, y, yLabels[index], { size: tickSize, fill: muted, anchor: 'end', baseline: 'middle' }))
  }
  for (const [index, value] of xScale.ticks.entries()) {
    const x = xAt(value)
    parts.push(`<line x1="${round(x)}" y1="${plotTop}" x2="${round(x)}" y2="${plotBottom}" stroke="${grid}" stroke-width="1"/>`)
    parts.push(text(x, plotBottom + Math.round(tickSize * 1.6), xLabels[index], { size: tickSize, fill: muted, anchor: 'middle' }))
  }

  for (const item of series) {
    const points = item.points.map((point) => ({ x: xAt(point.x), y: yAt(point.y) }))
    if (chart.connected && points.length > 1) {
      parts.push(
        `<polyline points="${points.map((point) => `${round(point.x)},${round(point.y)}`).join(' ')}" fill="none" stroke="${item.color}" stroke-width="2" stroke-linejoin="round"/>`,
      )
    }
    for (const point of points) {
      parts.push(
        `<circle cx="${round(point.x)}" cy="${round(point.y)}" r="${round(radius)}" fill="${item.color}" fill-opacity="0.9" stroke="${paper}" stroke-width="1.2"/>`,
      )
    }
  }

  if (chart.yTitle !== '') {
    const x = Math.round(labelSize * 1.1)
    const y = plotTop + plotH / 2
    parts.push(
      `<text x="${x}" y="${round(y)}" font-size="${labelSize}" fill="${muted}" text-anchor="middle" transform="rotate(-90 ${x} ${round(y)})">${escapeText(chart.yTitle)}</text>`,
    )
  }
  if (chart.xTitle !== '') {
    parts.push(
      text(plotLeft + plotW / 2, plotBottom + Math.round(tickSize * 1.9) + Math.round(labelSize * 1.1), chart.xTitle, {
        size: labelSize,
        fill: muted,
        anchor: 'middle',
      }),
    )
  }
  if (showLegend) {
    parts.push(legendSvg(legend, (W - legend.width) / 2, H - noteHeight - legendHeight + 8, labelSize))
  }
  if (chart.note) {
    parts.push(text(W / 2, H - Math.round(tickSize * 0.6), chart.note, { size: tickSize, fill: muted, anchor: 'middle', italic: true }))
  }
  return parts.join('')
}

function pie(chart: Chart, W: number, H: number) {
  const size = Math.min(W, H)
  const titleSize = Math.round(clamp(size * 0.036, 14, 28))
  const labelSize = Math.round(clamp(size * 0.024, 11, 18))
  const tickSize = Math.round(clamp(size * 0.021, 10, 15))
  const series = prepare(chart)[0]
  const top = chart.title.trim() === '' ? Math.round(size * 0.06) : Math.round(titleSize * 2.3)
  const noteHeight = chart.note ? Math.round(tickSize * 1.8) : 0

  const values = series?.values ?? []
  const labels = values.map((_, index) => chart.categories[index] ?? String(index + 1))
  const total = values.reduce<number>((sum, value) => sum + (value !== null && value > 0 ? value : 0), 0)
  if (!series || total <= 0) {
    return problem({ ...chart, problem: 'Deze taartgrafiek heeft geen positieve getallen om te tekenen.' }, W, H)
  }

  const showLegend = chart.legend !== false
  const legendWidth = showLegend ? Math.round(Math.min(W * 0.42, 380)) : 0
  const areaLeft = Math.round(size * 0.04)
  const areaRight = W - legendWidth - Math.round(size * 0.03)
  const areaWidth = Math.max(80, areaRight - areaLeft)
  const areaHeight = Math.max(80, H - top - noteHeight - Math.round(size * 0.06))
  const radius = Math.min(areaWidth, areaHeight) * 0.44
  const cx = areaLeft + areaWidth / 2
  const cy = top + areaHeight / 2

  const parts: string[] = []
  if (chart.title.trim() !== '') {
    parts.push(
      text(areaLeft, Math.round(titleSize * 1.35), chart.title, {
        size: titleSize,
        weight: 700,
        fill: ink,
        anchor: 'start',
      }),
    )
  }

  let angle = -Math.PI / 2
  values.forEach((value, index) => {
    if (value === null || value <= 0) return
    const sweep = (value / total) * Math.PI * 2
    const color = series.colors?.[index] ?? palette[index % palette.length]
    parts.push(`<path d="${arc(cx, cy, chart.donut ? radius * 0.58 : 0, radius, angle, angle + sweep)}" fill="${color}" stroke="${paper}" stroke-width="2"/>`)
    const share = value / total
    if (share > 0.055 && radius > 46) {
      const middle = angle + sweep / 2
      const place = radius * (chart.donut ? 0.79 : 0.66)
      parts.push(
        text(cx + Math.cos(middle) * place, cy + Math.sin(middle) * place, `${whole.format(share * 100)}%`, {
          size: Math.round(labelSize * 0.95),
          weight: 700,
          fill: '#ffffff',
          anchor: 'middle',
          baseline: 'middle',
        }),
      )
    }
    angle += sweep
  })

  if (showLegend) {
    const rowHeight = Math.round(labelSize * 1.95)
    const available = Math.max(1, Math.floor((H - top - noteHeight - 12) / rowHeight))
    const visible = labels.length > available ? Math.max(1, available - 1) : labels.length
    const x = W - legendWidth - Math.round(size * 0.02)
    const valueRoom = 92
    const labelRoom = (W - Math.round(size * 0.03) - valueRoom - x - labelSize - 8) / (labelSize * 0.55)
    const labelChars = Math.max(6, Math.floor(labelRoom))
    let y = top + Math.round(rowHeight * 0.6)
    for (let index = 0; index < visible; index += 1) {
      const value = values[index]
      const color = series.colors?.[index] ?? palette[index % palette.length]
      const share = value !== null && value > 0 ? (value / total) * 100 : 0
      parts.push(`<rect x="${round(x)}" y="${round(y - labelSize * 0.55)}" width="${labelSize}" height="${labelSize}" rx="2" fill="${color}"/>`)
      parts.push(
        text(x + labelSize + 8, y, ellipsize(labels[index], labelChars), {
          size: labelSize,
          fill: ink,
          baseline: 'middle',
        }),
      )
      parts.push(
        text(W - Math.round(size * 0.03), y, `${formatTick(value ?? 0)} · ${whole.format(share)}%`, {
          size: Math.round(tickSize * 1.05),
          fill: muted,
          anchor: 'end',
          baseline: 'middle',
        }),
      )
      y += rowHeight
    }
    if (visible < labels.length) {
      parts.push(
        text(x, y, `en ${labels.length - visible} meer`, { size: tickSize, fill: muted, baseline: 'middle', italic: true }),
      )
    }
  }

  if (chart.note) {
    parts.push(text(W / 2, H - Math.round(tickSize * 0.6), chart.note, { size: tickSize, fill: muted, anchor: 'middle', italic: true }))
  }

  return parts.join('')
}

function arc(cx: number, cy: number, inner: number, outer: number, from: number, to: number) {
  const point = (radius: number, angle: number) => `${round(cx + Math.cos(angle) * radius)} ${round(cy + Math.sin(angle) * radius)}`
  const large = to - from > Math.PI ? 1 : 0
  if (inner <= 0) {
    return `M ${round(cx)} ${round(cy)} L ${point(outer, from)} A ${round(outer)} ${round(outer)} 0 ${large} 1 ${point(outer, to)} Z`
  }
  return `M ${point(outer, from)} A ${round(outer)} ${round(outer)} 0 ${large} 1 ${point(outer, to)} L ${point(inner, to)} A ${round(inner)} ${round(inner)} 0 ${large} 0 ${point(inner, from)} Z`
}

function problem(chart: Chart, W: number, H: number) {
  const size = Math.min(W, H)
  const titleSize = Math.round(clamp(size * 0.033, 13, 24))
  const bodySize = Math.round(clamp(size * 0.024, 11, 17))
  const parts: string[] = []
  if (chart.title.trim() !== '') {
    parts.push(text(Math.round(W * 0.06), Math.round(titleSize * 2), chart.title, { size: titleSize, weight: 700, fill: ink }))
  }
  const lines = wrap(chart.problem ?? 'Deze grafiek kon niet worden getekend.', Math.floor(W / (bodySize * 0.55)))
  const startY = H / 2 - ((lines.length - 1) * bodySize * 1.5) / 2
  for (const [index, line] of lines.entries()) {
    parts.push(text(W / 2, startY + index * bodySize * 1.5, line, { size: bodySize, fill: muted, anchor: 'middle' }))
  }
  return parts.join('')
}

type TextOptions = {
  size: number
  fill: string
  weight?: number
  anchor?: 'start' | 'middle' | 'end'
  baseline?: 'middle' | 'auto'
  italic?: boolean
}

function text(x: number, y: number, value: string, options: TextOptions) {
  const anchor = options.anchor ? ` text-anchor="${options.anchor}"` : ''
  const weight = options.weight ? ` font-weight="${options.weight}"` : ''
  const baseline = options.baseline === 'middle' ? ' dominant-baseline="middle"' : ''
  const style = options.italic ? ' font-style="italic"' : ''
  return `<text x="${round(x)}" y="${round(y)}" font-size="${options.size}" fill="${options.fill}"${anchor}${weight}${baseline}${style}>${escapeText(value)}</text>`
}

type LegendItem = { label: string; color: string }

function layoutLegend(items: LegendItem[], maxWidth: number, size: number) {
  const swatch = Math.round(size * 1.1)
  const gap = 20
  const rows: { items: LegendItem[]; widths: number[]; width: number }[] = []
  for (const item of items) {
    const width = swatch + 6 + measure(item.label, size)
    const row = rows[rows.length - 1]
    if (!row || row.width + gap + width > maxWidth) rows.push({ items: [item], widths: [width], width })
    else {
      row.items.push(item)
      row.widths.push(width)
      row.width += gap + width
    }
  }
  return { rows, width: Math.max(0, ...rows.map((row) => row.width)), swatch, gap }
}

function legendSvg(
  legend: ReturnType<typeof layoutLegend>,
  x: number,
  y: number,
  size: number,
) {
  const rowHeight = Math.round(size * 1.9)
  const parts: string[] = []
  legend.rows.forEach((row, rowIndex) => {
    let cursor = x
    for (const [itemIndex, item] of row.items.entries()) {
      const top = y + rowIndex * rowHeight
      parts.push(`<rect x="${round(cursor)}" y="${round(top)}" width="${legend.swatch}" height="${legend.swatch}" rx="2" fill="${item.color}"/>`)
      parts.push(text(cursor + legend.swatch + 6, top + legend.swatch / 2, item.label, { size, fill: muted, baseline: 'middle' }))
      cursor += row.widths[itemIndex] + legend.gap
    }
  })
  return parts.join('')
}

function niceScale(min: number, max: number, count: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] }
  if (min === max) {
    if (min === 0) return { min: 0, max: 1, ticks: [0, 0.5, 1] }
    const padding = Math.abs(min) * 0.2
    min -= padding
    max += padding
  }
  const raw = (max - min) / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude
  const start = Math.floor(min / step) * step
  const end = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = start; value <= end + step / 2; value += step) ticks.push(Number(value.toFixed(10)))
  return { min: start, max: end, ticks }
}

function formatTick(value: number) {
  return Math.abs(value) >= 1000 ? whole.format(value) : decimals.format(value)
}

function measure(value: string, size: number) {
  return value.length * size * 0.55
}

function ellipsize(value: string, max: number) {
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

function wrap(value: string, max: number) {
  const words = value.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (line === '') line = word
    else if (line.length + word.length + 1 <= max) line += ` ${word}`
    else {
      lines.push(line)
      line = word
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function round(value: number) {
  return Math.round(value * 100) / 100
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}
