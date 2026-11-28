import { svgToPng } from '@shared/_components'
import { bytes, day, duration, number, percent, period } from './format'
import type { Bucket, Ranked, Stats } from './stats'

/**
 * Het verslag dat de app aan PDF bewerken kan geven. Het scherm toont de cijfers
 * als losse panelen; op papier past dat niet, dus hier staat dezelfde inhoud in
 * één A4: eerst de kerncijfers, dan de tijdlijn, de grootste afzenders en
 * domeinen, en de woorden die terugkomen.
 *
 * Getekend als SVG en daarna als PNG, net als bij Grafieken uit Excel: één
 * pagina van 1240 bij 1754, de verhouding van A4. PDF bewerken zet die op een
 * pagina, zodat de cijfers zonder spreadsheet of browser in een verslag passen.
 */

const width = 1240
const height = 1754
const margin = 76
const inner = width - margin * 2

const font =
  "'Rijksoverheid Sans','RijksoverheidSans','RO Sans',system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"
const ink = '#1c1917'
const muted = '#57534e'
const line = '#e7e5e4'
const accent = '#3f66e6'
const accentSoft = '#dbe3fb'
const tile = '#f7f7f6'

export type ReportMeta = {
  /* De namen van de mbox-bestanden, zodat op papier staat waar de cijfers uit
     komen. */
  names: string[]
  /* Staat er een filter aan, dan noemt het verslag dat: anders lijkt het of de
     hele mailbox is geteld. */
  filterNote: string | null
}

