import type { City, ZoneTime } from './model'
import { mapBottom, mapHeight, mapTop, mapWidth, worldPath } from './world'

export type MapPlace = {
  city: City
  time: ZoneTime
  number: number
  isReference: boolean
}

const labelHeight = 26
const viewHeight = labelHeight + mapHeight
const offsets = Array.from({ length: 25 }, (_, index) => index - 12)

export function TimezoneMap({
  places,
  onPick,
}: {
  places: MapPlace[]
  onPick: (cityId: string) => void
}) {
  return (
    <div class="tz-map-frame">
      <svg
        class="tz-map"
        viewBox={`0 0 ${mapWidth} ${viewHeight}`}
        role="group"
        aria-label="Wereldkaart met tijdzones en de geselecteerde steden"
      >
        <g>
          {offsets.map((offset) => {
            const left = Math.max(0, xForLon(offset * 15 - 7.5))
            const right = Math.min(mapWidth, xForLon(offset * 15 + 7.5))
            if (right <= left) return null
            return (
              <rect
                key={offset}
                class={`tz-band${offset % 2 === 0 ? ' is-alt' : ''}`}
                x={left}
                y={labelHeight}
                width={right - left}
                height={mapHeight}
              />
            )
          })}
          {offsets.map((offset) => (
            <text
              key={offset}
              class="tz-band-label"
              x={
                offset === -12
                  ? 2
                  : offset === 12
                    ? mapWidth - 2
                    : clamp(xForLon(offset * 15), 22, mapWidth - 22)
              }
              y={labelHeight / 2}
              text-anchor={offset === -12 ? 'start' : offset === 12 ? 'end' : 'middle'}
              dominant-baseline="central"
            >
              {offsetLabel(offset)}
            </text>
          ))}
        </g>

        <g transform={`translate(0 ${labelHeight})`}>
          <path class="tz-land" d={worldPath} fill-rule="evenodd" />
        </g>

        {places.map((place) => {
          if (place.city.lat === null || place.city.lon === null) return null
          const x = xForLon(place.city.lon)
          const y = yForLat(place.city.lat)
          const label = `${place.city.name}, ${place.time.time}, ${place.time.offsetLabel}`
          return (
            <g
              key={place.city.id}
              class={`tz-pin${place.isReference ? ' is-reference' : ''}`}
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-label={`${label}. Klik om als referentie te kiezen.`}
              onClick={() => onPick(place.city.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onPick(place.city.id)
                }
              }}
            >
              <title>{`${place.city.name} · ${place.time.time} · ${place.time.offsetLabel}`}</title>
              <circle class="tz-pin-hit" r="24" />
              <circle class="tz-pin-ring" r="19" />
              <circle class="tz-pin-dot" r="14" />
              <text class="tz-pin-number" text-anchor="middle" dominant-baseline="central">
                {place.number}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function xForLon(lon: number) {
  return ((lon + 180) / 360) * mapWidth
}

function yForLat(lat: number) {
  const clamped = clamp(lat, mapBottom, mapTop)
  return labelHeight + ((mapTop - clamped) / (mapTop - mapBottom)) * mapHeight
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function offsetLabel(offset: number) {
  if (offset === 0) return '0'
  return offset > 0 ? `+${offset}` : `−${Math.abs(offset)}`
}
