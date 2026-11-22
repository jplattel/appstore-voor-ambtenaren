export function formatCellValue(raw: string, type: string | null, format: string, date1904 = false) {
  if (raw === '') return ''
  if (type === 'b') return raw === '1' ? 'WAAR' : 'ONWAAR'
  if (type === 'e' || type === 'str') return raw
  if (type === 'd') return formatIso(raw)
  const number = Number(raw)
  if (!Number.isFinite(number)) return raw
  if (isPercent(format)) return formatPercent(number, format)
  if (isDate(format)) return formatExcelDate(number, format, date1904)
  return formatNumber(number, format)
}

export function builtinFormat(id: number) {
  return builtin[id] ?? ''
}

const builtin: Record<number, string> = {
  9: '0%',
  10: '0.00%',
  14: 'dd-mm-yyyy',
  15: 'dd-mmm-yy',
  16: 'dd-mmm',
  17: 'mmm-yy',
  18: 'h:mm',
  19: 'h:mm:ss',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'dd-mm-yyyy h:mm',
  45: 'mm:ss',
  46: 'h:mm:ss',
  47: 'mm:ss',
}

function formatNumber(number: number, format: string) {
  const digits = fractionDigits(format)
  const grouped = /#,##0|#\.##0/.test(format)
  const body = new Intl.NumberFormat('nl-NL', {
    useGrouping: digits === null ? false : grouped,
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: digits ?? 10,
  }).format(number)
  return `${currencyPrefix(format)}${body}`
}

function formatPercent(number: number, format: string) {
  const digits = fractionDigits(visible(format).replaceAll('%', '')) ?? 0
  return new Intl.NumberFormat('nl-NL', {
    style: 'percent',
    useGrouping: false,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(number)
}

function formatExcelDate(serial: number, format: string, date1904: boolean) {
  const date = excelDate(serial, date1904)
  const shape = dateShape(format)
  const parts = []
  if (shape.date) {
    parts.push(`${pad(date.getUTCDate())}-${pad(date.getUTCMonth() + 1)}-${date.getUTCFullYear()}`)
  }
  if (shape.time) parts.push(`${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`)
  return parts.join(' ')
}

function formatIso(raw: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(raw.trim())
  if (!match) return raw
  const date = `${match[3]}-${match[2]}-${match[1]}`
  return match[4] ? `${date} ${match[4]}:${match[5]}` : date
}

function excelDate(serial: number, date1904: boolean) {
  const whole = Math.trunc(serial)
  const fraction = Math.abs(serial - whole)
  const days = !date1904 && whole > 0 && whole < 60 ? whole + 1 : whole
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  return new Date(epoch + days * 86400000 + Math.round(fraction * 86400000))
}

function isPercent(format: string) {
  return visible(format).includes('%')
}

function isDate(format: string) {
  if (isPercent(format)) return false
  const shape = dateShape(format)
  return shape.date || shape.time
}

function dateShape(format: string) {
  const code = visible(format).toLowerCase()
  if (!code || code === 'general') return { date: false, time: false }
  const time = /[hs]/.test(code)
  const date = /[dy]/.test(code) || /m{3,}/.test(code) || /m+\s*\/|\/\s*m+/.test(code) || /m+\s*-|-\s*m+/.test(code) || (!time && /m/.test(code))
  return { date, time }
}

function fractionDigits(format: string) {
  const code = visible(format).split(';')[0] ?? ''
  if (!code || /^general$/i.test(code.trim())) return null
  const match = /[.](0+)/.exec(code)
  if (match) return match[1].length
  if (code.includes('0')) return 0
  return null
}

function currencyPrefix(format: string) {
  if (format.includes('€')) return '€ '
  if (format.includes('$')) return '$ '
  return ''
}

function visible(format: string) {
  return format.replace(/\[[^\]]*]/g, '').replace(/"[^"]*"/g, '').replace(/\\./g, '')
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}
