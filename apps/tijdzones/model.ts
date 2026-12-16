export type City = {
  id: string
  name: string
  country: string
  timeZone: string
  lat: number | null
  lon: number | null
}

export type ZoneTime = {
  time: string
  seconds: string
  dateLabel: string
  dayKey: string
  offsetMinutes: number
  offsetLabel: string
}

export type Comparison = {
  difference: string
  dayShift: number
}

type StoredState = { selected: string[]; reference: string }

export const maxSelection = 12
export const localId = 'local'

const cityList: City[] = [
  { id: 'addis-abeba', name: 'Addis Abeba', country: 'Ethiopië', timeZone: 'Africa/Addis_Ababa', lat: 9.03, lon: 38.74 },
  { id: 'adelaide', name: 'Adelaide', country: 'Australië', timeZone: 'Australia/Adelaide', lat: -34.93, lon: 138.6 },
  { id: 'almaty', name: 'Almaty', country: 'Kazachstan', timeZone: 'Asia/Almaty', lat: 43.24, lon: 76.89 },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Nederland', timeZone: 'Europe/Amsterdam', lat: 52.37, lon: 4.9 },
  { id: 'athene', name: 'Athene', country: 'Griekenland', timeZone: 'Europe/Athens', lat: 37.98, lon: 23.73 },
  { id: 'auckland', name: 'Auckland', country: 'Nieuw-Zeeland', timeZone: 'Pacific/Auckland', lat: -36.85, lon: 174.76 },
  { id: 'bangkok', name: 'Bangkok', country: 'Thailand', timeZone: 'Asia/Bangkok', lat: 13.76, lon: 100.5 },
  { id: 'beijing', name: 'Beijing', country: 'China', timeZone: 'Asia/Shanghai', lat: 39.9, lon: 116.4 },
  { id: 'berlijn', name: 'Berlijn', country: 'Duitsland', timeZone: 'Europe/Berlin', lat: 52.52, lon: 13.41 },
  { id: 'bogota', name: 'Bogotá', country: 'Colombia', timeZone: 'America/Bogota', lat: 4.71, lon: -74.07 },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentinië', timeZone: 'America/Argentina/Buenos_Aires', lat: -34.6, lon: -58.38 },
  { id: 'cairo', name: 'Caïro', country: 'Egypte', timeZone: 'Africa/Cairo', lat: 30.04, lon: 31.24 },
  { id: 'casablanca', name: 'Casablanca', country: 'Marokko', timeZone: 'Africa/Casablanca', lat: 33.57, lon: -7.59 },
  { id: 'chicago', name: 'Chicago', country: 'Verenigde Staten', timeZone: 'America/Chicago', lat: 41.88, lon: -87.63 },
  { id: 'dakar', name: 'Dakar', country: 'Senegal', timeZone: 'Africa/Dakar', lat: 14.72, lon: -17.47 },
  { id: 'darwin', name: 'Darwin', country: 'Australië', timeZone: 'Australia/Darwin', lat: -12.46, lon: 130.84 },
  { id: 'delhi', name: 'Delhi', country: 'India', timeZone: 'Asia/Kolkata', lat: 28.61, lon: 77.21 },
  { id: 'denver', name: 'Denver', country: 'Verenigde Staten', timeZone: 'America/Denver', lat: 39.74, lon: -104.99 },
  { id: 'dhaka', name: 'Dhaka', country: 'Bangladesh', timeZone: 'Asia/Dhaka', lat: 23.81, lon: 90.41 },
  { id: 'dubai', name: 'Dubai', country: 'Verenigde Arabische Emiraten', timeZone: 'Asia/Dubai', lat: 25.2, lon: 55.27 },
  { id: 'dublin', name: 'Dublin', country: 'Ierland', timeZone: 'Europe/Dublin', lat: 53.35, lon: -6.26 },
  { id: 'helsinki', name: 'Helsinki', country: 'Finland', timeZone: 'Europe/Helsinki', lat: 60.17, lon: 24.94 },
  { id: 'honolulu', name: 'Honolulu', country: 'Verenigde Staten', timeZone: 'Pacific/Honolulu', lat: 21.31, lon: -157.86 },
  { id: 'hongkong', name: 'Hongkong', country: 'Hongkong', timeZone: 'Asia/Hong_Kong', lat: 22.32, lon: 114.17 },
  { id: 'istanbul', name: 'Istanbul', country: 'Turkije', timeZone: 'Europe/Istanbul', lat: 41.01, lon: 28.98 },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesië', timeZone: 'Asia/Jakarta', lat: -6.21, lon: 106.85 },
  { id: 'johannesburg', name: 'Johannesburg', country: 'Zuid-Afrika', timeZone: 'Africa/Johannesburg', lat: -26.2, lon: 28.05 },
  { id: 'karachi', name: 'Karachi', country: 'Pakistan', timeZone: 'Asia/Karachi', lat: 24.86, lon: 67.01 },
  { id: 'kathmandu', name: 'Kathmandu', country: 'Nepal', timeZone: 'Asia/Kathmandu', lat: 27.72, lon: 85.32 },
  { id: 'kopenhagen', name: 'Kopenhagen', country: 'Denemarken', timeZone: 'Europe/Copenhagen', lat: 55.68, lon: 12.57 },
  { id: 'kyiv', name: 'Kyiv', country: 'Oekraïne', timeZone: 'Europe/Kyiv', lat: 50.45, lon: 30.52 },
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', timeZone: 'Africa/Lagos', lat: 6.52, lon: 3.38 },
  { id: 'lima', name: 'Lima', country: 'Peru', timeZone: 'America/Lima', lat: -12.05, lon: -77.04 },
  { id: 'lissabon', name: 'Lissabon', country: 'Portugal', timeZone: 'Europe/Lisbon', lat: 38.72, lon: -9.14 },
  { id: 'londen', name: 'Londen', country: 'Verenigd Koninkrijk', timeZone: 'Europe/London', lat: 51.51, lon: -0.13 },
  { id: 'los-angeles', name: 'Los Angeles', country: 'Verenigde Staten', timeZone: 'America/Los_Angeles', lat: 34.05, lon: -118.24 },
  { id: 'madrid', name: 'Madrid', country: 'Spanje', timeZone: 'Europe/Madrid', lat: 40.42, lon: -3.7 },
  { id: 'manila', name: 'Manila', country: 'Filipijnen', timeZone: 'Asia/Manila', lat: 14.6, lon: 120.98 },
  { id: 'mexico-stad', name: 'Mexico-Stad', country: 'Mexico', timeZone: 'America/Mexico_City', lat: 19.43, lon: -99.13 },
  { id: 'mumbai', name: 'Mumbai', country: 'India', timeZone: 'Asia/Kolkata', lat: 19.08, lon: 72.88 },
  { id: 'nairobi', name: 'Nairobi', country: 'Kenia', timeZone: 'Africa/Nairobi', lat: -1.29, lon: 36.82 },
  { id: 'new-york', name: 'New York', country: 'Verenigde Staten', timeZone: 'America/New_York', lat: 40.71, lon: -74.01 },
  { id: 'nuuk', name: 'Nuuk', country: 'Groenland', timeZone: 'America/Nuuk', lat: 64.18, lon: -51.72 },
  { id: 'pago-pago', name: 'Pago Pago', country: 'Amerikaans-Samoa', timeZone: 'Pacific/Pago_Pago', lat: -14.28, lon: -170.7 },
  { id: 'parijs', name: 'Parijs', country: 'Frankrijk', timeZone: 'Europe/Paris', lat: 48.86, lon: 2.35 },
  { id: 'perth', name: 'Perth', country: 'Australië', timeZone: 'Australia/Perth', lat: -31.95, lon: 115.86 },
  { id: 'reykjavik', name: 'Reykjavik', country: 'IJsland', timeZone: 'Atlantic/Reykjavik', lat: 64.15, lon: -21.94 },
  { id: 'rome', name: 'Rome', country: 'Italië', timeZone: 'Europe/Rome', lat: 41.9, lon: 12.5 },
  { id: 'santiago', name: 'Santiago', country: 'Chili', timeZone: 'America/Santiago', lat: -33.45, lon: -70.67 },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazilië', timeZone: 'America/Sao_Paulo', lat: -23.55, lon: -46.63 },
  { id: 'seoul', name: 'Seoel', country: 'Zuid-Korea', timeZone: 'Asia/Seoul', lat: 37.57, lon: 126.98 },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', timeZone: 'Asia/Singapore', lat: 1.35, lon: 103.82 },
  { id: 'st-johns', name: "St. John's", country: 'Canada', timeZone: 'America/St_Johns', lat: 47.56, lon: -52.71 },
  { id: 'sydney', name: 'Sydney', country: 'Australië', timeZone: 'Australia/Sydney', lat: -33.87, lon: 151.21 },
  { id: 'teheran', name: 'Teheran', country: 'Iran', timeZone: 'Asia/Tehran', lat: 35.69, lon: 51.39 },
  { id: 'tokio', name: 'Tokio', country: 'Japan', timeZone: 'Asia/Tokyo', lat: 35.68, lon: 139.69 },
  { id: 'toronto', name: 'Toronto', country: 'Canada', timeZone: 'America/Toronto', lat: 43.65, lon: -79.38 },
  { id: 'vladivostok', name: 'Vladivostok', country: 'Rusland', timeZone: 'Asia/Vladivostok', lat: 43.12, lon: 131.89 },
]

