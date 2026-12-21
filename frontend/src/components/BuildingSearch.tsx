import { useEffect, useMemo, useState } from 'react'
import { Search, MapPin, X } from 'lucide-react'
import { dataUrl, DATA_FILES } from '../config'

export type SearchBuilding = {
  name: string
  building: string
  height: number
  height_source: string
  osm_id: number
  osm_type?: string
  building_id?: string
  longitude: number
  latitude: number
}

type Feature = {
  properties: Omit<SearchBuilding, 'longitude' | 'latitude'>
  geometry: {
    type: string
    coordinates: number[][][]
  }
}

type Props = {
  onSelect: (building: SearchBuilding) => void
  disabled?: boolean
}

export default function BuildingSearch({
  onSelect,
  disabled
}: Props) {
  const [query, setQuery] = useState('')
  const [buildings, setBuildings] = useState<SearchBuilding[]>([])
  const [status, setStatus] = useState('Loading search index...')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pilotOnly, setPilotOnly] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    fetch(dataUrl('city-buildings/search-index.json'), {signal: controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error('City index unavailable')
        const records = await response.json() as SearchBuilding[]
        if (!Array.isArray(records) || !records.length) throw new Error('Invalid city index')
        if (!controller.signal.aborted) { setBuildings(records); setStatus('') }
      })
      .catch(() => {
        if (controller.signal.aborted) return
        return fetch(dataUrl(DATA_FILES.buildings), {
      signal: controller.signal
    })
      .then(response => {
        if (!response.ok) throw new Error('Dataset unavailable')
        return response.json()
      })
      .then(data => {
        const records = data.features
          .filter((feature: Feature) =>
            feature.geometry.type === 'Polygon' &&
            feature.geometry.coordinates[0]?.length > 1
          )
          .map((feature: Feature) => {
            const ring = feature.geometry.coordinates[0].slice(0, -1)

            const longitude = ring.reduce(
              (sum, point) => sum + point[0], 0
            ) / ring.length

            const latitude = ring.reduce(
              (sum, point) => sum + point[1], 0
            ) / ring.length

            return {
              ...feature.properties,
              longitude,
              latitude
            }
          })

        if (!controller.signal.aborted) { setBuildings(records); setPilotOnly(true); setStatus('') }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('Building search unavailable')
        }
      })

      })
    return () => controller.abort()
  }, [])

  const term = query.trim().toLowerCase()

  const index = useMemo(() => buildings.map(building => ({building, name: (building.name || '').toLowerCase(), id: String(building.osm_id), key: (building.building_id || '').toLowerCase()})), [buildings])
  const results = useMemo(() => {
    if (!term) return []
    return index.map(item => {
      const {name, id, key} = item
      const named = !name.startsWith('unnamed building')
      const rank = id === term || key === term || (named && name === term) ? 0 : named && name.startsWith(term) ? 1 : id.startsWith(term) || key.startsWith(term) ? 2 : (named && name.includes(term)) || id.includes(term) || key.includes(term) ? 3 : 4
      return {building: item.building, rank}
    }).filter(item => item.rank < 4).sort((a,b) => a.rank - b.rank).slice(0,8).map(item => item.building)
  }, [index, term])

  function choose(building: SearchBuilding) {
    onSelect(building)
    setQuery(!building.name || building.name.startsWith('Unnamed building') ? String(building.osm_id) : building.name)
    setOpen(false)
  }

  return (
    <div className="building-search">
      <div className="search-field">
        <Search size={18}/>

        <input
          value={query}
          disabled={disabled || Boolean(status)}
          aria-label="Search buildings"
          aria-expanded={open && Boolean(term)}
          role="combobox"
          aria-controls="building-search-results"
          aria-activedescendant={open && results[active] ? `building-result-${active}` : undefined}
          placeholder="Search building name or OSM ID"
          onFocus={() => setOpen(true)}
          onChange={event => {
            setQuery(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') setOpen(false)
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setOpen(true)
              setActive(i => Math.max(0, Math.min(results.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1))))
            }
            if (event.key === 'Enter' && open && results[active]) { event.preventDefault(); choose(results[active]) }
          }}
        />

        {query && (
          <button
            aria-label="Clear search"
            onClick={() => {
              setQuery('')
              setOpen(false)
            }}
          >
            <X size={16}/>
          </button>
        )}
      </div>

      {status && <p>{status}</p>}
      {!status && <p>{buildings.length.toLocaleString()} searchable building records{pilotOnly ? ' · Pilot area only' : ' · Expanded dataset'}</p>}

      {open && term && (
        <div className="search-results" id="building-search-results" role="listbox">
          {results.length === 0 && (
            <p>No matching buildings found.</p>
          )}

          {results.map((building, i) => (
            <button
              key={building.building_id ?? `${building.osm_type ?? 'way'}/${building.osm_id}`}
              id={`building-result-${i}`}
              role="option"
              aria-selected={i === active}
              style={i === active ? {outline: '2px solid var(--ut-ai)', outlineOffset: '-2px'} : undefined}
              onClick={() => choose(building)}
            >
              <MapPin size={18}/>
              <div>
                <strong>{building.name}</strong>
                <small>
                  OSM {building.osm_id} · {building.building}
                </small>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
