import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CloudSun,
  Droplets,
  Gauge,
  LocateFixed,
  MapPin,
  RadioTower,
  RefreshCw,
  Search,
  Thermometer,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CityMap } from '../components/Network'
import { apiRequest } from '../services/api'

type Location = {
  id: string
  name: string
  state: string
  district: string
  kind: string
  lat: number
  lng: number
}
type Readings = Record<'temperature' | 'humidity' | 'pressure', number | null>
type Estimate = Readings & { time: string; source: string }
type Station = Readings &
  Pick<Location, 'id' | 'name' | 'lat' | 'lng'> & {
    status: 'Current' | 'Partial' | 'Missing' | 'Stale'
    time: string | null
    distance_km: number
    pressure_basis: string | null
    assessment: {
      label: string
      reason: string
      severity_estimate: number
      confidence_estimate: number
    } | null
  }
type Feed = { source: string | null; stations: Station[] }
const noStations: Station[] = []
const ist = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
  timeZoneName: 'short',
})

function region(place: Location) {
  return [place.district, place.state].filter(Boolean).join(', ')
}

function coordinates(place: Location) {
  return place.lat.toFixed(4) + '° N, ' + place.lng.toFixed(4) + '° E'
}

function validQuery(text: string) {
  const name = text.split(',')[0].trim()
  return name.length >= 2 && /[\p{L}\p{N}]/u.test(name)
}