export const cities = [...cityList].sort((a, b) => a.name.localeCompare(b.name, 'nl'))
export const cityById = new Map(cities.map((city) => [city.id, city]))
export const defaultOrder = ['londen', 'new-york', 'tokio', 'sydney', 'amsterdam']

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function localCity(timeZone: string): City {
  return {
    id: localId,
    name: 'Hier',
    country: timeZone.replace(/_/g, ' '),
    timeZone,
    lat: null,
    lon: null,
  }
}

export function defaultSelection(timeZone: string): string[] {
  const preferred = defaultOrder.filter((id) => {
    const city = cityById.get(id)
    return city && city.timeZone !== timeZone
  })
  const pool = preferred.length >= 4 ? preferred : cities.map((city) => city.id).filter((id) => cityById.get(id)?.timeZone !== timeZone)
  return pool.slice(0, 4)
}

export function parseStoredState(raw: string | null, timeZone: string): StoredState {
  const fallback: StoredState = { selected: defaultSelection(timeZone), reference: localId }
  if (!raw) return fallback
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !Array.isArray(parsed.selected)) return fallback
    const selected: string[] = []
    for (const value of parsed.selected) {
      if (typeof value !== 'string' || !cityById.has(value) || selected.includes(value)) continue
      selected.push(value)
      if (selected.length >= maxSelection) break
    }
    const wanted = typeof parsed.reference === 'string' ? parsed.reference : localId
    const reference = wanted === localId || selected.includes(wanted) ? wanted : localId
    return { selected, reference }
  } catch {
    return fallback
  }
}

