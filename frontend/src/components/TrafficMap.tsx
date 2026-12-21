import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { FeatureCollection, LineString } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CITY, CITY_LNGLAT } from '../config'

maplibregl.setWorkerUrl('/workers/maplibre-gl-worker.mjs')

export type RoadMetrics = {
  speed_kmh: number | null
  speed_ratio: number | null
  density: number | null
  occupancy: number | null
  waiting_seconds: number | null
  time_loss_seconds: number | null
  travel_seconds: number | null
  sampled_seconds: number
  congestion: string
}

export type RoadProperties = {
  edge_id: string
  name: string
  length_m: number
  speed_limit_kmh: number
  lanes: number
  passenger_access: boolean
  osm_way_id?: string
  osm_highway?: string
  osm_ref?: string
  osm_name_en?: string
  osm_name_mr?: string
  osm_name_hi?: string
  osm_official_name?: string
  osm_alt_name?: string
  osm_surface?: string
  osm_oneway?: string
  osm_lanes?: string
  osm_maxspeed?: string
  osm_bridge?: string
  osm_tunnel?: string
  osm_ele?: string
  name_source?: string
}

export type RoadNetwork =
  FeatureCollection<LineString, RoadProperties>

type Props = {
  network: RoadNetwork
  roads: Record<string, RoadMetrics>
  selected: string | null
  onSelect: (id: string) => void
}

export default function TrafficMap({
  network,
  roads,
  selected,
  onSelect
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const selectRef = useRef(onSelect)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [contextLost, setContextLost] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // Extent of the road network, for the plain fallback drawing when WebGL is unavailable.
  const extent = useMemo(() => {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity
    for (const feature of network.features) for (const [x, y] of feature.geometry.coordinates) {
      west = Math.min(west, x); east = Math.max(east, x); south = Math.min(south, y); north = Math.max(north, y)
    }
    return { west, north, width: Math.max(east - west, 1e-9), height: Math.max(north - south, 1e-9) }
  }, [network])

  useEffect(() => {
    selectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!container.current) return

    let map: maplibregl.Map
    try {
    map = new maplibregl.Map({
      container: container.current,
      center: CITY_LNGLAT,
      zoom: 14.3,
      pitch: 25,
      bearing: -12,
      maxZoom: 19,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: 'raster',
            tiles: [
              'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
            ],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© OpenStreetMap contributors'
          }
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: {
              'background-color': '#152820'
            }
          },
          {
            id: 'basemap',
            type: 'raster',
            source: 'basemap',
            paint: {
              'raster-saturation': -1,
              'raster-brightness-max': 0.30,
              'raster-contrast': 0.25
            }
          }
        ]
      }
    })

    } catch {
      const timer = window.setTimeout(() => {
        setError('WebGL map could not initialize.')
        setContextLost(true)
      }, 0)
      return () => window.clearTimeout(timer)
    }
    mapRef.current = map
    const canvas = map.getCanvas()
    const lost = (event: Event) => { event.preventDefault(); setContextLost(true) }
    const restored = () => { setContextLost(false); setError(''); map.resize(); map.triggerRepaint() }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)

    map.addControl(
      new maplibregl.NavigationControl(),
      'top-right'
    )

    map.addControl(
      new maplibregl.FullscreenControl(),
      'top-right'
    )

    map.addControl(
      new maplibregl.ScaleControl({
        unit: 'metric'
      }),
      'bottom-left'
    )

    map.on('load', () => {
      map.addSource('roads', {
        type: 'geojson',
        data: network,
        promoteId: 'edge_id'
      })

      map.addLayer({
        id: 'road-network',
        type: 'line',
        source: 'roads',
        layout: {
          'line-cap': 'round',
          'line-join': 'round'
        },
        paint: {
          'line-color': [
            'match',
            ['feature-state', 'congestion'],
            'smooth', '#43e6a0',
            'moderate', '#ffc857',
            'heavy', '#ff922b',
            'severe', '#ff625f',
            '#697d74'
          ],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11, 1,
            14, 4.5,
            18, 8
          ],
          'line-opacity': [
            'case',
            ['boolean', ['feature-state', 'observed'], false],
            1,
            0.55
          ]
        }
      })

      map.addLayer({
        id: 'selected-road',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'edge_id'], ''],
        paint: {
          'line-color': '#ffffff',
          'line-width': 7,
          'line-opacity': 0.9
        }
      })

      map.on('click', 'road-network', (event) => {
        const feature = event.features?.[0]
        if (feature?.properties?.edge_id) {
          selectRef.current(feature.properties.edge_id)
        }
      })

      map.on('mouseenter', 'road-network', () => {
        map.getCanvas().style.cursor = 'pointer'
      })

      map.on('mouseleave', 'road-network', () => {
        map.getCanvas().style.cursor = ''
      })

      setReady(true)
    })

    map.on('error', (event) => {
      setError(event.error?.message?.includes('tile.openstreetmap.org') ? 'Background map temporarily unavailable; road overlays remain available.' : 'Map loading issue. Try refreshing.')
    })

    map.on('idle', () => { if (map.areTilesLoaded()) setError('') })

    const observer = new ResizeObserver(() => map.resize())
    observer.observe(container.current)

    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      observer.disconnect()
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [network, attempt])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || contextLost) return

    map.removeFeatureState({ source: 'roads' })

    for (const [id, metrics] of Object.entries(roads)) {
      map.setFeatureState(
        { source: 'roads', id },
        {
          congestion: metrics.congestion,
          observed: true
        }
      )
    }
  }, [roads, ready, contextLost])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    map.setFilter(
      'selected-road',
      ['==', ['get', 'edge_id'], selected || '']
    )
    if (selected) {
      const feature = network.features.find(
        item => item.properties.edge_id === selected
      )

      if (feature) {
        const bounds = new maplibregl.LngLatBounds()

        for (const coordinate of feature.geometry.coordinates) {
          bounds.extend([coordinate[0], coordinate[1]])
        }

        map.fitBounds(bounds, {
          padding: 100,
          maxZoom: 17,
          duration: 1200
        })
      }
    }
  }, [selected, ready, network, contextLost])

  return (
    <div className="mobility-map-shell">
      <div
        ref={container}
        className="mobility-map-canvas"
      />

      {contextLost && <div style={{position:'absolute', inset:0, background:'#152820', color:'#fff', padding:16, display:'flex', flexDirection:'column', zIndex:2}}>
        <p>Graphics context unavailable. Showing local road geometry without background tiles.</p>
        <svg viewBox="0 0 800 440" style={{width:'100%', flex:1, minHeight:0}} aria-label="Fallback road network">
          {network.features.map(f => <polyline key={f.properties.edge_id} points={f.geometry.coordinates.map(([x,y]) => `${(x-extent.west)/extent.width*800},${(extent.north-y)/extent.height*440}`).join(' ')} fill="none" stroke={selected===f.properties.edge_id?'#fff':'#729b87'} strokeWidth={selected===f.properties.edge_id?4:1.2} onClick={()=>onSelect(f.properties.edge_id)}/>)}
        </svg>
        <button onClick={()=>{setContextLost(false);setError('');setAttempt(a=>a+1)}}>Retry interactive map</button>
      </div>}
      {!ready && !error && (
        <div className="mobility-map-message">
          Initializing road intelligence...
        </div>
      )}

      {error && (
        <div className="mobility-map-message">
          Map warning: {error}
        </div>
      )}

      <div className="mobility-map-label">
        <span className="mobility-status-dot" />
        {CITY.name.toUpperCase()} / MOBILITY INTELLIGENCE
      </div>
    </div>
  )
}