function LocationSearch({ select }: { select: (place: Location) => void }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [index, highlight] = useState(-1)
  const [options, setOptions] = useState<Location[]>([])
  const [status, setStatus] = useState('')
  const [attempt, retry] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const query = text.trim()
    if (!open || !validQuery(query)) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await apiRequest<{
          results: Location[]
          limited?: boolean
        }>('api/locations?q=' + encodeURIComponent(query), {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(11000),
          ]),
        })
        if (controller.signal.aborted) return
        if (!Array.isArray(data.results)) throw Error('Invalid search response')
        setOptions(data.results)
        setStatus(
          data.limited
            ? 'Search provider unavailable. Showing saved city and district matches.'
            : data.results.length
              ? ''
              : 'No Indian locations found. Check the spelling or try a nearby town.',
        )
      } catch {
        if (!controller.signal.aborted)
          setStatus(
            'Location search unavailable. Try again or choose a city on the map.',
          )
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, open, attempt])

  function change(value: string) {
    setText(value)
    setOpen(true)
    setOptions([])
    highlight(-1)
    setStatus(
      !validQuery(value)
        ? 'Enter at least two characters of a place name.'
        : 'Searching India…',
    )
  }
  function choose(place: Location) {
    select(place)
    input.current?.focus()
    setOptions([])
    highlight(-1)
    setText('')
    setOpen(false)
  }
  return (
    <form
      className="place-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (open && options.length) choose(options[Math.max(index, 0)])
        else {
          change(text)
          retry((n) => n + 1)
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <Search aria-hidden="true" />
      <input
        type="search"
        role="combobox"
        ref={input}
        aria-label="Search locations in India"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls="locations"
        aria-activedescendant={
          open && index >= 0 ? 'location-' + index : undefined
        }
        autoComplete="off"
        maxLength={100}
        placeholder="Search city, town or district in India"
        value={text}
        onChange={(event) => change(event.target.value)}
        onFocus={() => {
          if (text) change(text)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            setOpen(false)
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) {
              change(text)
              return
            }
            if (!options.length) return
            const next =
              event.key === 'ArrowDown'
                ? (index + 1) % options.length
                : index <= 0
                  ? options.length - 1
                  : index - 1
            highlight(next)
            document
              .getElementById('location-' + next)
              ?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            input.current?.focus()
            setText('')
            setOpen(false)
          }}
        >
          <X />
        </button>
      )}
      <div className="choices" hidden={!open}>
        {status && <p role="status">{status}</p>}
        <div id="locations" role="listbox" aria-label="Indian locations">
          {options.map((place, i) => (
            <button
              type="button"
              key={place.id}
              id={'location-' + i}
              role="option"
              tabIndex={-1}
              aria-selected={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(place)}
            >
              <MapPin />
              <span>
                <b>{place.name}</b> {region(place)}
                <small>
                  {place.kind} · {coordinates(place)}
                </small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </form>
  )
}

function Values({
  readings,
  msl = false,
}: {
  readings: Readings
  msl?: boolean
}) {
  const metrics = [
    ['temperature', 'Temperature', '°C', Thermometer],
    ['humidity', 'Relative humidity', '%', Droplets],
    [
      'pressure',
      msl ? 'Sea-level pressure' : 'Surface pressure',
      ' hPa',
      Gauge,
    ],
  ] as const
  return (
    <dl className="conditions">
      {metrics.map(([key, label, unit, Icon]) => (
        <div key={key}>
          <dt>
            <Icon />
            {label}
          </dt>
          <dd>
            {readings[key] === null ? (
              <small>Not reported</small>
            ) : (
              <>
                {readings[key]}
                <small>{unit}</small>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function StationPanel({
  feed,
  selected,
  choose,
  failed,
}: {
  feed?: Feed
  selected?: string
  choose: (id: string) => void
  failed: boolean
}) {
  const current =
    feed?.stations.find((site) => site.id === selected) ?? feed?.stations[0]
  const result = current?.assessment
  return (
    <section className="station-panel" id="observations">
      <div className="station-head">
        <RadioTower />
        <h2>Weather stations</h2>
        <span>Within 50 km</span>
      </div>
      {failed || !feed?.source ? (
        <p role="status">
          {failed || feed
            ? 'Live station data unavailable'
            : 'Checking station availability…'}
        </p>
      ) : !current ? (
        <p>{feed.source} has no verified stations nearby.</p>
      ) : (
        <>
          <p>{feed.source}</p>
          <div className="observations">
            {feed.stations.map((station) => (
              <button
                key={station.id}
                aria-pressed={station.id === current.id}
                onClick={() => choose(station.id)}
              >
                <b>
                  {station.name} · {station.id}
                </b>
                <span>
                  {station.distance_km} km · {station.status}
                </span>
                <span>
                  {station.time
                    ? ist.format(new Date(station.time))
                    : 'Observation time unavailable'}
                </span>
              </button>
            ))}
          </div>
          <h3>
            {current.name} · {current.status}
          </h3>
          <Values readings={current} msl={current.pressure_basis === 'msl'} />
          <p>Sensor assessment · {result?.label ?? 'Insufficient data'}</p>
          {result && (
            <p>
              {result.reason} Estimated severity {result.severity_estimate}/100
              · Heuristic confidence {result.confidence_estimate}/100
            </p>
          )}
        </>
      )}
    </section>
  )
}

function useResource<T>(path: string, revision: number) {
  const [state, setState] = useState<{
    path: string
    revision: number
    value?: T
    failed: boolean
  }>()
  useEffect(() => {
    const controller = new AbortController()
    apiRequest<T>(path, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
      .then(({ data }) => {
        if (!controller.signal.aborted)
          setState({ path, revision, value: data, failed: false })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ path, revision, failed: true })
      })
    return () => controller.abort()
  }, [path, revision])
  if (state?.path !== path)
    return { value: undefined, loading: true, failed: false }
  return { ...state, loading: revision !== state.revision }
}

function Weather({
  place,
  cities,
  select,
}: {
  place: Location
  cities: Location[]
  select: (p: Location) => void
}) {
  const [revision, refresh] = useState(0)
  const [selected, choose] = useState<string>()
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    function update() {
      refresh((n) => n + 1)
    }
    function reconnect() {
      setOffline(false)
      update()
    }
    function disconnect() {
      setOffline(true)
    }
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', disconnect)
    const timer = setInterval(update, 300000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', disconnect)
    }
  }, [])
  const params = '?lat=' + place.lat + '&lng=' + place.lng
  const model = useResource<Estimate>('api/weather' + params, revision)
  const feed = useResource<Feed>('api/stations' + params, revision)
  const reading = model.value
  const [clock, setClock] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  const stale = reading && clock - Date.parse(reading.time) > 1800000
  const points = useMemo(
    () => [
      place,
      ...cities.filter(
        (p) =>
          p.name !== place.name &&
          Math.hypot(place.lat - p.lat, place.lng - p.lng) > 0.12,
      ),
    ],
    [cities, place],
  )
  const sites = feed.value?.stations ?? noStations
  return (
    <>
      {offline && (
        <div role="alert">
          Offline. Readings may be out of date. Reconnecting automatically.
        </div>
      )}
      <div className="weather-grid">
        <CityMap
          weather
          data={{
            cities: points,
            city: place.name,
            stations: sites,
            selected: selected ?? sites[0]?.id,
          }}
          choose={(name) => select(points.find((p) => p.name === name)!)}
          chooseStation={(id) => {
            choose(id)
            document
              .getElementById('observations')
              ?.scrollIntoView({ block: 'nearest' })
          }}
        />
        <section className="weather-summary">
          <div className="place-top">
            <div className="estimate-title">
              <CloudSun />
              Model-based estimate
            </div>
            <button
              aria-label="Refresh weather"
              disabled={model.loading || feed.loading}
              onClick={() => refresh((n) => n + 1)}
            >
              <RefreshCw className={model.loading ? 'spin' : ''} />
            </button>
          </div>
          <h2>{place.name}</h2>
          <p>
            {place.kind === 'District' && 'District · '}
            {region(place)}
          </p>
          <p className="coords">
            <LocateFixed />
            {coordinates(place)}
          </p>
          {model.failed ? (
            <div className="weather-error" role="alert">
              Weather estimates unavailable.
              <button onClick={() => refresh((n) => n + 1)}>Try again</button>
            </div>
          ) : reading ? (
            <>
              <Values readings={reading} />
              <p className="weather-time" role="status">
                {stale ? 'Stale estimate · ' : ''}
                {reading.source} · Updated {ist.format(new Date(reading.time))}
              </p>
            </>
          ) : (
            <div className="weather-loading" role="status">
              Loading weather…
            </div>
          )}
        </section>
      </div>
      <StationPanel
        feed={feed.value}
        selected={selected}
        choose={choose}
        failed={feed.failed}
      />
    </>
  )
}

export default function WeatherPage() {
  const [selection, select] = useState<Location>()
  const [attempt, retry] = useState(0)
  const directory = useResource<{ results: Location[] }>(
    'api/locations',
    attempt,
  )
  const cities = directory.value?.results ?? []
  const place = selection ?? cities[0]
  return (
    <div className="content weather-page">
      <div className="weather-tools">
        <LocationSearch select={select} />
        <Link to="/demo">Open demo</Link>
      </div>
      {place ? (
        <Weather key={place.id} place={place} cities={cities} select={select} />
      ) : directory.failed ? (
        <div role="alert" className="weather-error">
          Location service unavailable. Check your connection.
          <button onClick={() => retry((n) => n + 1)}>Try again</button>
        </div>
      ) : (
        <p role="status">Loading locations…</p>
      )}
      <div className="credits">
        Weather and location search by{' '}
        <a href="https://open-meteo.com/">Open-Meteo</a> · Place data by{' '}
        <a href="https://www.geonames.org/">GeoNames</a> ·{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
      </div>
    </div>
  )
}