export function formatZoneTime(date: Date, timeZone: string): ZoneTime {
  const parts = partsFormatter(timeZone).formatToParts(date)
  const values: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value
  }
  const year = Number(values.year)
  const month = Number(values.month)
  const day = Number(values.day)
  const hourNumber = Number(values.hour) % 24
  const minute = values.minute ?? '00'
  const second = values.second ?? '00'
  const hour = pad(hourNumber)
  const wholeSecond = Math.floor(date.getTime() / 1000) * 1000
  const asUtc = Date.UTC(year, month - 1, day, hourNumber, Number(minute), Number(second))
  const offsetMinutes = Math.round((asUtc - wholeSecond) / 60000)

  return {
    time: `${hour}:${minute}`,
    seconds: second,
    dateLabel: dateLabel(year, month, day),
    dayKey: `${year}-${pad(month)}-${pad(day)}`,
    offsetMinutes,
    offsetLabel: formatOffset(offsetMinutes),
  }
}

export function compareTimes(city: ZoneTime, reference: ZoneTime): Comparison {
  return {
    difference: formatDifference(city.offsetMinutes - reference.offsetMinutes),
    dayShift: dayDifference(city.dayKey, reference.dayKey),
  }
}

export function formatOffset(minutes: number): string {
  if (minutes === 0) return 'UTC'
  const sign = minutes > 0 ? '+' : '−'
  const absolute = Math.abs(minutes)
  const hours = Math.floor(absolute / 60)
  const rest = absolute % 60
  return `UTC${sign}${hours}${rest ? `:${pad(rest)}` : ''}`
}

export function formatDifference(minutes: number): string {
  if (minutes === 0) return 'Zelfde tijd'
  const absolute = Math.abs(minutes)
  const hours = Math.floor(absolute / 60)
  const rest = absolute % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} uur`)
  if (rest > 0) parts.push(`${rest} ${rest === 1 ? 'minuut' : 'minuten'}`)
  return `${parts.join(' ')} ${minutes > 0 ? 'voor' : 'achter'}`
}

export function dayShiftLabel(shift: number): string {
  if (shift === 1) return 'morgen'
  if (shift === -1) return 'gisteren'
  if (shift > 1) return `+${shift} dagen`
  if (shift < -1) return `−${Math.abs(shift)} dagen`
  return ''
}

const partsCache = new Map<string, Intl.DateTimeFormat>()
const weekdays = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
const months = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

function partsFormatter(timeZone: string) {
  let formatter = partsCache.get(timeZone)
  if (!formatter) {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }
    formatter = makeFormatter(timeZone, options)
    partsCache.set(timeZone, formatter)
  }
  return formatter
}

function dateLabel(year: number, month: number, day: number) {
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  return `${weekday} ${day} ${months[month - 1]}`
}

function makeFormatter(timeZone: string, options: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat('nl-NL', { ...options, timeZone })
  } catch {
    return new Intl.DateTimeFormat('nl-NL', { ...options, timeZone: 'UTC' })
  }
}

function dayDifference(cityKey: string, referenceKey: string) {
  return Math.round((dayNumber(cityKey) - dayNumber(referenceKey)) / 86_400_000)
}

function dayNumber(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
