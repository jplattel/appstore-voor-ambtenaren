const numberFormat = new Intl.NumberFormat('nl-NL')

export function number(value: number) {
  return numberFormat.format(value)
}

export function bytes(value: number) {
  if (value < 1000) return `${number(Math.round(value))} B`
  const units = ['kB', 'MB', 'GB', 'TB']
  let size = value / 1000
  let unit = 0
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000
    unit += 1
  }
  const digits = size < 10 ? 1 : 0
  return `${new Intl.NumberFormat('nl-NL', { maximumFractionDigits: digits }).format(size)} ${units[unit]}`
}

export function duration(minutes: number) {
  if (minutes < 1) return '< 1 min'
  if (minutes < 60) return `${number(Math.round(minutes))} min`
  if (minutes < 60 * 24) {
    return `${new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 }).format(minutes / 60)} uur`
  }
  const days = minutes / (60 * 24)
  if (days < 60) {
    const text = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 }).format(days)
    return `${text} ${text === '1' ? 'dag' : 'dagen'}`
  }
  const months = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 }).format(days / 30)
  return `${months} ${months === '1' ? 'maand' : 'maanden'}`
}

export function percent(part: number, whole: number) {
  if (whole === 0) return '0%'
  return `${number(Math.round((part / whole) * 100))}%`
}

export function period(days: number, months: number) {
  if (months <= 1) return `${number(days)} ${days === 1 ? 'dag' : 'dagen'}`
  if (months < 24) return `${number(months)} mnd`
  return `${new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 }).format(months / 12)} jaar`
}

export function day(date: Date | null) {
  if (!date) return '–'
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium' }).format(date)
}