export function reportSvg(stats: Stats, meta: ReportMeta): string {
  const parts: string[] = []
  let y = margin

  parts.push(text(margin, y + 34, 'Mbox-statistieken', { size: 38, weight: 700, fill: ink }))
  y += 52
  parts.push(text(margin, y + 18, subtitle(stats, meta), { size: 16, fill: muted }))
  y += 44

  /* De acht kerncijfers in twee rijen van vier. */
  const tiles = [
    { value: number(stats.count), label: 'berichten', hint: `${number(stats.activeDays)} actieve dagen` },
    { value: number(stats.senderCount), label: 'afzenders', hint: `${number(stats.domainCount)} domeinen` },
    { value: number(stats.recipientCount), label: 'ontvangers', hint: 'in aan en cc' },
    {
      value: number(stats.attachmentCount),
      label: 'bijlagen',
      hint: stats.attachmentCount > 0 ? bytes(stats.attachmentBytes) : 'geen bijlagen',
    },
    {
      value: bytes(stats.bytes),
      label: 'totale grootte',
      hint: `gemiddeld ${bytes(stats.bytes / Math.max(1, stats.count))}`,
    },
    {
      value: period(stats.spanDays, stats.monthSpan),
      label: 'periode',
      hint: stats.first && stats.last ? `${day(stats.first)} – ${day(stats.last)}` : undefined,
    },
    {
      value: stats.medianResponse !== null ? duration(stats.medianResponse) : '–',
      label: 'mediane reactietijd',
      hint: 'binnen dit archief',
    },
    {
      value: number(stats.replyCount),
      label: 'antwoorden',
      hint: `${percent(stats.replyCount, stats.count)} van de berichten`,
    },
  ]

  const columns = 4
  const gap = 14
  const tileWidth = (inner - gap * (columns - 1)) / columns
  const tileHeight = 104
  tiles.forEach((item, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = margin + column * (tileWidth + gap)
    const top = y + row * (tileHeight + gap)
    parts.push(
      `<rect x="${round(x)}" y="${round(top)}" width="${round(tileWidth)}" height="${tileHeight}" rx="8" fill="${tile}"/>`,
    )
    parts.push(text(x + 14, top + 42, item.value, { size: 26, weight: 700, fill: ink }))
    parts.push(text(x + 14, top + 66, item.label, { size: 14, fill: muted }))
    if (item.hint) parts.push(text(x + 14, top + 87, item.hint, { size: 12, fill: muted }))
  })
  y += tileHeight * 2 + gap + 30

  if (stats.ownKnown) {
    parts.push(
      text(
        margin,
        y,
        `Met je eigen adres erbij: ${number(stats.sent)} verstuurd, ${number(stats.received)} ontvangen.`,
        { size: 13, fill: muted },
      ),
    )
    y += 26
  }

  /* De tijdlijn. Dezelfde keuze als op het scherm: per maand, tenzij het
     archief langer dan drie jaar beslaat. */
  const monthly = stats.monthSpan <= 36
  const timeline = monthly ? stats.monthBuckets : stats.yearBuckets
  if (timeline.length > 0) {
    parts.push(
      text(margin, y + 18, monthly ? 'Berichten per maand' : 'Berichten per jaar', {
        size: 20,
        weight: 700,
        fill: ink,
      }),
    )
    y += 34
    y = barChart(parts, timeline, margin, y, inner, 190)
    y += 18
  }

  if (stats.busiest) {
    parts.push(
      text(margin, y + 10, `Drukste dag: ${stats.busiest.label} met ${number(stats.busiest.count)} berichten.`, {
        size: 13,
        fill: muted,
      }),
    )
    y += 30
  }

  /* Twee ranglijsten naast elkaar; dezelfde volgorde als op het scherm. */
  const half = (inner - 28) / 2
  const leftTop = y
  parts.push(text(margin, y + 18, 'Afzenders', { size: 20, weight: 700, fill: ink }))
  parts.push(text(margin + half + 28, y + 18, 'Domeinen', { size: 20, weight: 700, fill: ink }))
  const leftHeight = rankList(parts, stats.topSenders, margin, y + 34, half)
  const rightHeight = rankList(parts, stats.topDomains, margin + half + 28, y + 34, half)
  y = leftTop + 34 + Math.max(leftHeight, rightHeight) + 26

  /* De woorden als losse blokjes, zodat ze op papier ook zonder muis te lezen
     zijn. Twaalf is genoeg voor één regel of twee. */
  const words = stats.words.slice(0, 12)
  if (words.length > 0) {
    parts.push(text(margin, y + 18, 'Waarover', { size: 20, weight: 700, fill: ink }))
    y += 34
    let x = margin
    for (const word of words) {
      const label = `${word.word} (${number(word.count)})`
      const boxWidth = measure(label, 13) + 20
      if (x + boxWidth > margin + inner) {
        x = margin
        y += 32
      }
      parts.push(
        `<rect x="${round(x)}" y="${round(y)}" width="${round(boxWidth)}" height="24" rx="12" fill="${accentSoft}"/>`,
      )
      parts.push(text(x + 10, y + 16, label, { size: 13, fill: ink }))
      x += boxWidth + 8
    }
    y += 40
  }

  /* Nog een paar naast elkaar: wie het meeste ontvangt, en waar de bijlagen
     uit bestaan. Samen met de afzenders hierboven is dat de hele deelnemers-
     lijst van het archief. */
  const secondTop = y
  parts.push(text(margin, y + 18, 'Ontvangers', { size: 20, weight: 700, fill: ink }))
  parts.push(text(margin + half + 28, y + 18, 'Bijlagen', { size: 20, weight: 700, fill: ink }))
  const recipientHeight = rankList(parts, stats.topRecipients, margin, y + 34, half)
  const attachmentHeight = rankList(
    parts,
    stats.attachmentGroups.map((group) => ({
      key: group.label,
      label: group.label,
      sub: bytes(group.bytes),
      count: group.count,
    })),
    margin + half + 28,
    y + 34,
    half,
  )
  y = secondTop + 34 + Math.max(recipientHeight, attachmentHeight) + 26

  /* Onderaan wat je moet weten om het verslag te kunnen plaatsen. */
  const footerTop = height - margin - 34
  parts.push(
    `<line x1="${margin}" y1="${footerTop - 18}" x2="${width - margin}" y2="${footerTop - 18}" stroke="${line}" stroke-width="1"/>`,
  )
  parts.push(
    text(
      margin,
      footerTop + 2,
      'Gemaakt met Mbox-statistieken uit de Appstore voor Ambtenaren. Berekend op dit apparaat; er is niets verstuurd.',
      { size: 12, fill: muted },
    ),
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${font}"><rect width="${width}" height="${height}" fill="#ffffff"/>${parts.join('')}</svg>`
}

/** Het verslag als PNG, klaar om aan PDF bewerken te geven. */
export function reportPng(stats: Stats, meta: ReportMeta): Promise<Blob> {
  return svgToPng(reportSvg(stats, meta), width, height, 2)
}

function subtitle(stats: Stats, meta: ReportMeta) {
  const files = meta.names.join(', ')
  const span = stats.first && stats.last ? `${day(stats.first)} tot ${day(stats.last)}` : 'geen leesbare datums'
  const filter = meta.filterNote ? ` · ${meta.filterNote}` : ''
  return [files, `${number(stats.count)} berichten`, span].filter(Boolean).join(' · ') + filter
}

/* Een staafdiagram van boven naar beneden, met het aantal boven de hoogste
   staven. Dezelfde vorm als op het scherm, zodat het verslag herkenbaar is. */
function barChart(
  parts: string[],
  bars: Bucket[],
  x: number,
  top: number,
  plotWidth: number,
  plotHeight: number,
) {
  const max = Math.max(1, ...bars.map((bar) => bar.count))
  const labelSize = 11
  const valueSize = 10
  const step = plotWidth / Math.max(1, bars.length)
  const barWidth = Math.max(2, Math.min(34, step * 0.66))
  const labelEvery = Math.max(1, Math.ceil(bars.length / 14))
  const baseline = top + plotHeight

  parts.push(
    `<line x1="${round(x)}" y1="${round(baseline)}" x2="${round(x + plotWidth)}" y2="${round(baseline)}" stroke="${line}" stroke-width="1"/>`,
  )
  /* Een lichte lijn bovenaan met het hoogste getal ernaast: zo leest de hoogte
     van de staven als een as, ook zonder rasterlijnen. */
  parts.push(
    `<line x1="${round(x)}" y1="${round(top)}" x2="${round(x + plotWidth)}" y2="${round(top)}" stroke="${line}" stroke-width="1"/>`,
  )
  parts.push(text(x - 8, top + 4, number(max), { size: valueSize, fill: muted, anchor: 'end' }))

  bars.forEach((bar, index) => {
    const centre = x + step * (index + 0.5)
    const barHeight = bar.count === 0 ? 0 : Math.max(2, (bar.count / max) * (plotHeight - 22))
    if (barHeight > 0) {
      parts.push(
        `<rect x="${round(centre - barWidth / 2)}" y="${round(baseline - barHeight)}" width="${round(barWidth)}" height="${round(barHeight)}" rx="3" fill="${accent}"/>`,
      )
      /* Het getal past alleen boven een brede staaf; anders liever geen cijfer
         dan een cijfer dat in de buurman hangt. */
      if (barWidth >= 14) {
        parts.push(
          text(centre, baseline - barHeight - 6, number(bar.count), {
            size: valueSize,
            fill: muted,
            anchor: 'middle',
          }),
        )
      }
    }
    if (index % labelEvery === 0) {
      parts.push(text(centre, baseline + 16, bar.label, { size: labelSize, fill: muted, anchor: 'middle' }))
    }
  })

  return baseline + 26
}

/* Een ranglijst met een balkje achter de naam, op schaal van de nummer één. */
function rankList(parts: string[], items: Ranked[], x: number, top: number, plotWidth: number) {
  if (items.length === 0) {
    parts.push(text(x, top + 16, 'Geen gegevens in deze selectie.', { size: 13, fill: muted }))
    return 26
  }
  const shown = items.slice(0, 8)
  const max = Math.max(1, ...shown.map((item) => item.count))
  const rowHeight = 30
  shown.forEach((item, index) => {
    const y = top + index * rowHeight
    const barWidth = (item.count / max) * (plotWidth - 70)
    parts.push(
      `<rect x="${round(x)}" y="${round(y)}" width="${round(plotWidth)}" height="${round(rowHeight - 6)}" rx="4" fill="${tile}"/>`,
    )
    parts.push(
      `<rect x="${round(x)}" y="${round(y)}" width="${round(Math.max(2, barWidth))}" height="${round(rowHeight - 6)}" rx="4" fill="${accentSoft}"/>`,
    )
    /* De tweede regel van een rij is een adres of een grootte; die zegt op
       papier meer dan de kale naam. */
    const line = item.sub && item.sub !== item.label ? `${item.label} · ${item.sub}` : item.label
    parts.push(
      text(x + 10, y + 17, ellipsize(line, Math.floor((plotWidth - 90) / 7.4)), { size: 13, fill: ink }),
    )
    parts.push(text(x + plotWidth - 10, y + 17, number(item.count), { size: 13, weight: 700, fill: ink, anchor: 'end' }))
  })
  return shown.length * rowHeight
}

type TextOptions = {
  size: number
  fill: string
  weight?: number
  anchor?: 'start' | 'middle' | 'end'
}

function text(x: number, y: number, value: string, options: TextOptions) {
  const anchor = options.anchor ? ` text-anchor="${options.anchor}"` : ''
  const weight = options.weight ? ` font-weight="${options.weight}"` : ''
  return `<text x="${round(x)}" y="${round(y)}" font-size="${options.size}" fill="${options.fill}"${anchor}${weight}>${escapeText(value)}</text>`
}

/* De breedte van een tekst, ruim geschat. De SVG tekent de letters zelf; dit is
   alleen om te weten of iets naast elkaar past. */
function measure(value: string, size: number) {
  return value.length * size * 0.56
}

function ellipsize(value: string, max: number) {
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function round(value: number) {
  return Math.round(value * 100) / 100
}
