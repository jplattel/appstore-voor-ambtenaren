import { Sidebar, SidebarSection, Status, type Notice } from '@shared/_components'
import { useEffect, useState } from 'preact/hooks'
import { TimezoneMap, type MapPlace } from './Map'
import {
  cities,
  cityById,
  compareTimes,
  dayShiftLabel,
  defaultSelection,
  formatZoneTime,
  localCity,
  localId,
  localTimeZone,
  maxSelection,
  parseStoredState,
  type City,
  type ZoneTime,
} from './model'
import './tijdzones.css'

const storageKey = 'tijdzones-v1'

type CardEntry = {
  city: City
  time: ZoneTime
  number: number | null
  isReference: boolean
  difference: string
  dayShift: number
}

export function App() {
  const [localZone] = useState(localTimeZone)
  const [stored] = useState(() => loadState(localZone))
  const [selected, setSelected] = useState<string[]>(stored.selected)
  const [reference, setReference] = useState(stored.reference)
  const [now, setNow] = useState(() => new Date())
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ selected, reference }))
    } catch {
      /* Zonder opslag werkt de app ook; de selectie is dan na het sluiten weg. */
    }
  }, [selected, reference])

  const local = localCity(localZone)
  const selectedCities = selected
    .map((id) => cityById.get(id))
    .filter((city): city is City => Boolean(city))
  const localTime = formatZoneTime(now, localZone)
  const referenceCity = reference === localId ? local : selectedCities.find((city) => city.id === reference) ?? local
  const referenceTime = reference === localId ? localTime : formatZoneTime(now, referenceCity.timeZone)

  const localEntry: CardEntry = {
    city: local,
    time: localTime,
    number: null,
    isReference: reference === localId,
    ...compareTimes(localTime, referenceTime),
  }
  const cityEntries: CardEntry[] = selectedCities.map((city, index) => {
    const time = formatZoneTime(now, city.timeZone)
    return {
      city,
      time,
      number: index + 1,
      isReference: city.id === reference,
      ...compareTimes(time, referenceTime),
    }
  })
  const mapPlaces: MapPlace[] = cityEntries.map((entry) => ({
    city: entry.city,
    time: entry.time,
    number: entry.number ?? 0,
    isReference: entry.isReference,
  }))

  const needle = normalize(query)
  const available = cities.filter((city) => {
    if (selected.includes(city.id)) return false
    if (!needle) return true
    return normalize(`${city.name} ${city.country} ${city.timeZone}`).includes(needle)
  })
  const referenceName = reference === localId ? 'Hier' : referenceCity.name
  const placeCount = selectedCities.length + 1

  function addCity(id: string) {
    if (selected.includes(id)) return
    if (selected.length >= maxSelection) {
      setNotice({
        kind: 'warning',
        text: `Je kunt maximaal ${maxSelection} steden tegelijk vergelijken. Verwijder eerst een stad.`,
      })
      return
    }
    setSelected((current) => [...current, id])
    setQuery('')
    setNotice(null)
  }

  function removeCity(id: string) {
    setSelected((current) => current.filter((value) => value !== id))
    setReference((current) => (current === id ? localId : current))
    setNotice(null)
  }

  function chooseReference(id: string) {
    setReference(id)
    setNotice(null)
  }

  function restoreDefaults() {
    setSelected(defaultSelection(localZone))
    setReference(localId)
    setQuery('')
    setNotice({ kind: 'info', text: 'De standaardselectie staat weer op de kaart.' })
  }

  function clearCities() {
    setSelected([])
    setReference(localId)
    setQuery('')
    setNotice({ kind: 'info', text: 'Alle steden zijn van de kaart gehaald. Alleen Hier blijft staan.' })
  }

  return (
    <div class="sidebar-layout">
      <div class="sidebar-main tz-app">
        <Status notice={notice} />

        <section class="panel tz-board" aria-label="Wereldkaart en tijdzones">
          <header class="tz-head">
            <div>
              <h2>Wereldklok</h2>
              <p class="meta">
                {placeCount} {placeCount === 1 ? 'plek' : 'plekken'} · referentie: {referenceName}
              </p>
            </div>
            <label class="tz-ref-field">
              <span>Vergelijk met</span>
              <select
                value={reference}
                onChange={(event) => chooseReference(event.currentTarget.value)}
              >
                <option value={localId}>Hier — {localZone}</option>
                {selectedCities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}
                  </option>
                ))}
              </select>
            </label>
          </header>

          <TimezoneMap places={mapPlaces} onPick={chooseReference} />

          <p class="meta tz-map-hint">
            Elke verticale strook is een uur. De genummerde spelden horen bij de kaarten eronder. Klik op een
            speld om die stad als referentie te kiezen.
          </p>
        </section>

        <section class="tz-cards" aria-label="Tijden per plek">
          <TimeCard entry={localEntry} />
          {cityEntries.map((entry) => (
            <TimeCard key={entry.city.id} entry={entry} onRemove={() => removeCity(entry.city.id)} />
          ))}
        </section>
      </div>

      <Sidebar title="Tijdzones" description="Kies steden en vergelijk ze met elkaar.">
        <SidebarSection title="Stad toevoegen">
          <label class="field tz-search">
            Zoek een stad
            <input
              type="text"
              value={query}
              placeholder="Bijv. Tokio of Brazilië"
              autocomplete="off"
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <p class="meta">
            {selected.length} van {maxSelection} geselecteerd. Klik op een stad om hem toe te voegen.
          </p>
          {available.length === 0 ? (
            <p class="meta tz-empty">Geen steden gevonden die nog niet op de kaart staan.</p>
          ) : (
            <ul class="tz-city-list">
              {available.map((city) => (
                <li key={city.id}>
                  <button
                    type="button"
                    class="tz-city-add"
                    onClick={() => addCity(city.id)}
                    aria-label={`Voeg ${city.name} toe`}
                  >
                    <span>
                      <strong>{city.name}</strong>
                      <small>
                        {city.country} · {city.timeZone.replace(/_/g, ' ')}
                      </small>
                    </span>
                    <span class="tz-city-plus" aria-hidden="true">
                      +
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SidebarSection>

        <SidebarSection title="Selectie">
          <div class="actions">
            <button type="button" class="secondary" onClick={restoreDefaults}>
              Standaardselectie
            </button>
            <button type="button" class="secondary" onClick={clearCities} disabled={selected.length === 0}>
              Alles wissen
            </button>
          </div>
          <p class="meta">
            De selectie en je referentie blijven op dit apparaat bewaard. De tijden komen uit de
            tijdzonegegevens van je browser, dus zomertijd klopt automatisch.
          </p>
        </SidebarSection>

        <SidebarSection title="Zo lees je de kaart">
          <p class="meta">
            De balk boven de kaart loopt van UTC−12 links tot UTC+12 rechts. Landen met een halve of
            afwijkende zone, zoals India en Nepal, zie je aan hun offset op de kaart eronder.
          </p>
          <p class="meta">
            Bij een kaart staat bijvoorbeeld “6 uur voor”: de klok daar staat zes uur verder dan bij de
            referentie. “Morgen” of “gisteren” laat zien dat de datum verschilt.
          </p>
        </SidebarSection>
      </Sidebar>
    </div>
  )
}

function TimeCard({ entry, onRemove }: { entry: CardEntry; onRemove?: () => void }) {
  const shift = dayShiftLabel(entry.dayShift)
  const local = entry.number === null

  return (
    <article
      class={`tz-card${entry.isReference ? ' is-reference' : ''}${local ? ' is-local' : ''}`}
    >
      <header class="tz-card-head">
        <span class={`tz-badge${local ? ' is-local' : ''}`}>{local ? 'Hier' : entry.number}</span>
        <div class="tz-card-title">
          <h3>{entry.city.name}</h3>
          <p class="meta">{entry.city.country}</p>
        </div>
        {entry.isReference ? <span class="tz-ref-pill">Referentie</span> : null}
      </header>

      <p class="tz-time">
        {entry.time.time}
        <span class="tz-seconds">:{entry.time.seconds}</span>
      </p>

      <p class="tz-date">
        {entry.time.dateLabel}
        {shift ? <span class="tz-day-shift">{shift}</span> : null}
      </p>

      <div class="tz-meta-row">
        <span class="tz-offset">{entry.time.offsetLabel}</span>
        <span class="tz-diff">{entry.difference}</span>
      </div>

      {onRemove ? (
        <button
          type="button"
          class="tz-remove"
          onClick={onRemove}
          aria-label={`Verwijder ${entry.city.name}`}
        >
          Verwijder
        </button>
      ) : null}
    </article>
  )
}

function loadState(localZone: string) {
  try {
    return parseStoredState(window.localStorage.getItem(storageKey), localZone)
  } catch {
    return parseStoredState(null, localZone)
  }
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}
