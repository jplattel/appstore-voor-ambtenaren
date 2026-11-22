import type { Bucket, Ranked, WordCount } from './stats'
import { number } from './format'

type BarChartProps = {
  bars: Bucket[]
  unit: string
  label: string
  labelEvery?: number
}

/**
 * Staafdiagram van boven naar beneden, met het aantal boven de staaf. Het
 * hoogste getal bepaalt de schaal. De titel van elke staaf noemt het volledige
 * label, zodat de waarde ook zonder muis te vinden is.
 */
export function BarChart({ bars, unit, label, labelEvery = 1 }: BarChartProps) {
  const max = Math.max(1, ...bars.map((bar) => bar.count))
  return (
    <div class={`bars${bars.length > 20 ? ' dense' : ''}`} role="img" aria-label={label}>
      {bars.map((bar, index) => {
        const height = bar.count === 0 ? 0 : Math.max(3, (bar.count / max) * 100)
        return (
          <div
            class="bar-col"
            key={bar.key}
            title={`${bar.label}: ${number(bar.count)} ${unit}`}
          >
            {bar.count > 0 ? <span class="bar-value">{number(bar.count)}</span> : null}
            <div class="bar-track">
              <div class="bar-fill" style={{ height: `${height}%` }} />
            </div>
            <span class="bar-label">{index % labelEvery === 0 ? bar.label : '\u00a0'}</span>
          </div>
        )
      })}
    </div>
  )
}

type RankListProps = {
  items: Ranked[]
  unit: string
  empty: string
  compact?: boolean
}

/** Een ranglijst met een balkje achter elk aantal, op schaal van de nummer één. */
export function RankList({ items, unit, empty, compact }: RankListProps) {
  if (items.length === 0) return <p class="meta">{empty}</p>
  const max = Math.max(1, ...items.map((item) => item.count))
  return (
    <ol class={`rank${compact ? ' compact' : ''}`}>
      {items.map((item) => (
        <li class="rank-row" key={item.key}>
          <span class="rank-text">
            <span class="rank-label">{item.label}</span>
            {item.sub !== '' && item.sub !== item.label ? <span class="rank-sub">{item.sub}</span> : null}
          </span>
          <span class="rank-value" title={`${number(item.count)} ${unit}`}>
            {number(item.count)}
          </span>
          <span class="rank-track" aria-hidden="true">
            <span class="rank-fill" style={{ width: `${(item.count / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  )
}

export function WordList({ words, empty }: { words: WordCount[]; empty: string }) {
  if (words.length === 0) return <p class="meta">{empty}</p>
  const max = Math.max(1, ...words.map((word) => word.count))
  return (
    <ol class="words">
      {words.map((word) => (
        <li class="word-row" key={word.word}>
          <span class="word-label">{word.word}</span>
          <span class="word-track" aria-hidden="true">
            <span class="word-fill" style={{ width: `${(word.count / max) * 100}%` }} />
          </span>
          <span class="word-value">{number(word.count)}</span>
        </li>
      ))}
    </ol>
  )
}
