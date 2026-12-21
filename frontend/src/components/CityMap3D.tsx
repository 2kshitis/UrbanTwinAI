import { dateInputValueForTimeZone, solarPosition, utcOffsetMinutes } from './architecturalSolar'
import BuildingSearch from './BuildingSearch'
import RooftopSolarScenario from './RooftopSolarScenario'
import type { SearchBuilding } from './BuildingSearch'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CITY, CITY_LNGLAT, dataUrl, DATA_FILES, CORE_BOUNDS, PILOT_BOUNDS } from '../config'

maplibregl.setWorkerUrl('/workers/maplibre-gl-worker.mjs')

type Landmark = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: { name: string; category: string; osm_id: number; osm_type?: 'node' | 'way' | 'relation' } }

type Building = {
  name: string
  building: string
  height: number
  height_source: string
  osm_id: number
  osm_type?: string
  building_id?: string
}

// Decorative pilot: block lettering built from geographic polygons, not building data.
const CITY_TITLE = CITY.name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12) || 'CITY'

function cityTitleGeometry(word = CITY_TITLE): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  // 5x7 block letters; the title uses the city's name from config.
  const glyphs: Record<string, string[]> = {
    A: ['01110','10001','10001','11111','10001','10001','10001'],
    B: ['11110','10001','10001','11110','10001','10001','11110'],
    C: ['01110','10001','10000','10000','10000','10001','01110'],
    D: ['11110','10001','10001','10001','10001','10001','11110'],
    E: ['11111','10000','10000','11110','10000','10000','11111'],
    F: ['11111','10000','10000','11110','10000','10000','10000'],
    G: ['01111','10000','10000','10111','10001','10001','01111'],
    H: ['10001','10001','10001','11111','10001','10001','10001'],
    I: ['01110','00100','00100','00100','00100','00100','01110'],
    J: ['00111','00010','00010','00010','00010','10010','01100'],
    K: ['10001','10010','10100','11000','10100','10010','10001'],
    L: ['10000','10000','10000','10000','10000','10000','11111'],
    M: ['10001','11011','10101','10101','10001','10001','10001'],
    N: ['10001','11001','10101','10011','10001','10001','10001'],
    O: ['01110','10001','10001','10001','10001','10001','01110'],
    P: ['11110','10001','10001','11110','10000','10000','10000'],
    Q: ['01110','10001','10001','10001','10101','10010','01101'],
    R: ['11110','10001','10001','11110','10100','10010','10001'],
    S: ['01111','10000','10000','01110','00001','00001','11110'],
    T: ['11111','00100','00100','00100','00100','00100','00100'],
    U: ['10001','10001','10001','10001','10001','10001','01110'],
    V: ['10001','10001','10001','10001','10001','01010','00100'],
    W: ['10001','10001','10001','10101','10101','10101','01010'],
    X: ['10001','10001','01010','00100','01010','10001','10001'],
    Y: ['10001','10001','01010','00100','00100','00100','00100'],
    Z: ['11111','00001','00010','00100','01000','10000','11111']
  }
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = []
  const cell = 14
  const point = (x: number, y: number): [number, number] => [
    CITY.longitude + x * cell / (111320 * Math.cos(CITY.latitude * Math.PI / 180)),
    CITY.latitude + y * cell / 111320
  ]
  for (let i = 0; i < word.length; i++) {
    glyphs[word[i]].forEach((row, r) => {
      for (let j = 0; j < row.length; j++) {
        if (row[j] !== '1') continue
        const x = i * 6 + j - (word.length * 6 - 1) / 2
        const y = 3.5 - r
        features.push({type: 'Feature', properties: {decorative: true}, geometry: {
          type: 'Polygon', coordinates: [[point(x,y), point(x,y-1), point(x+1,y-1), point(x+1,y), point(x,y)]]
        }})
      }
    })
  }
  return {type: 'FeatureCollection', features}
}

export default function CityMap3D() {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [landmarks, setLandmarks] = useState<Landmark[]>([])
  const [landmarkError, setLandmarkError] = useState('')
  const [showLandmarks, setShowLandmarks] = useState(false)
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [activeLandmark, setActiveLandmark] = useState<Landmark | null>(null)
  const filtered = useMemo(() => landmarks.filter(l => (!category || l.properties.category === category) && `${l.properties.name} ${l.properties.osm_id}`.toLowerCase().includes(search.trim().toLowerCase())), [landmarks, category, search])
  const categories = useMemo(() => [...new Set(landmarks.map(l => l.properties.category))].sort(), [landmarks])
  useEffect(() => {
    const controller = new AbortController()
    fetch(dataUrl('landmarks.geojson'), {signal: controller.signal}).then(r => {
      if (!r.ok) throw new Error('Landmarks unavailable')
      return r.json()
    }).then(d => { if (!controller.signal.aborted) setLandmarks(d.features) })
      .catch(() => { if (!controller.signal.aborted) setLandmarkError('Landmark data unavailable') })
    return () => controller.abort()
  }, [])
  const [showCityTitle, setShowCityTitle] = useState(false)
  const [titleHeight, setTitleHeight] = useState(100)
  const [titleColor, setTitleColor] = useState('#c58d59')
  const [ready, setReady] = useState(false)
  const [tourStep, setTourStep] = useState(-1)
  const tourTimer = useRef<number | undefined>(undefined)
  const tourGeneration = useRef({ value: 0 })
  const [tourLabel, setTourLabel] = useState('')
  const landmarkTourStops = useMemo(() => {
    const seen = new Set<string>()
    return filtered.filter(l => {
      const name = l.properties.name.trim().toLowerCase()
      if (!name || seen.has(name) || !l.geometry.coordinates.every(Number.isFinite)) return false
      seen.add(name)
      return true
    }).slice(0, 6).map(l => ({name: l.properties.name, center: l.geometry.coordinates, zoom: 17, pitch: 45, bearing: -25, landmark: l}))
  }, [filtered])
  const tourStops = [
    {name: 'City overview', center: CITY_LNGLAT, zoom: 12, pitch: 0, bearing: 0},
    {name: CITY.studyArea, center: CITY_LNGLAT, zoom: 15.5, pitch: 45, bearing: -25},
    {name: 'Southern pilot area', center: [CITY.longitude - 0.0032, CITY.latitude - 0.0078] as [number, number], zoom: 16.5, pitch: 60, bearing: 35},
    {name: 'Eastern pilot area', center: [CITY.longitude + 0.0078, CITY.latitude + 0.0022] as [number, number], zoom: 16, pitch: 50, bearing: -45}
  ]
  const [material, setMaterial] = useState<'height' | 'stone' | 'clay' | 'architectural' | 'solar'>('architectural')
  const [lighting, setLighting] = useState<'day' | 'warm' | 'soft' | 'solar'>('day')
  const [solarHour, setSolarHour] = useState(12)
  const [solarDate, setSolarDate] = useState(() => dateInputValueForTimeZone('Asia/Kolkata'))
  const solarSite = useMemo(() => ({latitude: CITY.latitude, longitude: CITY.longitude, utcOffsetMinutes: utcOffsetMinutes(CITY.timezone, new Date(`${solarDate}T12:00:00Z`))}), [solarDate])
  const solar = useMemo(() => solarPosition(solarDate, solarHour, solarSite), [solarDate, solarHour, solarSite])
  const sunPath = useMemo(() => Array.from({length: 97}, (_, i) => solarPosition(solarDate, i / 4, solarSite)), [solarDate, solarSite])
  const [showShadows, setShowShadows] = useState(false)
  const [geographyMode, setGeographyMode] = useState(false)
  const [geographyStatus, setGeographyStatus] = useState('')
  const [showLandmarkVolumes, setShowLandmarkVolumes] = useState(false)
  const [measuring, setMeasuring] = useState(false)
  const [measurement, setMeasurement] = useState<[number, number][]>([])
  const distance = measurement.slice(1).reduce((total, point, i) => total + new maplibregl.LngLat(...measurement[i]).distanceTo(new maplibregl.LngLat(...point)), 0)
  const [terrainEnabled, setTerrainEnabled] = useState(false)
  const [terrainScale, setTerrainScale] = useState(1)
  const [terrainError, setTerrainError] = useState(false)
  const [terrainSample, setTerrainSample] = useState<number | null>(null)
  const [showWeather, setShowWeather] = useState(false)
  const [weather, setWeather] = useState<{source:string; time:string; interval_seconds:number; values:Record<string,number|null>; units:Record<string,string>}|null>(null)
  const [weatherStatus, setWeatherStatus] = useState('')
  useEffect(() => {
    if (!showWeather) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      try {
        const response = await fetch('/api/v1/environment/weather', {signal:controller.signal})
        if (!response.ok) throw new Error('Unavailable')
        const data = await response.json()
        if (data.status !== 'available' || typeof data.source !== 'string' || !Number.isFinite(Date.parse(data.time)) || !data.values || !data.units || !Number.isFinite(data.interval_seconds) || data.interval_seconds <= 0) throw new Error('Invalid weather')
        if (!controller.signal.aborted) {setWeather(data);setWeatherStatus('Regional weather model available · refreshes every 15 minutes')}
      } catch {
        if (!controller.signal.aborted) {setWeather(null);setWeatherStatus('Weather data unavailable · automatic retry in 15 minutes')}
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 900000)
      }
    }
    void refresh()
    return () => {controller.abort();clearTimeout(timer)}
  },[showWeather])
  const [showEnvironment, setShowEnvironment] = useState(false)
  const [environment, setEnvironment] = useState<{unit:string; frames:{time:string; values:Record<string,number|null>}[]}|null>(null)
  const [environmentIndex,setEnvironmentIndex] = useState(0)
  const [environmentField,setEnvironmentField] = useState('pm2_5')
  const [environmentStatus, setEnvironmentStatus] = useState('')
  const environmentFrame = environment?.frames[environmentIndex]
  const environmentSeries = environment?.frames.map(frame=>({time:Date.parse(frame.time),value:frame.values[environmentField]})) ?? []
  const environmentValues = environmentSeries.flatMap(point=>point.value == null ? [] : [point.value])
  const environmentMax = environmentValues.reduce((max,value)=>Math.max(max,value),0)
  const environmentMin = environmentValues.reduce((min,value)=>Math.min(min,value),Infinity)
  const environmentX = (time:number) => 12 + 216 * (time-(environmentSeries[0]?.time ?? time))/Math.max(1,(environmentSeries[environmentSeries.length-1]?.time ?? time)-(environmentSeries[0]?.time ?? time))
  const environmentY = (value:number) => 92 - 76 * value/(environmentMax || 1)
  const environmentPath = environmentSeries.map((point,index)=>point.value == null ? '' : (index>0 && environmentSeries[index-1].value != null ? 'L' : 'M')+environmentX(point.time)+','+environmentY(point.value)).join(' ')

  useEffect(() => {
    if (!showEnvironment) return
    const controller = new AbortController()
    fetch('/api/v1/environment/air-quality',{signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error('Unavailable')
      const p = await response.json() as {status:string; stale?:boolean; times:string[]; unit:string; pollutants:Record<string,(number|null)[]>}
      if (p.status !== 'available' || !Array.isArray(p.times) || !p.times.length || !p.pollutants || typeof p.unit !== 'string') throw new Error('Invalid data')
      const frames = p.times.map((time,index)=>{
        const values:Record<string,number|null> = {}
        for (const key of ['pm2_5','pm10','carbon_monoxide','nitrogen_dioxide','sulphur_dioxide','ozone']) {
          const value = p.pollutants[key]?.[index]
          values[key] = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
        }
        return {time,values}
      }).filter(frame=>Number.isFinite(Date.parse(frame.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
      if (!frames.length) throw new Error('Invalid times')
      const now = Date.now()
      const nearest = frames.reduce((best,frame,index)=>Math.abs(Date.parse(frame.time)-now)<Math.abs(Date.parse(frames[best].time)-now)?index:best,0)
      if (!controller.signal.aborted) {setEnvironmentIndex(nearest);setEnvironment({unit:p.unit,frames});setEnvironmentStatus(p.stale ? 'Regional model available · stale cached data' : 'Regional model available')}
    }).catch(()=>{if(!controller.signal.aborted){setEnvironment(null);setEnvironmentStatus('Environmental data unavailable')}})
    return ()=>controller.abort()
  },[showEnvironment])
  const [showFloodRisk, setShowFloodRisk] = useState(false)
  const [showTraffic, setShowTraffic] = useState(false)
  const [trafficStatus, setTrafficStatus] = useState('')
  const [trafficMinute, setTrafficMinute] = useState(0)
  const [trafficPlaying, setTrafficPlaying] = useState(false)
  const [showVehicles, setShowVehicles] = useState(false)
  const vehicleClock = useRef(0)
  const [trafficPlaybackSpeed, setTrafficPlaybackSpeed] = useState(1)
  const [trafficData, setTrafficData] = useState<{network: GeoJSON.FeatureCollection<GeoJSON.LineString>; frames: {begin:number;end:number;roads:Record<string,{congestion:string}>}[]} | null>(null)
  useEffect(() => {
    if (!ready || !showTraffic || showFloodRisk || trafficData) return
    const controller = new AbortController()
    const load = async (url:string) => {
      const response = await fetch(url,{signal:controller.signal})
      if (!response.ok) throw new Error('Simulation unavailable')
      return response.json()
    }
    void Promise.all([load(dataUrl('traffic_roads.geojson')),load(dataUrl('traffic_timeline.json'))]).then(([network,timeline]) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(network.features) || !Array.isArray(timeline.frames) || !timeline.frames.length) throw new Error('Invalid simulation')
      setTrafficData({network,frames:timeline.frames})
    }).catch(() => {if (!controller.signal.aborted) setTrafficStatus('Simulation unavailable. Toggle off and on to retry.')})
    return () => controller.abort()
  }, [ready,showTraffic,showFloodRisk,trafficData])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !trafficData) return
    const id = 'simulated-traffic-3d'
    map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
    map.addLayer({id,type:'line',source:id,paint:{'line-color':['match',['get','congestion'],'smooth','#26965b','moderate','#d5a21b','severe','#c83c36','#888888'],'line-width':3,'line-opacity':0.85}})
    return () => {
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready,showTraffic,showFloodRisk,trafficData])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !trafficData) return
    const source = map.getSource('simulated-traffic-3d') as import('maplibre-gl').GeoJSONSource | undefined
    const frame = trafficData.frames[trafficMinute]
    if (!source || !frame?.roads) return
    const features = trafficData.network.features.flatMap(f => {
      const metric = frame.roads[String(f.properties?.edge_id)]
      if (f.geometry?.type !== 'LineString' || !['smooth','moderate','severe'].includes(metric?.congestion)) return []
      return [{...f,properties:{...f.properties,congestion:metric.congestion}}]
    })
    source.setData({type:'FeatureCollection',features})
    setTrafficStatus(features.length + ' matched simulated road segments · interval ' + frame.begin + '–' + frame.end + ' s')
  }, [ready,showTraffic,showFloodRisk,trafficData,trafficMinute])

  useEffect(() => {
    if (!ready || !showTraffic || showFloodRisk || !trafficPlaying || !trafficData) return
    if (trafficMinute >= trafficData.frames.length - 1) return
    const timer = window.setTimeout(() => {
      setTrafficMinute(trafficMinute + 1)
      if (trafficMinute + 1 >= trafficData.frames.length - 1) setTrafficPlaying(false)
    }, 1000 / trafficPlaybackSpeed)
    return () => window.clearTimeout(timer)
  }, [ready, showTraffic, showFloodRisk, trafficPlaying, trafficData, trafficMinute, trafficPlaybackSpeed])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showTraffic || showFloodRisk || !showVehicles || !trafficData) return
    const id = 'illustrative-vehicles-3d'
    const frame = trafficData.frames[trafficMinute]
    if (!frame?.roads) return
    const routes = trafficData.network.features.filter(f => {
      const metric = frame.roads[String(f.properties?.edge_id)]
      return f.geometry?.type === 'LineString' && f.geometry.coordinates.length >= 2 &&
        f.geometry.coordinates.every(p => p.length >= 2 && p.slice(0,2).every(Number.isFinite)) &&
        ['smooth','moderate','severe'].includes(metric?.congestion)
    })
    const stride = Math.max(1, Math.ceil(routes.length / 120))
    const selected = routes.filter((_, i) => i % stride === 0).slice(0,120)
    map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}})
    const imageId = 'schematic-car-icon'
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 40
    const ctx = canvas.getContext('2d')
    if (ctx && !map.hasImage(imageId)) {
      ctx.fillStyle = '#334155'
      ctx.fillRect(2,2,20,36)
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(4,4,16,32)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(6,10,12,7)
      ctx.fillRect(6,25,12,5)
      map.addImage(imageId,ctx.getImageData(0,0,24,40),{pixelRatio:2})
    }
    if (map.hasImage(imageId)) {
      map.addLayer({id,type:'symbol',source:id,minzoom:14,layout:{'icon-image':imageId,'icon-size':0.75,'icon-rotate':['get','bearing'],'icon-rotation-alignment':'map','icon-pitch-alignment':'map','icon-allow-overlap':true,'icon-ignore-placement':true}})
    } else {
      map.addLayer({id,type:'circle',source:id,minzoom:14,paint:{'circle-radius':3,'circle-color':'#f8fafc'}})
    }
    const source = map.getSource(id) as maplibregl.GeoJSONSource
    const prepared = selected.map(f => {
      const coords = f.geometry.coordinates
      const metric = frame.roads[String(f.properties?.edge_id)]
      const speed = metric.congestion === 'severe' ? 0.08 : metric.congestion === 'moderate' ? 0.15 : 0.25
      const bearings = coords.slice(0,-1).map((p,j) => Math.atan2(
        (coords[j+1][0]-p[0])*Math.cos(p[1]*Math.PI/180),
        coords[j+1][1]-p[1]
      )*180/Math.PI)
      return {coords,speed,bearings}
    })
    let previous = performance.now()
    const render = () => {
      const now = performance.now()
      if (trafficPlaying) vehicleClock.current += Math.min(0.25,(now-previous)/1000)*trafficPlaybackSpeed
      previous = now
      const elapsed = vehicleClock.current
      if (document.hidden || map.getZoom() < 14 || !map.getLayer(id)) return
      const features: GeoJSON.Feature<GeoJSON.Point>[] = prepared.map(({coords,speed,bearings},i) => {
        const position = ((elapsed * speed + i * 0.618) % 1) * (coords.length - 1)
        const j = Math.min(coords.length - 2, Math.floor(position))
        const t = position - j
        const bearing = bearings[j]
        return {type:'Feature',properties:{illustrative:true,bearing},geometry:{type:'Point',coordinates:[coords[j][0]+(coords[j+1][0]-coords[j][0])*t,coords[j][1]+(coords[j+1][1]-coords[j][1])*t]}}
      })
      source.setData({type:'FeatureCollection',features})
    }
    render()
    const timer = trafficPlaying ? window.setInterval(render, 125) : undefined
    const refresh = () => { if (!trafficPlaying) render() }
    map.on('zoomend',refresh)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      map.off('zoomend',refresh)
      document.removeEventListener('visibilitychange',refresh)
      if (timer !== undefined) window.clearInterval(timer)
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready,showTraffic,showFloodRisk,showVehicles,trafficData,trafficMinute,trafficPlaying,trafficPlaybackSpeed])

  const [floodStatus, setFloodStatus] = useState('')

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showFloodRisk) return
    const controller = new AbortController()
    const id = 'flood-road-susceptibility'
    setFloodStatus('Loading hypothetical scenario…')
    const load = async (url: string) => {
      const response = await fetch(url, {signal:controller.signal})
      if (!response.ok) throw new Error('Dataset unavailable')
      return response.json()
    }
    void Promise.all([load(dataUrl('traffic_roads.geojson')),load('/api/v1/flood/scenario?intensity_mm_h=50&duration_minutes=120&drainage_mm_h=10&runoff_coefficient=0.8')]).then(([network, scenario]) => {
      if (controller.signal.aborted) return
      const scores = new Map<string,number>(scenario.roads.filter((r: {score: unknown}) => typeof r.score === 'number' && Number.isFinite(r.score)).map((r: {road_id:string;score:number}) => [r.road_id,r.score]))
      const features = (network.features as GeoJSON.Feature<GeoJSON.LineString>[]).filter(f => f.geometry?.type === 'LineString' && scores.has(String(f.properties?.edge_id))).map(f => ({...f,properties:{...f.properties,score:scores.get(String(f.properties?.edge_id))}}))
      map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features}})
      map.addLayer({id,type:'line',source:id,paint:{'line-color':['step',['get','score'],'#16a34a',20,'#eab308',40,'#ea580c',60,'#dc2626'],'line-width':4,'line-opacity':0.85}})
      setFloodStatus(features.length + ` modeled road segments matched; ${CITY.studyArea} only`)
    }).catch(() => {if (!controller.signal.aborted) setFloodStatus('Flood scenario unavailable. Toggle off and on to retry.')})
    return () => {
      controller.abort()
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready, showFloodRisk])

  const [showContours, setShowContours] = useState(false)
  const [contourInterval, setContourInterval] = useState(10)
  const [visibleBuildings, setVisibleBuildings] = useState<GeoJSON.Feature[]>([])
  const solarSummary = useMemo(() => {
    const counts = [0, 0, 0, 0]
    let total = 0, valid = 0
    for (const feature of visibleBuildings) {
      const capacity = feature.properties?.solar_kwp
      if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) continue
      total += capacity
      valid++
      counts[capacity < 10 ? 0 : capacity < 50 ? 1 : capacity < 100 ? 2 : 3]++
    }
    return {counts, total, valid}
  }, [visibleBuildings])
  const solarHotspots = useMemo(() => {
    const cells = new Map<string, {lng:number; lat:number; total:number; count:number; high:number}>()
    const dx = 500 / (111320 * Math.cos(CITY.latitude * Math.PI / 180)), dy = 500 / 111320
    for (const feature of visibleBuildings) {
      const capacity = feature.properties?.solar_kwp
      if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) continue
      const g = feature.geometry
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0]?.[0] : undefined
      if (!ring?.length) continue
      const points = ring.slice(0, -1)
      if (!points.length || !points.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))) continue
      const lng = points.reduce((sum,p)=>sum+p[0],0)/points.length
      const lat = points.reduce((sum,p)=>sum+p[1],0)/points.length
      const x = Math.floor((lng-CITY.longitude)/dx), y = Math.floor((lat-CITY.latitude)/dy)
      const key = x + '/' + y
      const cell = cells.get(key) ?? {lng:CITY.longitude+(x+.5)*dx,lat:CITY.latitude+(y+.5)*dy,total:0,count:0,high:0}
      cell.total += capacity
      cell.count++
      if (capacity >= 100) cell.high++
      cells.set(key,cell)
    }
    return [...cells.values()].sort((a,b)=>b.total-a.total).slice(0,10)
  }, [visibleBuildings])
  const [satelliteLayer,setSatelliteLayer]=useState<'off'|'ndvi'|'heat'|'landcover'>('off')
  const [satelliteStatus,setSatelliteStatus]=useState('')
  useEffect(()=>{
    const map=mapRef.current
    if(!ready||!map||satelliteLayer==='off')return
    const controller=new AbortController()
    const id='historical-satellite-grid'
    const clearOverlay=()=>{
      if(map.getLayer(id))map.removeLayer(id)
      if(map.getSource(id))map.removeSource(id)
    }
    const file=satelliteLayer==='ndvi'?'ndvi_grid':satelliteLayer==='heat'?'temperature_grid':'landcover_grid'
    fetch(dataUrl('satellite/'+file+'.geojson'),{signal:controller.signal}).then(r=>{
      if(!r.ok)throw Error('Unavailable')
      return r.json()
    }).then(g=>{
      if(controller.signal.aborted)return
      if(g?.type!=='FeatureCollection'||!Array.isArray(g.features)||g.features.length>50000||!g.metadata)throw Error('Invalid or oversized grid')
      const features:GeoJSON.Feature[]=g.features.filter((f:GeoJSON.Feature)=>f?.type==='Feature'&&['Polygon','MultiPolygon'].includes(f.geometry?.type)).map((f:GeoJSON.Feature)=>{
        const p=f.properties
        const v=satelliteLayer==='ndvi'?p?.mean_ndvi:p?.mean_c
        const code=p?.dominant_codes?.length===1?p.dominant_codes[0]:null
        const palette:Record<number,string>={10:'#006400',20:'#ffbb22',30:'#ffff4c',40:'#f096ff',50:'#fa0000',60:'#b4b4b4',70:'#f0f0f0',80:'#0064c8',90:'#0096a0',95:'#00cf75',100:'#fae6a0'}
        const color=satelliteLayer==='landcover'?(palette[code]??'#9ca3af'):typeof v!=='number'||!Number.isFinite(v)?'#9ca3af':satelliteLayer==='ndvi'?(Math.abs(v)>1?'#9ca3af':v<0?'#64748b':v<.3?'#d9c57a':v<.6?'#78a65a':'#21643b'):(Math.abs(v)>100?'#9ca3af':v<27?'#2563eb':v<29?'#65a5c8':v<31?'#eab308':v<33?'#f97316':'#b91c1c')
        return {...f,properties:{color}}
      })
      map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features}})
      map.addLayer({id,type:'fill',source:id,paint:{'fill-color':['get','color'],'fill-opacity':.35}},map.getLayer('3d-buildings')?'3d-buildings':undefined)
      setSatelliteStatus(features.length+' historical grid cells · '+String(g.metadata.acquisition_utc??g.metadata.year??'Date unavailable'))
    }).catch(()=>{if(!controller.signal.aborted){clearOverlay();setSatelliteStatus('Satellite grid unavailable or invalid')}})
    return ()=>{
      controller.abort()
      clearOverlay()
    }
  },[ready,satelliteLayer])
  const [showSolarZones, setShowSolarZones] = useState(false)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const id = 'solar-capacity-zones'
    const dx = 250 / (111320 * Math.cos(CITY.latitude * Math.PI / 180)), dy = 250 / 111320
    const data: GeoJSON.FeatureCollection = {type:'FeatureCollection',features: showSolarZones && material === 'solar' ? solarHotspots.map((cell,index)=>({
      type:'Feature',geometry:{type:'Polygon',coordinates:[[[cell.lng-dx,cell.lat-dy],[cell.lng+dx,cell.lat-dy],[cell.lng+dx,cell.lat+dy],[cell.lng-dx,cell.lat+dy],[cell.lng-dx,cell.lat-dy]]]},
      properties:{rank:index+1,total:cell.total,count:cell.count,high:cell.high}
    })) : []}
    const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined
    if (source) source.setData(data)
    else {
      map.addSource(id,{type:'geojson',data})
      map.addLayer({id,type:'fill',source:id,paint:{'fill-color':['step',['get','rank'],'#9b4d16',4,'#c58b35',7,'#e0c37a'],'fill-opacity':0.24,'fill-outline-color':'#805522'}},map.getLayer('3d-buildings')?'3d-buildings':undefined)
    }
  }, [ready, showSolarZones, material, solarHotspots])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showSolarZones || material !== 'solar') return
    let popup: maplibregl.Popup | undefined
    const click = (event: maplibregl.MapLayerMouseEvent) => {
      if (map.getLayer('3d-buildings') && map.queryRenderedFeatures(event.point,{layers:['3d-buildings']}).length) return
      const p = event.features?.[0]?.properties
      if (!p || ![p.rank,p.total,p.count,p.high].every(Number.isFinite)) return
      popup?.remove()
      const content = document.createElement('div')
      content.textContent = 'Solar zone rank '+p.rank+' · '+Number(p.total).toFixed(1)+' kWp · '+p.count+' loaded buildings · '+p.high+' at 100+ kWp. Illustrative capacity only.'
      popup = new maplibregl.Popup({maxWidth:'280px'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map)
    }
    map.on('click','solar-capacity-zones',click)
    return () => {map.off('click','solar-capacity-zones',click);popup?.remove()}
  }, [ready, showSolarZones, material, solarHotspots])
  const exportSolarZones = () => {
    const rows = ['rank,latitude,longitude,illustrative_capacity_kwp,loaded_buildings,buildings_100_kwp_or_more', ...solarHotspots.map((cell,i)=>[i+1,cell.lat.toFixed(6),cell.lng.toFixed(6),cell.total.toFixed(2),cell.count,cell.high].join(','))]
    const url = URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'loaded-solar-zones-500m-hypothetical.csv'
    link.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),1000)
  }

  const [buildingOpacity, setBuildingOpacity] = useState(85)
  const [threePreview, setThreePreview] = useState(true)
  const [architectureStatus, setArchitectureStatus] = useState('Waiting for map')
  const [architectureRetry, setArchitectureRetry] = useState(0)
  const [renderRate, setRenderRate] = useState<number | null>(null)
  const [adaptiveQuality, setAdaptiveQuality] = useState(true)
  const [qualityTier, setQualityTier] = useState(2)
  const qualityRef = useRef(2)
  const [showBuildings, setShowBuildings] = useState(true)
  const [minHeight, setMinHeight] = useState(0)
  const [selected, setSelected] = useState<Building | null>(null)
  const selectedFootprint = useMemo(() => {
    if (!selected) return null
    const feature = visibleBuildings.find(f => String(f.properties?.osm_id) === String(selected.osm_id) && (f.properties?.osm_type ?? 'way') === (selected.osm_type ?? 'way'))
    if (!feature || (feature.geometry.type !== 'Polygon' && feature.geometry.type !== 'MultiPolygon')) return null
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    let area = 0, perimeter = 0
    for (const polygon of polygons) for (const [index, ring] of polygon.entries()) {
      if (ring.length < 4) continue
      const origin = ring[0], scale = 111320 * Math.cos(origin[1] * Math.PI / 180)
      let sum = 0
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1], b = ring[i]
        sum += (a[0]-origin[0])*scale*(b[1]-origin[1])*111320 - (b[0]-origin[0])*scale*(a[1]-origin[1])*111320
        perimeter += new maplibregl.LngLat(a[0], a[1]).distanceTo(new maplibregl.LngLat(b[0], b[1]))
      }
      area += (index === 0 ? 1 : -1) * Math.abs(sum / 2)
    }
    return {area: Math.max(0, area), perimeter}
  }, [selected, visibleBuildings])
  const [status, setStatus] = useState('Loading 3D map...')

  useEffect(() => {
    if (!container.current) return

    const map = new maplibregl.Map({
      container: container.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: [
              'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
            ],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
            maxzoom: 19
          }
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm'
          }
        ]
      },
      center: CITY_LNGLAT,
      zoom: 17.5,
      pitch: 50,
      bearing: -25,
      maxPitch: 70,
    })

    mapRef.current = map
    let tileRequest: AbortController | undefined
    let manifest: { zoom: number; tiles: string[]; building_count: number } | undefined
    let disposed = false
    const tileCache = new Map<string, GeoJSON.FeatureCollection>()
    const maxCachedTiles = 48
    const maxConcurrentTiles = 6
    let renderedTileKey: string | undefined
    const loadVisibleBuildings = async () => {
      tileRequest?.abort()
      const request = new AbortController()
      tileRequest = request
      try {
        if (!manifest) {
          const response = await fetch(dataUrl('city-buildings/manifest.json'), {signal: request.signal})
          if (!response.ok) throw new Error('Manifest unavailable')
          manifest = await response.json()
        }
        if (!manifest || disposed || request.signal.aborted) return
        const source = map.getSource('buildings') as maplibregl.GeoJSONSource
        if (!source) return
        const n = 2 ** manifest.zoom
        const x = (lon: number) => Math.floor((lon + 180) / 360 * n)
        const y = (lat: number) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n)
        const bounds = map.getBounds()
        const zoom = map.getZoom()
        const padding = zoom >= 15 ? 1 : 0
        const tiles = zoom < 13 ? [] : manifest.tiles.filter(tile => {
          const [tx, ty] = tile.replace('.geojson', '').split('-').map(Number)
          return tx >= x(bounds.getWest()) - padding && tx <= x(bounds.getEast()) + padding && ty >= y(bounds.getNorth()) - padding && ty <= y(bounds.getSouth()) + padding
        })
        const tileKey = tiles.join('|')
        if (tileKey === renderedTileKey) {
          if (zoom < 13) setStatus('Zoom in to view 3D buildings')
          return
        }
        const collections: GeoJSON.FeatureCollection[] = []
        const loadTile = async (tile: string) => {
          const cached = tileCache.get(tile)
          if (cached) {
            tileCache.delete(tile)
            tileCache.set(tile, cached)
            return cached
          }
          const response = await fetch(dataUrl(`city-buildings/${tile}`), {signal: request.signal})
          if (!response.ok) throw new Error('Building tile unavailable')
          const collection = await response.json() as GeoJSON.FeatureCollection
          if (!disposed && !request.signal.aborted) {
            tileCache.set(tile, collection)
            while (tileCache.size > maxCachedTiles) {
              const oldest = tileCache.keys().next().value
              if (oldest === undefined) break
              tileCache.delete(oldest)
            }
          }
          return collection
        }
        for (let offset = 0; offset < tiles.length; offset += maxConcurrentTiles) {
          if (disposed || request.signal.aborted) return
          collections.push(...await Promise.all(tiles.slice(offset, offset + maxConcurrentTiles).map(loadTile)))
        }
        if (disposed || request.signal.aborted) return
        const features = [...new Map(collections.flatMap(c => c.features).map(f => [f.properties?.building_id ?? `${f.properties?.osm_type ?? 'way'}/${f.properties?.osm_id ?? JSON.stringify(f.geometry)}`, f])).values()]
        const enriched = features.map(feature => {
          const geometry = feature.geometry
          const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
          let area = 0
          for (const polygon of polygons) for (const [index, ring] of polygon.entries()) {
            if (ring.length < 4) continue
            const origin = ring[0], scale = 111320 * Math.cos(origin[1] * Math.PI / 180)
            let sum = 0
            for (let i = 1; i < ring.length; i++) {
              const a = ring[i-1], b = ring[i]
              sum += ((a[0]-origin[0])*(b[1]-origin[1])-(b[0]-origin[0])*(a[1]-origin[1]))*scale*111320
            }
            area += (index === 0 ? 1 : -1)*Math.abs(sum/2)
          }
          return {...feature, properties:{...feature.properties, solar_kwp: Number.isFinite(area) && area > 0 ? area * 0.1 : null}}
        })
        source.setData({type: 'FeatureCollection', features: enriched})
        setVisibleBuildings(enriched)
        renderedTileKey = tileKey
        setStatus(map.getZoom() < 13 ? 'Zoom in to view 3D buildings' : `${features.length.toLocaleString()} buildings loaded · ${manifest.building_count.toLocaleString()} available`)
      } catch {
        if (!disposed && !request.signal.aborted) setStatus('Expanded building data unavailable; showing last loaded coverage')
      }
    }

    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: true
      }),
      'top-right'
    )

    map.addControl(
      new maplibregl.FullscreenControl(),
      'top-right'
    )

    map.addControl(
      new maplibregl.ScaleControl(),
      'bottom-left'
    )

    map.on('load', () => {
      map.addSource('buildings', {
        type: 'geojson',
        data: dataUrl(DATA_FILES.buildings)
      })

      map.addSource('building-shadows', {type: 'geojson', data: {type: 'FeatureCollection', features: []}})
      map.addLayer({id: 'building-shadows', type: 'fill', source: 'building-shadows', minzoom: 14.5, paint: {'fill-color': '#344b69', 'fill-opacity': 0.34}})
      map.addLayer({
        id: '3d-buildings',
        type: 'fill-extrusion',
        source: 'buildings',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['get', 'height'],
            0, '#b5b9a8',
            10, '#8daa91',
            25, '#587568',
            60, '#25483e'
          ],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['get', 'height']],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.85
        }
      })

      map.addSource('city-title-trial', {type: 'geojson', data: cityTitleGeometry()})
      map.addLayer({
        id: 'city-title-trial', type: 'fill-extrusion', source: 'city-title-trial',
        minzoom: 13, maxzoom: 17,
        layout: {visibility: 'none'},
        paint: {
          'fill-extrusion-color': '#c58d59',
          'fill-extrusion-base': 100,
          'fill-extrusion-height': 118,
          'fill-extrusion-opacity': 1
        }
      })

      map.addSource('study-area', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [PILOT_BOUNDS[1], PILOT_BOUNDS[0]],
              [PILOT_BOUNDS[3], PILOT_BOUNDS[0]],
              [PILOT_BOUNDS[3], PILOT_BOUNDS[2]],
              [PILOT_BOUNDS[1], PILOT_BOUNDS[2]],
              [PILOT_BOUNDS[1], PILOT_BOUNDS[0]]
            ]]
          }
        }
      })

      map.addLayer({
        id: 'study-area-boundary',
        type: 'line',
        source: 'study-area',
        paint: {
          'line-color': '#b17b45',
          'line-width': 3,
          'line-dasharray': [3, 2]
        }
      })

      map.addSource('landmarks', {type: 'geojson', data: {type: 'FeatureCollection', features: []}, cluster: false})
      map.addLayer({id: 'landmark-clusters', type: 'circle', source: 'landmarks', filter: ['has', 'point_count'], paint: {'circle-radius': ['step', ['get', 'point_count'], 14, 30, 19, 100, 24], 'circle-color': '#365b48', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2}})
      map.on('click', 'landmark-clusters', async e => {
        const feature = e.features?.[0]
        if (feature?.geometry.type !== 'Point') return
        try {
          const zoom = await (map.getSource('landmarks') as maplibregl.GeoJSONSource).getClusterExpansionZoom(Number(feature.properties.cluster_id))
          if (!disposed) map.easeTo({center: feature.geometry.coordinates as [number, number], zoom, duration: 900})
        } catch { /* Cluster may have changed during filtering. */ }
      })
      map.addLayer({id: 'landmark-halo', type: 'circle', source: 'landmarks', filter: ['!', ['has', 'point_count']], paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 24], 'circle-color': '#d59a40', 'circle-opacity': 0.18, 'circle-stroke-color': '#d59a40', 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.8, 'circle-pitch-alignment': 'map', 'circle-pitch-scale': 'map'}})
      map.addLayer({id: 'landmark-points', type: 'circle', source: 'landmarks', filter: ['!', ['has', 'point_count']], paint: {'circle-radius': 6, 'circle-color': '#d59a40', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5}})
      map.on('click', 'landmark-points', e => {
        const feature = e.features?.[0]
        if (feature?.geometry.type === 'Point') setActiveLandmark({type:'Feature', geometry: {type:'Point', coordinates: feature.geometry.coordinates as [number, number]}, properties: feature.properties as Landmark['properties']})
      })
      setStatus('3D map initialized')
      setReady(true)
      map.on('moveend', loadVisibleBuildings)
      void loadVisibleBuildings()

      map.on('click', '3d-buildings', (event: maplibregl.MapLayerMouseEvent) => {
        const feature = event.features?.[0]

        if (feature?.properties) {
          setActiveLandmark(null)
          setSelected(feature.properties as Building)
        }
      })

      map.on('mouseenter', '3d-buildings', () => {
        map.getCanvas().style.cursor = 'pointer'
      })

      map.on('mouseleave', '3d-buildings', () => {
        map.getCanvas().style.cursor = ''
      })
    })

    map.on('error', (event) => {
      if ('sourceId' in event && event.sourceId === 'nagpur-elevation') {
        setTerrainError(true)
        setTerrainEnabled(false)
        return
      }
      setStatus('A map resource failed to load')
    })

    const generationState = tourGeneration.current
    return () => {
      disposed = true
      generationState.value++
      window.clearTimeout(tourTimer.current)
      tileRequest?.abort()
      tileCache.clear()
      mapRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current

    if (!ready || !map?.getLayer('3d-buildings')) return

    map.setPaintProperty(
      '3d-buildings',
      'fill-extrusion-color',
      [
        'case',
        selected ? ['all', ['==', ['get', 'osm_id'], selected.osm_id], ['==', ['coalesce', ['get', 'osm_type'], 'way'], selected.osm_type ?? 'way']] : ['==', 1, 0],
        '#c58d59',
        material === 'solar' ? ['case', ['==', ['get', 'solar_kwp'], null], '#999999', ['step', ['to-number', ['get', 'solar_kwp']], '#d9d4a4', 10, '#b4a04b', 50, '#827027', 100, '#514619']] : material === 'architectural' ? '#e8e4db' : material === 'stone' ? '#c5c0b2' : material === 'clay' ? '#b98b70' : [
          'interpolate',
          ['linear'],
          ['get', 'height'],
          0, '#b5b9a8',
          10, '#8daa91',
          25, '#587568',
          60, '#25483e'
        ]
      ]
    )
  }, [selected, ready, material])

  // GPU-native repeating facade prototype; no additional per-window geometry.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('3d-buildings')) return
    if (material !== 'architectural') {
      map.setPaintProperty('3d-buildings', 'fill-extrusion-pattern', undefined)
      return
    }
    const styles = [
      {key: 'facade-residential-v2', wall: '#e5dfd2', glass: '#647b83', columns: 2},
      {key: 'facade-office-v2', wall: '#dce2e1', glass: '#536b75', columns: 4},
      {key: 'facade-tower-v2', wall: '#c9d0d1', glass: '#455e6b', columns: 4},
    ]
    for (const style of styles) {
      if (map.hasImage(style.key)) continue
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 128
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = style.wall
      ctx.fillRect(0, 0, 128, 128)
      const bay = 128 / style.columns
      for (let y = 0; y < 128; y += 32) {
        ctx.fillStyle = '#b4b8b5'
        ctx.fillRect(0, y + 28, 128, 3)
        for (let x = 0; x < 128; x += bay) {
          const w = bay - 10
          ctx.fillStyle = '#a5aaa8'
          ctx.fillRect(x + 4, y + 3, w + 2, 24)
          const glass = ctx.createLinearGradient(x, y, x + bay, y + 24)
          glass.addColorStop(0, '#b1c9d2')
          glass.addColorStop(0.35, style.glass)
          glass.addColorStop(1, '#294958')
          ctx.fillStyle = glass
          ctx.fillRect(x + 6, y + 5, w - 2, 20)
          ctx.fillStyle = '#d9dfdd'
          ctx.fillRect(x + bay / 2, y + 5, 1, 20)
          ctx.fillRect(x + 3, y + 26, w + 4, 2)
        }
      }
      map.addImage(style.key, ctx.getImageData(0, 0, 128, 128), {pixelRatio: 2})
    }
    map.setPaintProperty('3d-buildings', 'fill-extrusion-pattern', [
      'step', ['zoom'], '', 16,
      ['step', ['to-number', ['get', 'height'], 0], styles[0].key, 15, styles[1].key, 35, styles[2].key]
    ])
  }, [ready, material])

  // Sample map render events only while the camera is moving.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !threePreview || !showBuildings || material !== 'architectural') return
    let start = 0
    let frames = 0
    let low = 0
    let high = 0
    let lastChange = -Infinity
    const applyQuality = () => {
      if (!adaptiveQuality || document.hidden || performance.now() - lastChange < 5000) return
      const current = qualityRef.current
      const next = low >= 2 ? Math.max(0, current - 1) : high >= 3 ? Math.min(2, current + 1) : current
      if (next !== current) {
        qualityRef.current = next
        setQualityTier(next)
        lastChange = performance.now()
      }
      low = 0; high = 0
    }
    const reset = () => { start = 0; frames = 0; low = 0; high = 0; setRenderRate(null) }
    const sample = () => {
      if (!map.isMoving() || !map.getLayer('architectural-three-preview') || document.hidden) {
        start = 0; frames = 0
        return
      }
      const now = performance.now()
      if (!start) { start = now; frames = 0; return }
      frames++
      const elapsed = now - start
      if (elapsed >= 1000) {
        const fps = Math.round(frames * 1000 / elapsed)
        setRenderRate(fps)
        low = fps < 30 ? low + 1 : 0
        high = fps >= 50 ? high + 1 : 0
        start = now; frames = 0
      }
    }
    const initialReset = window.requestAnimationFrame(reset)
    map.on('render', sample)
    map.on('movestart', reset)
    map.on('moveend', applyQuality)
    document.addEventListener('visibilitychange', reset)
    return () => {
      window.cancelAnimationFrame(initialReset)
      map.off('render', sample)
      map.off('movestart', reset)
      map.off('moveend', applyQuality)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [ready, threePreview, terrainEnabled, showBuildings, material, adaptiveQuality])

  // Experimental renderer is loaded only on demand; restore the native layer on exit.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !threePreview || !showBuildings || material !== 'architectural') return
    setArchitectureStatus('Loading detailed renderer…')
    let cancelled = false
    const id = 'architectural-three-preview'
    let restore: (() => void) | undefined
    let refresh: (() => void) | undefined
    let activeKeys: string | undefined
    let refreshFrame: number | undefined
    let scheduleRefresh: (() => void) | undefined
    void import('./architecturalLayer').then(({createArchitecturalLayer}) => {
      if (cancelled || mapRef.current !== map) return
      refresh = () => {
        if (map.getZoom() < 16) {
          restore?.()
          restore = undefined
          activeKeys = undefined
          setArchitectureStatus('Standard buildings: zoom to 16 or closer')
          return
        }
        const center = map.getCenter()
        const bounds = map.getBounds()
        const cores = navigator.hardwareConcurrency || 4
        const cpuCeiling = cores <= 4 ? 600 : cores <= 8 ? 1200 : 1800
        // Device memory is a coarse, optional browser hint, not GPU VRAM.
        const memory = (navigator as Navigator & {deviceMemory?: number}).deviceMemory
        const memoryCeiling = typeof memory === 'number' && Number.isFinite(memory) && memory > 0
          ? memory <= 2 ? 300 : memory <= 4 ? 600 : 1800
          : 1800
        const ceiling = Math.min(cpuCeiling, memoryCeiling)
        const baseBudget = Math.min(ceiling, map.getZoom() >= 18 ? 1800 : map.getZoom() >= 17 ? 1200 : 400)
        const budget = Math.max(1, Math.floor(baseBudget * (adaptiveQuality ? [0.4, 0.7, 1][qualityTier] : 1)))
        const groundOffsets = new Map<string, number>()
        const terrainReady = !terrainEnabled || (map.getTerrain() && map.getSource('nagpur-elevation') && map.isSourceLoaded('nagpur-elevation'))
        const candidates = visibleBuildings.flatMap(f => {
          const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
          if (!polygons.length || polygons.some(p => !p.length || p.some(r => r.length < 4 || r.some(v => !Number.isFinite(v[0]) || !Number.isFinite(v[1]) || Math.abs(v[1]) >= 85)))) return []
          const h = Number(f.properties?.height)
          const key = f.properties?.building_id
          const ring = polygons[0][0]
          if (key == null || !Number.isFinite(h) || h <= 0 || h < minHeight || ring.length < 4 || ring.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[1]) >= 85)) return []
          const x = ring.reduce((sum,p) => sum+p[0],0)/ring.length
          const y = ring.reduce((sum,p) => sum+p[1],0)/ring.length
          if (!bounds.contains([x,y])) return []
          return [{f,key:String(key),x,y,distance:(x-center.lng)**2+(y-center.lat)**2}]
        }).sort((a,b) => a.distance-b.distance).slice(0, budget).filter(c => {
          if (!terrainEnabled) return true
          if (!terrainReady) return false
          const ground = map.queryTerrainElevation([c.x,c.y])
          if (typeof ground !== 'number' || !Number.isFinite(ground)) return false
          groundOffsets.set(c.key, Math.round(ground * 10) / 10)
          return true
        })
        // Reuse GPU geometry when the selected building set has not changed.
        const nextKeys = JSON.stringify(candidates.map(c => [c.key, groundOffsets.get(c.key) ?? 0]).sort())
        if (activeKeys === nextKeys && map.getLayer(id)) return
        restore?.()
        restore = undefined
        activeKeys = undefined
        if (!candidates.length) { setArchitectureStatus('Standard buildings: no eligible footprints in view'); return }
        const layers = ['3d-buildings','architectural-roof-caps'].filter(name => map.getLayer(name))
        const filters = layers.map(name => map.getFilter(name))
        restore = () => {
          if (map.getLayer(id)) map.removeLayer(id)
          layers.forEach((name,i) => { if (map.getLayer(name)) map.setFilter(name,filters[i] ?? null) })
        }
        try {
          map.addLayer(createArchitecturalLayer(candidates.map(c => c.f), lighting, solar, sunPath, [center.lng, center.lat], groundOffsets))
          const exclude: maplibregl.FilterSpecification = ['!', ['in', ['to-string',['get','building_id']], ['literal',candidates.map(c=>c.key)]]]
          layers.forEach((name,i) => map.setFilter(name, filters[i] ? (['all', filters[i], exclude] as maplibregl.FilterSpecification) : exclude))
          activeKeys = nextKeys
          setArchitectureStatus(`Detailed layer installed: ${candidates.length} selected footprints`)
          map.triggerRepaint()
        } catch (error) {
          restore?.()
          restore = undefined
          setArchitectureStatus(`Standard buildings: detailed layer failed (${error instanceof Error ? error.message : String(error)})`)
        }
      }
      scheduleRefresh = () => {
        if (refreshFrame !== undefined) return
        refreshFrame = window.requestAnimationFrame(() => {
          refreshFrame = undefined
          if (!cancelled && mapRef.current === map) refresh?.()
        })
      }
      scheduleRefresh()
      map.on('moveend', scheduleRefresh)
      if (terrainEnabled) map.on('idle', scheduleRefresh)
    }).catch((error: unknown) => {
      if (!cancelled && mapRef.current === map) { restore?.(); setArchitectureStatus(`Standard buildings: renderer import failed (${error instanceof Error ? error.message : String(error)})`) }
    })
    return () => {
      cancelled = true
      if (refreshFrame !== undefined) window.cancelAnimationFrame(refreshFrame)
      if (scheduleRefresh) { map.off('moveend', scheduleRefresh); map.off('idle', scheduleRefresh) }
      if (mapRef.current === map) {
        restore?.()
      }
    }
  }, [ready, threePreview, terrainEnabled, showBuildings, material, visibleBuildings, minHeight, lighting, solar, sunPath, adaptiveQuality, qualityTier, architectureRetry, terrainScale])

  // A thin solid cap masks the facade pattern on horizontal roof surfaces.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('3d-buildings')) return
    const id = 'architectural-roof-caps'
    if (!map.getLayer(id)) {
      map.addLayer({
        id, type: 'fill-extrusion', source: 'buildings', minzoom: 16,
        paint: {
          'fill-extrusion-color': ['step', ['to-number', ['get', 'height'], 0], '#d7d0c2', 15, '#e2e1da', 35, '#cbd2d3'],
          'fill-extrusion-base': ['max', 0, ['-', ['to-number', ['get', 'height'], 0], 0.12]],
          'fill-extrusion-height': ['+', ['to-number', ['get', 'height'], 0], 0.06],
          'fill-extrusion-opacity': 1
        }
      })
    }
    map.setLayoutProperty(id, 'visibility', material === 'architectural' && showBuildings ? 'visible' : 'none')
    map.setFilter(id, ['all', ['>', ['get', 'height'], 0], ['>=', ['get', 'height'], minHeight]])
    map.setPaintProperty(id, 'fill-extrusion-opacity', buildingOpacity / 100)
  }, [ready, material, showBuildings, minHeight, buildingOpacity])

  // Illustrative rooftop service cores, restricted to convex, hole-free footprints.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const id = 'architectural-roof-structures'
    const refresh = () => {
      const features: GeoJSON.Feature<GeoJSON.Polygon>[] = []
      if (material === 'architectural' && showBuildings && map.getZoom() >= 17) {
        const bounds = map.getBounds()
        for (const feature of visibleBuildings) {
          if (features.length >= 1200) break
          const h = Number(feature.properties?.height)
          if (!Number.isFinite(h) || h < Math.max(8, minHeight)) continue
          if (feature.geometry.type !== 'Polygon' || feature.geometry.coordinates.length !== 1) continue
          const ring = feature.geometry.coordinates[0].slice(0, -1)
          if (ring.length < 3 || ring.length > 32) continue
          let sign = 0
          let convex = true
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length], c = ring[(i + 2) % ring.length]
            const cross = (b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])
            if (Math.abs(cross) < 1e-15) continue
            if (sign && Math.sign(cross) !== sign) { convex = false; break }
            sign = Math.sign(cross)
          }
          if (!convex || !sign) continue
          const x = ring.reduce((sum,p) => sum+p[0],0)/ring.length
          const y = ring.reduce((sum,p) => sum+p[1],0)/ring.length
          if (!bounds.contains([x,y])) continue
          const width = (Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0])))*111320*Math.cos(y*Math.PI/180)
          const depth = (Math.max(...ring.map(p=>p[1]))-Math.min(...ring.map(p=>p[1])))*111320
          if (Math.min(width,depth) < 9) continue
          const scale = Math.min(0.32, 5 / Math.max(width,depth))
          const core = ring.map(p => [x+(p[0]-x)*scale,y+(p[1]-y)*scale])
          core.push(core[0])
          // Convex inset ring: a continuous parapet with an open roof interior.
          const insetScale = 1 - Math.min(0.18, 0.8 / Math.min(width,depth))
          const outer = ring.map(p => [p[0],p[1]])
          outer.push(outer[0])
          const inner = ring.map(p => [x+(p[0]-x)*insetScale,y+(p[1]-y)*insetScale]).reverse()
          inner.push(inner[0])
          if (features.length < 1199) {
            features.push({type:'Feature',properties:{base:h+0.06,top:h+0.65,kind:'parapet'},geometry:{type:'Polygon',coordinates:[outer,inner]}})
          }

          features.push({type:'Feature',properties:{base:h+0.06,top:h+Math.min(2.5,Math.max(1.2,h*0.08)),kind:'service-core'},geometry:{type:'Polygon',coordinates:[core]}})
        }
      }
      const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {type:'FeatureCollection',features}
      const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined
      if (source) source.setData(data)
      else {
        map.addSource(id,{type:'geojson',data})
        map.addLayer({id,type:'fill-extrusion',source:id,minzoom:17,paint:{'fill-extrusion-color':['match',['get','kind'],'parapet','#e0ddd4','#b5b9b6'],'fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','top'],'fill-extrusion-opacity':1}})
      }
      map.setPaintProperty(id,'fill-extrusion-opacity',buildingOpacity/100)
    }
    refresh()
    map.on('moveend',refresh)
    return () => { map.off('moveend',refresh) }
  }, [ready, material, showBuildings, minHeight, buildingOpacity, visibleBuildings])




  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !measuring) return
    const collect = (event: maplibregl.MapMouseEvent) => {
      const point: [number, number] = [event.lngLat.lng, event.lngLat.lat]
      setMeasurement(previous => previous.length >= 100 ? previous : [...previous, point])
    }
    map.on('click', collect)
    return () => { map.off('click', collect) }
  }, [ready, measuring])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const data: GeoJSON.FeatureCollection = {type: 'FeatureCollection', features: [
      ...measurement.map(point => ({type: 'Feature' as const, properties: {}, geometry: {type: 'Point' as const, coordinates: point}})),
      ...(measurement.length > 1 ? [{type: 'Feature' as const, properties: {}, geometry: {type: 'LineString' as const, coordinates: measurement}}] : [])
    ]}
    const source = map.getSource('distance-measurement') as maplibregl.GeoJSONSource | undefined
    if (source) source.setData(data)
    else {
      map.addSource('distance-measurement', {type: 'geojson', data})
      map.addLayer({id: 'distance-line', type: 'line', source: 'distance-measurement', filter: ['==', '$type', 'LineString'], paint: {'line-color': '#b45309', 'line-width': 4}})
      map.addLayer({id: 'distance-points', type: 'circle', source: 'distance-measurement', filter: ['==', '$type', 'Point'], paint: {'circle-radius': 5, 'circle-color': '#b45309', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2}})
    }
  }, [ready, measurement])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const identities = new Set(filtered.filter(l => l.properties.osm_type === 'way' || l.properties.osm_type === 'relation').map(l => `${l.properties.osm_type}/${l.properties.osm_id}`))
    const names = new Set(filtered.map(l => l.properties.name.trim().toLowerCase()).filter(Boolean))
    const data: GeoJSON.FeatureCollection = {type: 'FeatureCollection', features: showLandmarkVolumes && showLandmarks ? visibleBuildings.filter(feature => {
      const name = String(feature.properties?.name ?? '').trim().toLowerCase()
      const identity = `${feature.properties?.osm_type ?? 'way'}/${feature.properties?.osm_id}`
      return identities.has(identity) || (name.length > 0 && names.has(name))
    }) : []}
    const source = map.getSource('landmark-volumes') as maplibregl.GeoJSONSource | undefined
    if (source) source.setData(data)
    else {
      map.addSource('landmark-volumes', {type: 'geojson', data})
      map.addLayer({id: 'landmark-volumes', type: 'fill-extrusion', source: 'landmark-volumes', minzoom: 14.5, paint: {'fill-extrusion-color': '#c58d59', 'fill-extrusion-height': ['max', 0, ['to-number', ['get', 'height'], 0]], 'fill-extrusion-opacity': 0.85}})
    }
  }, [ready, showLandmarkVolumes, showLandmarks, visibleBuildings, filtered])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const features: GeoJSON.Feature[] = []
    if (showLandmarks && showLandmarkVolumes && activeLandmark && [314142199,297521871].includes(activeLandmark.properties.osm_id)) {
      // Conceptual massing only; dimensions are illustrative, not measured.
      const lon = 79.06696516890108, lat = 21.1281725
      const disk = (radius: number, base: number, height: number, color: string) => {
        const ring = Array.from({length:65}, (_,i) => {
          const angle = (i % 64) * Math.PI / 32
          return [lon + Math.cos(angle)*radius/(111320*Math.cos(lat*Math.PI/180)),lat + Math.sin(angle)*radius/111320]
        })
        features.push({type:'Feature',properties:{base,height,color},geometry:{type:'Polygon',coordinates:[ring]}})
      }
      disk(29,0,4,'#b9ad98')
      disk(25,4,10,'#d9d0bd')
      for (let i=0;i<16;i++) {
        const radius = 24*Math.sqrt(1-(i/16)**2)
        disk(radius,10+i*1.5,10+(i+1)*1.5,'#e6dfcf')
      }
      disk(2,34,37,'#a58b55')
    } else if (showLandmarks && showLandmarkVolumes && activeLandmark?.properties.osm_id === 2533218217) {
      // Conceptual sandstone monument; dimensions are not surveyed.
      const [lon,lat] = activeLandmark.geometry.coordinates
      const column = (radius: number, base: number, height: number, color: string, sides: number) => {
        const ring = Array.from({length:sides+1}, (_,i) => {
          const angle = (i % sides)*2*Math.PI/sides
          return [lon+Math.cos(angle)*radius/(111320*Math.cos(lat*Math.PI/180)),lat+Math.sin(angle)*radius/111320]
        })
        features.push({type:'Feature',properties:{base,height,color},geometry:{type:'Polygon',coordinates:[ring]}})
      }
      column(1.8,0,0.35,'#a99b85',4)
      column(1.1,0.35,0.7,'#c4b49a',8)
      column(0.65,0.7,5,'#cbbba0',8)
      column(0.8,5,5.35,'#b6a58b',8)
    } else if (showLandmarks && showLandmarkVolumes && activeLandmark?.properties.osm_id === 392786028) {
      // Conceptual temple massing, not a measured architectural replica.
      const [lon,lat] = activeLandmark.geometry.coordinates
      const block = (w:number,d:number,base:number,height:number,color:string) => {
        const ring = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[-w/2,-d/2]].map(([x,y]) => [lon+x/(111320*Math.cos(lat*Math.PI/180)),lat+y/111320])
        features.push({type:'Feature',properties:{base,height,color},geometry:{type:'Polygon',coordinates:[ring]}})
      }
      block(38,32,0,1.5,'#b8b6ae')
      block(30,24,1.5,9,'#e7e4db')
      block(34,28,9,10,'#d2cec2')
      block(25,19,10,12,'#e8e5dc')
      block(17,13,12,14,'#d8d5cb')
    } else if (showLandmarks && showLandmarkVolumes && activeLandmark?.properties.osm_id === 13360738966) {
      // Illustrative station massing, not surveyed building geometry.
      const [lon,lat] = activeLandmark.geometry.coordinates
      const block = (x:number,y:number,w:number,d:number,base:number,height:number,color:string) => {
        const ring = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[-w/2,-d/2]].map(([dx,dy]) => [lon+(x+dx)/(111320*Math.cos(lat*Math.PI/180)),lat+(y+dy)/111320])
        features.push({type:'Feature',properties:{base,height,color},geometry:{type:'Polygon',coordinates:[ring]}})
      }
      block(0,0,54,18,0,8,'#b69b83')
      block(0,0,18,20,8,12,'#c7ad94')
      block(-19,0,14,19,8,9,'#786b60')
      block(19,0,14,19,8,9,'#786b60')
      block(0,0,8,8,12,16,'#c7ad94')
    } else if (showLandmarks && showLandmarkVolumes && activeLandmark?.properties.osm_id === 779091475) {
      // Simplified illustrative civic building massing, not measured geometry.
      const [lon,lat] = activeLandmark.geometry.coordinates
      const ring = [[-24,-12],[24,-12],[24,12],[-24,12],[-24,-12]].map(([x,y]) => [lon+x/(111320*Math.cos(lat*Math.PI/180)),lat+y/111320])
      features.push({type:'Feature',properties:{base:0,height:12,color:'#d3c6b2'},geometry:{type:'Polygon',coordinates:[ring]}})
    }
    const data: GeoJSON.FeatureCollection = {type:'FeatureCollection',features}
    const source = map.getSource('conceptual-landmark') as maplibregl.GeoJSONSource | undefined
    if (source) source.setData(data)
    else {
      map.addSource('conceptual-landmark',{type:'geojson',data})
      map.addLayer({id:'conceptual-landmark',type:'fill-extrusion',source:'conceptual-landmark',minzoom:16,paint:{'fill-extrusion-color':['get','color'],'fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','height'],'fill-extrusion-opacity':1}})
    }
  }, [ready,showLandmarks,showLandmarkVolumes,activeLandmark])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !showLandmarkVolumes || !showLandmarks || activeLandmark?.properties.osm_type !== 'way') return
    const id = activeLandmark.properties.osm_id
    if (!Number.isSafeInteger(id) || id <= 0) return
    if (visibleBuildings.some(f => (f.properties?.osm_type ?? 'way') === 'way' && String(f.properties?.osm_id) === String(id))) return
    const controller = new AbortController()
    const query = `[out:json][timeout:15];way(${id})["building"];out geom;`
    fetch('https://overpass-api.de/api/interpreter', {method:'POST',body:new URLSearchParams({data:query}),signal:controller.signal})
      .then(response => {if (!response.ok) throw new Error('Landmark unavailable'); return response.json()})
      .then((responseData: {elements?: {id:number;tags?:Record<string,string>;geometry?:{lat:number;lon:number}[]}[]}) => {
        if (controller.signal.aborted) return
        const item = responseData.elements?.find(e => e.id === id)
        const coordinates = item?.geometry?.map(p => [p.lon,p.lat]) ?? []
        if (coordinates.length < 4 || coordinates.length > 10000 || !coordinates.every(p => p.every(Number.isFinite)) || coordinates[0][0] !== coordinates[coordinates.length-1][0] || coordinates[0][1] !== coordinates[coordinates.length-1][1]) return
        const raw = item?.tags?.height?.trim()
        const measured = raw && /^\\d+(\\.\\d+)?(\\s*m)?$/.test(raw) ? parseFloat(raw) : NaN
        const levels = Number(item?.tags?.['building:levels'])
        const height = Number.isFinite(measured) && measured > 0 && measured <= 1000 ? measured : Number.isFinite(levels) && levels > 0 && levels <= 100 ? levels * 3 : 9
        const data: GeoJSON.FeatureCollection = {type:'FeatureCollection',features:[{type:'Feature',properties:{height},geometry:{type:'Polygon',coordinates:[coordinates]}}]}
        const source = map.getSource('selected-landmark-footprint') as maplibregl.GeoJSONSource | undefined
        if (source) source.setData(data)
        else {
          map.addSource('selected-landmark-footprint',{type:'geojson',data,attribution:'© OpenStreetMap contributors'})
          map.addLayer({id:'selected-landmark-footprint',type:'fill-extrusion',source:'selected-landmark-footprint',paint:{'fill-extrusion-color':'#c58d59','fill-extrusion-height':['get','height'],'fill-extrusion-opacity':0.85}})
        }
      }).catch(() => { /* Existing landmark point remains available. */ })
    return () => {
      controller.abort()
      if (mapRef.current === map) (map.getSource('selected-landmark-footprint') as maplibregl.GeoJSONSource | undefined)?.setData({type:'FeatureCollection',features:[]})
    }
  }, [ready, showLandmarkVolumes, showLandmarks, activeLandmark, visibleBuildings])


  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !geographyMode) return
    const controller = new AbortController()
    const query = `[out:json][timeout:20];(way["highway"~"^(primary|secondary|tertiary|trunk|residential|unclassified|living_street|service)$"](${CORE_BOUNDS.join(',')});way["natural"="water"](${CORE_BOUNDS.join(',')});way["leisure"~"^(park|garden|recreation_ground|pitch)$"](${CORE_BOUNDS.join(',')});way["landuse"~"^(forest|grass)$"](${CORE_BOUNDS.join(',')});way["natural"="wood"](${CORE_BOUNDS.join(',')}););out geom 2500;`
    type GeographyResponse = {elements: {id:number; tags?:Record<string,string>; geometry?:{lat:number;lon:number}[]}[]; remark?:string}
    const cacheKey = 'urbantwin:geography:v1:' + query
    const readCache = (): GeographyResponse | undefined => {
      try {
        const raw = sessionStorage.getItem(cacheKey)
        if (!raw) return
        const cached = JSON.parse(raw) as {savedAt:number; data:GeographyResponse}
        if (!Number.isFinite(cached.savedAt) || Date.now()-cached.savedAt > 30*60*1000 || Date.now()<cached.savedAt || !Array.isArray(cached.data?.elements) || !cached.data.elements.length || cached.data.remark) return
        return cached.data
      } catch { return undefined }
    }
    let geographySource = 'Live OpenStreetMap'
    const loadGeography = async (): Promise<GeographyResponse> => {
      try {
        const response = await fetch(dataUrl(DATA_FILES.geography), {signal:controller.signal})
        if (!response.ok) throw new Error('Snapshot unavailable')
        const local: GeographyResponse = await response.json()
        if (!Array.isArray(local.elements) || !local.elements.length || local.elements.length > 2500 || local.remark || !local.elements.every(e => e && Number.isInteger(e.id) && Array.isArray(e.geometry) && e.geometry.length >= 2 && e.geometry.every(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)))) throw new Error('Invalid snapshot')
        geographySource = 'Bundled OSM snapshot (limited coverage)'
        return local
      } catch (error) {
        if (controller.signal.aborted) throw error
      }
      const cached = readCache()
      if (cached) { geographySource = 'Cached OpenStreetMap'; return cached }
      const request = async (endpoint: string, data: string): Promise<GeographyResponse> => {
        const response = await fetch(endpoint, {method:'POST',body:new URLSearchParams({data}),signal:controller.signal})
        if (!response.ok) throw new Error('Geography HTTP ' + response.status)
        const result: GeographyResponse = await response.json()
        if (!Array.isArray(result.elements) || result.remark) throw new Error('Incomplete geographic response')
        return result
      }
      try {
        const result = await request('https://overpass-api.de/api/interpreter', query)
        if (!controller.signal.aborted && result.elements.length) {
          try { sessionStorage.setItem(cacheKey, JSON.stringify({savedAt:Date.now(),data:result})) } catch { /* Storage unavailable or full: continue without cache. */ }
        }
        return result
      } catch (error) {
        if (controller.signal.aborted) throw error
        const center = map.getCenter()
        const lat = Math.max(CORE_BOUNDS[0], Math.min(CORE_BOUNDS[2], center.lat))
        const lon = Math.max(CORE_BOUNDS[1], Math.min(CORE_BOUNDS[3], center.lng))
        const bbox = [Math.max(CORE_BOUNDS[0],lat-0.015),Math.max(CORE_BOUNDS[1],lon-0.015),Math.min(CORE_BOUNDS[2],lat+0.015),Math.min(CORE_BOUNDS[3],lon+0.015)].join(',')
        const smaller = query.split(CORE_BOUNDS.join(',')).join(bbox)
        setGeographyStatus('Retrying geographic overlay for a smaller area…')
        try {
          return await request('https://overpass.kumi.systems/api/interpreter', smaller)
        } catch (fallbackError) {
          if (controller.signal.aborted) throw fallbackError
          return await request('https://overpass-api.de/api/interpreter', smaller)
        }
      }
    }
    loadGeography()
      .then((data: {elements: {id: number; tags?: Record<string,string>; geometry?: {lat:number;lon:number}[]}[]}) => {
        if (controller.signal.aborted) return
        const features: GeoJSON.Feature[] = []
        for (const item of data.elements.slice(0,2500)) {
          const coords = item.geometry?.map(p => [p.lon,p.lat]) ?? []
          if (coords.length < 2 || !coords.every(p => p.every(Number.isFinite))) continue
          const kind = item.tags?.highway ? 'road' : item.tags?.natural === 'water' ? 'water' : 'green'
          const closed = coords.length >= 4 && coords[0][0] === coords[coords.length-1][0] && coords[0][1] === coords[coords.length-1][1]
          if (kind !== 'road' && !closed) continue
          features.push({type:'Feature', properties:{kind, highway:item.tags?.highway ?? '', osm_id:item.id, landscape:item.tags?.leisure ?? item.tags?.landuse ?? item.tags?.natural ?? ''}, geometry:kind === 'road' ? {type:'LineString',coordinates:coords} : {type:'Polygon',coordinates:[coords]}})
        }
        // Bounded, deterministic illustrative canopy points inside mapped green polygons.
        const canopies: GeoJSON.Feature[] = []
        for (const feature of features) {
          if (feature.properties?.kind !== 'green' || feature.geometry.type !== 'Polygon' || ['pitch','recreation_ground'].includes(feature.properties?.landscape)) continue
          const ring = feature.geometry.coordinates[0]
          const xs = ring.map(p => p[0]), ys = ring.map(p => p[1])
          const minX = Math.min(...xs), maxX = Math.max(...xs)
          const minY = Math.min(...ys), maxY = Math.max(...ys)
          const stepX = Math.max(0.00018, (maxX-minX)/20)
          const stepY = Math.max(0.00018, (maxY-minY)/20)
          for (let x=minX+stepX/2; x<maxX && canopies.length<1800; x+=stepX) {
            for (let y=minY+stepY/2; y<maxY && canopies.length<1800; y+=stepY) {
              let inside = false
              for (let i=0,j=ring.length-1; i<ring.length; j=i++) {
                const [xi,yi]=ring[i], [xj,yj]=ring[j]
                if ((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) inside=!inside
              }
              if (inside) canopies.push({type:'Feature',properties:{kind:'canopy',variant:canopies.length%3},geometry:{type:'Point',coordinates:[x,y]}})
            }
          }
          if (canopies.length>=1800) break
        }
        // Illustrative tree volumes, not surveyed tree locations or heights.
        const treeVolumes: GeoJSON.Feature[] = []
        for (const canopy of canopies) {
          if (canopy.geometry.type !== 'Point') continue
          const [lon,lat] = canopy.geometry.coordinates
          const variant = Number(canopy.properties?.variant ?? 0)
          const height = 5 + variant * 1.5
          const ring = (radius: number) => Array.from({length:13}, (_,i) => {
            const angle = (i % 12) * Math.PI / 6
            return [lon + Math.cos(angle)*radius/(111320*Math.cos(lat*Math.PI/180)), lat + Math.sin(angle)*radius/111320]
          })
          treeVolumes.push({type:'Feature',properties:{kind:'tree-trunk',base:0,height:height*0.45},geometry:{type:'Polygon',coordinates:[ring(0.25)]}})
          treeVolumes.push({type:'Feature',properties:{kind:'tree-crown',variant,base:height*0.35,height:height*0.8},geometry:{type:'Polygon',coordinates:[ring(2.2+variant*0.4)]}})
          treeVolumes.push({type:'Feature',properties:{kind:'tree-top',variant,base:height*0.8,height},geometry:{type:'Polygon',coordinates:[ring(1.4+variant*0.25)]}})
        }
        const collection: GeoJSON.FeatureCollection = {type:'FeatureCollection',features:[...features,...canopies,...treeVolumes]}
        const source = map.getSource('city-geography') as maplibregl.GeoJSONSource | undefined
        if (source) source.setData(collection)
        else {
          map.addSource('city-geography',{type:'geojson',data:collection,attribution:'© OpenStreetMap contributors'})
          map.addLayer({id:'city-geography-areas',type:'fill',source:'city-geography',filter:['in',['get','kind'],['literal',['water','green']]],paint:{'fill-color':['case',['==',['get','kind'],'water'],'#487f96',['match',['get','landscape'],'forest','#66865b','wood','#66865b','park','#9bb786','garden','#b0c58e','pitch','#a9bd94','recreation_ground','#a9bd94','#a5b996']],'fill-opacity':['match',['get','kind'],'water',0.92,0.62],'fill-outline-color':['match',['get','kind'],'water','#477e91','#78956b']}},'3d-buildings')
          map.addLayer({id:'city-geography-shorelines',type:'line',source:'city-geography',minzoom:14,filter:['==',['get','kind'],'water'],paint:{'line-color':'#315e70','line-width':['interpolate',['linear'],['zoom'],14,1,19,3],'line-opacity':0.8}},'3d-buildings')
          map.addLayer({id:'city-geography-water-edge-highlight',type:'line',source:'city-geography',minzoom:16,filter:['==',['get','kind'],'water'],paint:{'line-color':'#a4c8cf','line-width':['interpolate',['linear'],['zoom'],16,0.6,19,1.2],'line-opacity':0.65}},'3d-buildings')
          map.addLayer({id:'city-geography-road-casing',type:'line',source:'city-geography',filter:['==',['get','kind'],'road'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#b0aaa0','line-width':['interpolate',['linear'],['zoom'],13,1.5,17,['match',['get','highway'],'trunk',11,'primary',9,'secondary',8,6],19,['match',['get','highway'],'trunk',20,'primary',17,'secondary',14,10]],'line-opacity':0.9}},'3d-buildings')
          map.addLayer({id:'city-geography-roads',type:'line',source:'city-geography',filter:['==',['get','kind'],'road'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['match',['get','highway'],'trunk','#555b60','primary','#62676a','secondary','#737778','#8b8b84'],'line-width':['interpolate',['linear'],['zoom'],13,1,17,['match',['get','highway'],'trunk',8,'primary',7,'secondary',6,4],19,['match',['get','highway'],'trunk',15,'primary',13,'secondary',10,7]],'line-opacity':0.95}},'3d-buildings')
          map.addLayer({id:'city-geography-canopies',type:'circle',source:'city-geography',minzoom:15,maxzoom:16,filter:['==',['get','kind'],'canopy'],paint:{'circle-color':['match',['get','variant'],0,'#527b43',1,'#698e50','#3e693e'],'circle-radius':['interpolate',['linear'],['zoom'],15,2.5,17,6,19,12],'circle-opacity':0.85,'circle-stroke-color':'#365c35','circle-stroke-width':0.6,'circle-pitch-alignment':'map','circle-pitch-scale':'map'}},'3d-buildings')
          map.addLayer({id:'city-geography-tree-trunks',type:'fill-extrusion',source:'city-geography',minzoom:16,filter:['==',['get','kind'],'tree-trunk'],paint:{'fill-extrusion-color':'#78634c','fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','height'],'fill-extrusion-opacity':1}},'3d-buildings')
          map.addLayer({id:'city-geography-tree-crowns',type:'fill-extrusion',source:'city-geography',minzoom:16,filter:['in',['get','kind'],['literal',['tree-crown','tree-top']]],paint:{'fill-extrusion-color':['match',['get','variant'],0,'#527b43',1,'#698e50','#3e693e'],'fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','height'],'fill-extrusion-opacity':1}},'3d-buildings')
          map.addLayer({id:'city-geography-road-markings',type:'line',source:'city-geography',minzoom:18,filter:['all',['==',['get','kind'],'road'],['in',['get','highway'],['literal',['trunk','primary','secondary']]]],paint:{'line-color':'#f4f0dc','line-width':['interpolate',['linear'],['zoom'],18,0.7,19,1.1],'line-dasharray':[3,3],'line-opacity':0.8}},'3d-buildings')
        }
        setGeographyStatus((geographySource === 'Live OpenStreetMap' ? '' : geographySource + ' · ') + features.length + ' geographic features loaded' + (canopies.length ? ' · ' + canopies.length + ' illustrative canopy markers' : ''))
      }).catch(() => {if (!controller.signal.aborted) setGeographyStatus('Geographic overlay unavailable; base map remains available. Hide and show the overlay to retry.')})
    return () => {
      controller.abort()
      const source = map.getSource('city-geography') as maplibregl.GeoJSONSource | undefined
      source?.setData({type:'FeatureCollection',features:[]})
    }
  }, [ready, geographyMode])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    if (!terrainEnabled) {
      if (map.getLayer('terrain-hillshade')) map.removeLayer('terrain-hillshade')
      if (map.getTerrain()) map.setTerrain(null)
      return
    }
    try {
      if (!map.getSource('nagpur-elevation')) map.addSource('nagpur-elevation', {
        type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize: 256, maxzoom: 15, encoding: 'terrarium',
        attribution: 'Mapzen terrain tiles · AWS Open Data · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Elevation data credits</a>'
      })
      map.setTerrain({source: 'nagpur-elevation', exaggeration: terrainScale})
      if (!map.getLayer('terrain-hillshade')) {
        const before = map.getStyle().layers?.find(layer => layer.type === 'fill-extrusion' || layer.type === 'symbol')?.id
        map.addLayer({id:'terrain-hillshade',type:'hillshade',source:'nagpur-elevation',paint:{
          'hillshade-exaggeration':0.25,
          'hillshade-shadow-color':'#554f45',
          'hillshade-highlight-color':'#f2eee2',
          'hillshade-accent-color':'#777467'
        }}, before)
      }
    } catch {
      const timer = window.setTimeout(() => { setTerrainError(true); setTerrainEnabled(false) }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [ready, terrainEnabled, terrainScale])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !terrainEnabled) return
    const sample = () => {
      if (!map.getTerrain() || !map.isSourceLoaded('nagpur-elevation')) {
        setTerrainSample(null)
        return
      }
      const value = map.queryTerrainElevation(map.getCenter())
      setTerrainSample(typeof value === 'number' && Number.isFinite(value) ? value / terrainScale : null)
    }
    map.on('idle', sample)
    map.on('moveend', sample)
    sample()
    return () => { map.off('idle', sample); map.off('moveend', sample) }
  }, [ready, terrainEnabled, terrainScale])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !terrainEnabled || !showContours) return
    const id = 'terrain-contours'
    const empty: GeoJSON.FeatureCollection = {type:'FeatureCollection',features:[]}
    let lastKey = ''
    const refresh = () => {
      if (!map.getTerrain() || !map.isSourceLoaded('nagpur-elevation')) return
      const c = map.getCenter()
      const key = [c.lng.toFixed(4),c.lat.toFixed(4),map.getZoom().toFixed(1)].join(',')
      if (key === lastKey) return
      const features: GeoJSON.Feature<GeoJSON.LineString>[] = []
      const n = 24, step = 0.00025
      const points = Array.from({length:n+1}, (_,y) => Array.from({length:n+1}, (_,x) => {
        const p: [number,number] = [c.lng+(x-n/2)*step,c.lat+(y-n/2)*step]
        const h = map.queryTerrainElevation(p)
        return {p,h:typeof h === 'number' && Number.isFinite(h) ? h/terrainScale : null}
      }))
      if (points.some(row => row.some(p => p.h === null))) return
      lastKey = key
      for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
        const corners = [points[y][x],points[y][x+1],points[y+1][x+1],points[y+1][x]]
        for (const tri of [[0,1,2],[0,2,3]]) {
          const v = tri.map(i=>corners[i])
          const heights = v.map(p=>p.h as number)
          const low = Math.min(...heights), high = Math.max(...heights)
          for (let level=Math.ceil(low/contourInterval)*contourInterval;level<high;level+=contourInterval) {
            const hits: number[][] = []
            for (let j=0;j<3;j++) {
              const k=(j+1)%3, h1=heights[j], h2=heights[k]
              if ((h1<=level && h2>level)||(h2<=level && h1>level)) {
                const t=(level-h1)/(h2-h1)
                hits.push(v[j].p.map((p,i)=>p+t*(v[k].p[i]-p)))
              }
            }
            if (hits.length===2 && features.length<6000) features.push({type:'Feature',properties:{elevation:level},geometry:{type:'LineString',coordinates:hits}})
          }
        }
      }
      ;(map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({type:'FeatureCollection',features})
    }
    map.addSource(id,{type:'geojson',data:empty})
    map.addLayer({id,type:'line',source:id,paint:{'line-color':'#806c52','line-width':1.2,'line-opacity':0.8}},map.getLayer('3d-buildings')?'3d-buildings':undefined)
    map.on('idle',refresh)
    map.on('moveend',refresh)
    refresh()
    return () => {
      map.off('idle',refresh); map.off('moveend',refresh)
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }, [ready, terrainEnabled, showContours, contourInterval, terrainScale])



  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('3d-buildings')) return
    const presets = {
      day: {color: '#ffffff', intensity: 0.5, position: [1.5, 210, 35] as [number, number, number]},
      warm: {color: '#ffe0b5', intensity: 0.65, position: [1.5, 255, 65] as [number, number, number]},
      soft: {color: '#e5edff', intensity: 0.25, position: [1.5, 180, 20] as [number, number, number]}
    }
    map.setLight({anchor: 'map', ...(lighting === 'solar' ? {color: solar.elevation > 0 ? '#fff4df' : '#a5b8db', intensity: Math.max(0.08, 0.7 * Math.sin(Math.max(0, solar.elevation) * Math.PI / 180)), position: [1.5, solar.azimuth, 90 - Math.max(0, solar.elevation)] as [number, number, number]} : presets[lighting])})
    map.setPaintProperty('3d-buildings', 'fill-extrusion-opacity', buildingOpacity / 100)
  }, [ready, lighting, buildingOpacity, solar])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('landmark-points')) return
    const source = map.getSource('landmarks') as maplibregl.GeoJSONSource
    source.setData({type:'FeatureCollection', features: showLandmarks && activeLandmark ? [activeLandmark] : []})
    map.setLayoutProperty('landmark-points','visibility',showLandmarks ? 'visible' : 'none')
    map.setLayoutProperty('landmark-halo','visibility',showLandmarks ? 'visible' : 'none')
      map.setLayoutProperty('landmark-clusters','visibility','none')
  }, [ready, activeLandmark, showLandmarks])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('city-title-trial')) return
    map.setLayoutProperty('city-title-trial', 'visibility', showCityTitle ? 'visible' : 'none')
    map.setPaintProperty('city-title-trial', 'fill-extrusion-height', titleHeight + 18)
    map.setPaintProperty('city-title-trial', 'fill-extrusion-base', titleHeight)
    map.setPaintProperty('city-title-trial', 'fill-extrusion-color', titleColor)
  }, [ready, showCityTitle, titleHeight, titleColor])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource('building-shadows')) return
    const source = map.getSource('building-shadows') as maplibregl.GeoJSONSource
    const features: GeoJSON.Feature<GeoJSON.Polygon>[] = []
    if (showShadows && showBuildings && lighting === 'solar' && solar.elevation >= 5) {
      const angle = solar.azimuth * Math.PI / 180
      const tangent = Math.tan(solar.elevation * Math.PI / 180)
      for (const f of visibleBuildings.slice(0, 2000)) {
        const height = Number(f.properties?.height)
        if (!Number.isFinite(height) || height <= 0 || height < minHeight) continue
        const length = Math.min(250, height / tangent)
        const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
        for (const polygon of polygons) {
          const ring = polygon[0]
          if (!ring || ring.length < 4 || !ring.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[1]) < 85)) continue
          const dx = -Math.sin(angle) * length / (111320 * Math.cos(ring[0][1] * Math.PI / 180))
          const dy = -Math.cos(angle) * length / 111320
          const shifted = ring.map(p => [p[0] + dx, p[1] + dy])
          for (let i = 1; i < ring.length && features.length < 30000; i++) {
            features.push({type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [[ring[i-1], ring[i], shifted[i], shifted[i-1], ring[i-1]]]}})
          }
          if (features.length < 30000) features.push({type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [shifted]}})
        }
        if (features.length >= 30000) break
      }
    }
    source.setData({type: 'FeatureCollection', features})
  }, [ready, showShadows, showBuildings, lighting, solar, visibleBuildings, minHeight])

  function stopTour() {
    tourGeneration.current.value++
    window.clearTimeout(tourTimer.current)
    setTourStep(-1)
    setTourLabel('')
    mapRef.current?.stop()
  }

  function startTour(mode: 'city' | 'landmarks' = 'city') {
    const map = mapRef.current
    if (!map || !ready) return
    stopTour()
    const stops: (typeof tourStops[number] & {landmark?: Landmark})[] = mode === 'landmarks' ? landmarkTourStops : tourStops
    if (!stops.length) return
    if (mode === 'landmarks') { setShowLandmarks(true); setShowLandmarkVolumes(true); setSelected(null) }
    const generation = tourGeneration.current.value
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const advance = (index: number) => {
      if (generation !== tourGeneration.current.value || mapRef.current !== map) return
      if (index >= stops.length) { setTourStep(-1); setTourLabel('Tour complete'); return }
      setTourStep(index)
      const {center, zoom, pitch, bearing, landmark, name} = stops[index]
      setTourLabel(`${index + 1}/${stops.length} · ${name}`)
      if (landmark) setActiveLandmark(landmark)
      const view = {center, zoom: landmark ? Math.max(zoom, 17.5) : zoom, pitch: landmark ? 55 : pitch, bearing}
      if (reduced) map.jumpTo(view)
      else map.flyTo({...view, duration: 3200, curve: 1.35})
      tourTimer.current = window.setTimeout(() => advance(index + 1), reduced ? 3500 : 8500)
    }
    advance(0)
  }

  function locateBuilding(building: SearchBuilding) {
    stopTour()
    const map = mapRef.current
    if (!map?.getLayer('3d-buildings')) return

    map.setLayoutProperty(
      '3d-buildings', 'visibility', 'visible'
    )
    map.setFilter('3d-buildings', null)

    setShowBuildings(true)
    setMinHeight(0)
    setActiveLandmark(null)
    setSelected(building)

    map.flyTo({
      center: [building.longitude, building.latitude],
      zoom: 17.5,
      pitch: 50,
      bearing: -25,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1600
    })
  }

  function changeCamera(pitch: number, zoom: number) {
    stopTour()
    mapRef.current?.easeTo({
      pitch,
      zoom,
      bearing: pitch === 0 ? 0 : -25,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200
    })
  }

  function toggleBuildings() {
    const map = mapRef.current
    if (!map?.getLayer('3d-buildings')) return

    const next = !showBuildings
    map.setLayoutProperty(
      '3d-buildings',
      'visibility',
      next ? 'visible' : 'none'
    )
    setShowBuildings(next)
  }

  function filterHeight(value: number) {
    const map = mapRef.current
    if (!map?.getLayer('3d-buildings')) return

    map.setFilter('3d-buildings', [
      '>=', ['get', 'height'], value
    ])
    setMinHeight(value)
  }

  return (
    <div className="spatial-studio" onPointerDownCapture={e => { if (tourStep >= 0 && !(e.target as HTMLElement).closest('[data-tour-controls]')) stopTour() }} onKeyDownCapture={e => { if (tourStep >= 0 && e.key === 'Escape') stopTour() }} onWheelCapture={() => { if (tourStep >= 0) stopTour() }}>
      <aside className="spatial-tools" aria-label="Spatial exploration controls">
        <button disabled={!ready} onClick={() => { setMaterial('architectural'); setThreePreview(true); setTerrainEnabled(false); setShowBuildings(true); changeCamera(60, 18) }}>Explore detailed architecture</button>
        <p style={{margin:'4px 0',fontSize:'0.8rem'}}>Detailed facades appear from zoom 16. Building models are illustrative, not surveyed replicas.</p>
        <div className="advanced-controls" style={{gap:8,padding:10}}>
          <h3 style={{margin:0}}>Quick visualization</h3>
          <p role="status" style={{margin:0,fontSize:'0.8rem',overflowWrap:'anywhere'}}>{!ready ? 'Waiting for map' : !showBuildings ? 'Buildings hidden' : material !== 'architectural' || !threePreview ? 'Standard building rendering' : architectureStatus}</p>
          {ready && threePreview && material === 'architectural' && showBuildings && architectureStatus.includes('failed') && <button onClick={() => setArchitectureRetry(n => n + 1)}>Retry detailed renderer</button>}
          {geographyMode && <p role="status" style={{margin:0,fontSize:'0.8rem'}}>{geographyStatus}</p>}
          <label>Building appearance<select value={material} onChange={e => setMaterial(e.target.value as typeof material)}><option value="architectural">Architectural facade</option><option value="height">Height analysis</option><option value="solar">Rooftop solar capacity</option><option value="stone">Architectural stone</option><option value="clay">Clay model</option></select></label>
          <label>Historical satellite overlay
            <select disabled={!ready} value={satelliteLayer} onChange={e=>{setSatelliteStatus('Loading historical grid…');setSatelliteLayer(e.target.value as typeof satelliteLayer)}}>
              <option value="off">Off</option><option value="ndvi">Vegetation (NDVI)</option><option value="heat">Surface temperature</option><option value="landcover">Land cover</option>
            </select>
          </label>
          {satelliteLayer!=='off'&&<div aria-label="Satellite overlay legend">
            {(satelliteLayer==='ndvi'?[['#64748b','Below 0'],['#d9c57a','0 to below 0.3'],['#78a65a','0.3 to below 0.6'],['#21643b','0.6 to 1']]:satelliteLayer==='heat'?[['#2563eb','Below 27 °C'],['#65a5c8','27 to below 29 °C'],['#eab308','29 to below 31 °C'],['#f97316','31 to below 33 °C'],['#b91c1c','33 °C and above']]:[['#006400','Tree cover'],['#ffbb22','Shrubland'],['#ffff4c','Grassland'],['#f096ff','Cropland'],['#fa0000','Built-up'],['#b4b4b4','Bare / sparse'],['#f0f0f0','Snow / ice'],['#0064c8','Water'],['#0096a0','Herbaceous wetland'],['#00cf75','Mangroves'],['#fae6a0','Moss / lichen']]).concat([['#9ca3af','Unavailable or ambiguous']]).map(([color,label])=><div key={label}><span aria-hidden="true" style={{display:'inline-block',width:12,height:12,background:color,marginRight:6}}/>{label}</div>)}
          </div>}
          {satelliteLayer!=='off'&&<p role="status">{satelliteStatus} · Historical research data, not live conditions. Grey indicates unavailable or ambiguous values. See satellite dashboard for detailed legends and provenance.</p>}
          <button disabled={!ready} aria-pressed={geographyMode} onClick={() => {setGeographyStatus(geographyMode ? '' : 'Loading geographic features…'); setGeographyMode(!geographyMode)}}>{geographyMode ? 'Hide geographic overlay' : 'Show roads and landscape'}</button>
          <div role="group" aria-label="Camera presets" style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:6}}>
            <h4 style={{gridColumn:'1 / -1',margin:0}}>Camera presets</h4>
            <button disabled={!ready} onClick={() => {
              stopTour()
              mapRef.current?.flyTo({center: CITY_LNGLAT, zoom: 11.5, pitch: 0, bearing: 0, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200})
            }}>City overview</button>
            <button disabled={!ready} onClick={() => changeCamera(0, 15)}>Top-down overview</button>
            <button disabled={!ready} onClick={() => changeCamera(50, 16)}>Aerial view</button>
            <button disabled={!ready} onClick={() => changeCamera(65, 17.5)}>Low-angle view</button>
          </div>
        </div>
      <BuildingSearch
        onSelect={locateBuilding}
        disabled={!ready}
      />

      <div className="advanced-controls">
        <h3>Landmarks · {landmarks.length} OSM records</h3>
        {landmarkError && <p role="alert">{landmarkError}</p>}
        <label><input type="checkbox" checked={showLandmarks} onChange={e => { setShowLandmarks(e.target.checked); if (!e.target.checked) setActiveLandmark(null) }}/> Show selected landmark</label>
        <label>Search landmarks<input value={search} onChange={e => { setSearch(e.target.value); setActiveLandmark(null) }} placeholder="Landmark name or OSM ID"/></label>
        <label>Category<select value={category} onChange={e => { setCategory(e.target.value); setActiveLandmark(null) }}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label><input type="checkbox" checked={showLandmarkVolumes} disabled={!ready || !showLandmarks} onChange={e => setShowLandmarkVolumes(e.target.checked)}/> Highlight landmark building volumes</label>
        {showLandmarkVolumes && <p>Matches loaded OSM building footprints by way/relation ID or exact name. Selected building ways can retrieve missing footprints from Overpass. Heights may be estimated; not detailed architectural replicas. Selecting Deekshabhoomi, Zero Mile Stone or Dragon Palace Temple also displays conceptual landmark geometry at zoom 16+.</p>}
        <p>{filtered.length} matching records</p>
        {(search || category) && <button onClick={() => {setSearch(''); setCategory(''); setActiveLandmark(null)}}>Clear filters</button>}
        {(search || category) && filtered.length === 0 && <p>No matching landmarks in the available OSM dataset.</p>}
        {(search || category) && <div>{filtered.slice(0,10).map(l => <button key={`${l.properties.osm_type ?? 'node'}/${l.properties.osm_id}`} disabled={!ready} onClick={() => {setShowLandmarks(true); setShowLandmarkVolumes(true); setActiveLandmark(l); mapRef.current?.flyTo({center:l.geometry.coordinates,zoom:17.5,pitch:50,duration:1200})}}>{l.properties.name}</button>)}</div>}
        {activeLandmark && <article><strong>{activeLandmark.properties.name}</strong><p>{activeLandmark.properties.category} · {activeLandmark.geometry.coordinates.join(', ')}</p><a href={`https://www.openstreetmap.org/${activeLandmark.properties.osm_type ?? 'node'}/${activeLandmark.properties.osm_id}`} target="_blank" rel="noreferrer">View OSM record</a> <button onClick={() => setActiveLandmark(null)}>Close</button></article>}
        <p>© OpenStreetMap contributors · ODbL 1.0 · Locations not independently verified.</p>
      </div>
      <div className="advanced-controls">
        <h3>3D Visualization Controls</h3>
        <label>Building material<select value={material} onChange={e => setMaterial(e.target.value as typeof material)}><option value="height">Height analysis</option><option value="solar">Rooftop solar capacity</option><option value="stone">Architectural stone</option><option value="clay">Clay model</option><option value="architectural">Architectural facade</option></select></label>
        {material === 'architectural' && threePreview && showBuildings && <label><input type="checkbox" checked={adaptiveQuality} onChange={e => { setAdaptiveQuality(e.target.checked); qualityRef.current = 2; setQualityTier(2) }}/> Adaptive detail ({adaptiveQuality ? ['Performance', 'Balanced', 'High'][qualityTier] : 'Manual'})</label>}
        {material === 'architectural' && threePreview && showBuildings && <span aria-live="off">Map render rate: {renderRate === null ? 'Move the map to sample' : renderRate + ' FPS (last movement sample)'}</span>}
        {material === 'architectural' && <label><input type="checkbox" checked={threePreview} disabled={!showBuildings} onChange={e => setThreePreview(e.target.checked)}/> Detailed 3D facades near camera (up to 1,800 meshes depending on zoom, CPU and reported memory; native buildings elsewhere)</label>}
        <label>Lighting<select value={lighting} onChange={e => setLighting(e.target.value as typeof lighting)}><option value="day">Daylight</option><option value="warm">Warm directional light</option><option value="soft">Soft light</option><option value="solar">Solar position (IST)</option></select></label>
        {lighting === 'solar' && <div><label>Solar date<input type="date" value={solarDate} onChange={e => {if (e.target.value) setSolarDate(e.target.value)}}/></label><label>Local solar preview time (IST)<input type="range" min={0} max={23.75} step={0.25} value={solarHour} onChange={e => setSolarHour(Number(e.target.value))}/></label><p>{String(Math.floor(solarHour)).padStart(2, '0')}:{String(Math.round((solarHour % 1) * 60)).padStart(2, '0')} IST · Sun elevation {solar.elevation.toFixed(1)}° · Azimuth {solar.azimuth.toFixed(1)}° · {solar.elevation > 0 ? 'Above horizon' : 'Below horizon'}</p><svg viewBox="0 0 240 94" role="img" aria-label="Daily solar elevation trajectory in IST" style={{width:'100%',maxWidth:320}}><path d="M 12 72 H 228" stroke="currentColor" opacity={0.4}/><polyline fill="none" stroke="#c58d59" strokeWidth={2} strokeDasharray="3 3" points={sunPath.map((p,i) => (12+i*216/96)+','+(72-Math.max(0,p.elevation)*60/90)).join(' ')}/>{solar.elevation > 0 && <circle cx={12+solarHour*9} cy={72-solar.elevation*60/90} r={5} fill="#e6ad46"/>}<g fill="currentColor" fontSize={9}><text x={12} y={86}>00</text><text x={66} y={86}>06</text><text x={120} y={86}>12</text><text x={174} y={86}>18</text><text x={218} y={86}>24</text></g></svg><p>Approximate astronomical position for {CITY.studyArea}. Lighting and optional approximate footprint shadow preview; no irradiance simulation.</p></div>}
        {lighting === 'solar' && <><label><input type="checkbox" checked={showShadows} disabled={terrainEnabled} onChange={e => setShowShadows(e.target.checked)}/> Show approximate building shadows</label>{showShadows && <p>{solar.elevation < 5 ? 'Shadows hidden below 5° solar elevation.' : 'Illustrative flat-ground shadows at zoom 14.5+; limited to 2,000 loaded buildings, 30,000 polygons and 250 m shadow length. No terrain or occlusion modelling.'}</p>}</>}
        <div>
          <h4>Terrain elevation</h4>
          <label><input type="checkbox" disabled={!ready} checked={terrainEnabled} onChange={e => {setTerrainError(false); setTerrainEnabled(e.target.checked); if (e.target.checked) setShowShadows(false)}}/> Enable 3D terrain</label>
          {terrainEnabled && <label>Terrain exaggeration · {terrainScale.toFixed(1)}×<input type="range" min={1} max={2} step={0.25} value={terrainScale} onChange={e => setTerrainScale(Number(e.target.value))}/></label>}
          {terrainEnabled && <><label><input type="checkbox" checked={showContours} onChange={e=>setShowContours(e.target.checked)}/> Local elevation contours</label>{showContours && <><label>Contour interval <select value={contourInterval} onChange={e=>setContourInterval(Number(e.target.value))}>{[5,10,20].map(n=><option key={n} value={n}>{n} m</option>)}</select></label><p>Approximate DEM contours near map centre; not surveyed elevations.</p></>}</>}
          <label><input type="checkbox" checked={showWeather} onChange={e=>{setWeather(null);setWeatherStatus(e.target.checked?'Loading weather model…':'');setShowWeather(e.target.checked)}}/> Regional weather</label>
          {showWeather && <section aria-label="Regional weather"><p role="status">{weatherStatus}</p><p>{weather?.source ?? 'Open-Meteo / MET Norway'} modeled conditions near {CITY.studyArea}; not station observations or street-level measurements.</p>{weather && <><p>{new Date(weather.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p><dl>{[['temperature_2m','Temperature'],['relative_humidity_2m','Humidity'],['wind_speed_10m','Wind speed'],['wind_direction_10m','Wind from (degrees clockwise from north)'],['precipitation','Precipitation']].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{typeof weather.values[key]==='number' && Number.isFinite(weather.values[key]) ? weather.values[key]?.toFixed(1)+' '+weather.units[key] : 'Unavailable'}</dd></div>)}</dl><div style={{display:'grid',gap:8}}>
            {(() => {
              const direction = weather.values.wind_direction_10m
              const speed = weather.values.wind_speed_10m
              const valid = typeof direction === 'number' && Number.isFinite(direction) && direction >= 0 && direction <= 360
              const calm = speed === 0
              const compass = valid ? ['N','NE','E','SE','S','SW','W','NW'][Math.round(direction / 45) % 8] : 'Unavailable'
              return <div style={{display:'flex',alignItems:'center',gap:12}}><svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={calm?'Calm wind':valid?'Wind from '+compass:'Wind direction unavailable'}><circle cx="42" cy="42" r="30" fill="none" stroke="currentColor" opacity=".5"/><g fill="currentColor" fontSize="9" textAnchor="middle"><text x="42" y="9">N</text><text x="79" y="45">E</text><text x="42" y="82">S</text><text x="5" y="45">W</text></g>{valid && !calm && <g transform={'rotate('+direction+' 42 42)'}><path d="M42 18 L35 31 L42 27 L49 31 Z" fill="currentColor"/><path d="M42 27 V59" stroke="currentColor" strokeWidth="2"/></g>}</svg><div><strong>{calm?'Calm':valid?'From '+compass:'Direction unavailable'}</strong><div>North-up compass; arrow points toward wind origin.</div></div></div>
            })()}
            {weather.source.startsWith('MET Norway') && <div>Next-hour precipitation forecast: <strong>{typeof weather.values.precipitation_next_1h_mm === 'number' && Number.isFinite(weather.values.precipitation_next_1h_mm)?weather.values.precipitation_next_1h_mm.toFixed(1)+' mm':'Unavailable'}</strong></div>}
          </div><small>{weather.source.startsWith('MET Norway') ? 'Next-hour precipitation amount is a forecast; preceding-interval precipitation is unavailable from this fallback.' : weather.values.precipitation != null ? 'Precipitation total for the preceding '+weather.interval_seconds/60+' minutes.' : 'Precipitation unavailable.'} Independent of hypothetical flood inputs.</small></>}</section>}
          <label><input type="checkbox" checked={showEnvironment} onChange={e=>{setEnvironment(null);setEnvironmentStatus(e.target.checked?'Loading regional model…':'');setShowEnvironment(e.target.checked)}}/> Regional air quality</label>
          {showEnvironment && <section aria-label="Regional air quality"><p role="status">{environmentStatus}</p><p>Open-Meteo / CAMS global · Approx. 45 km model resolution. Not street-level pollution, station observations or Indian AQI.</p>{environment && environmentFrame && <><label>Model time (IST)<input aria-label="Environmental model time" type="range" min={0} max={environment.frames.length-1} value={environmentIndex} disabled={environment.frames.length<2} onChange={e=>setEnvironmentIndex(Number(e.target.value))}/></label><p>{new Date(environmentFrame.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {environmentIndex+1}/{environment.frames.length}</p><label>Pollutant <select value={environmentField} onChange={e=>setEnvironmentField(e.target.value)}>{[['pm2_5','PM2.5'],['pm10','PM10'],['carbon_monoxide','CO'],['nitrogen_dioxide','NO₂'],['sulphur_dioxide','SO₂'],['ozone','O₃']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><p><strong>{environmentFrame.values[environmentField]?.toFixed(1) ?? 'Unavailable'}</strong> {environmentFrame.values[environmentField] != null ? environment.unit : ''}</p>{environmentValues.length>0 ? <figure style={{margin:'12px 0'}}><figcaption>Modeled concentration over time · {environment.unit}</figcaption><svg viewBox="0 0 240 108" width="100%" role="img" aria-label="Selected pollutant concentration trend; missing values are gaps"><line x1="12" y1="92" x2="228" y2="92" stroke="currentColor" opacity=".35"/><line x1="12" y1="16" x2="228" y2="16" stroke="currentColor" opacity=".2"/><path d={environmentPath} fill="none" stroke="#a78bfa" strokeWidth="2"/>{environmentSeries.map((point,index)=>point.value != null && (index===0 || environmentSeries[index-1].value==null) && (index===environmentSeries.length-1 || environmentSeries[index+1].value==null) ? <circle key={index} cx={environmentX(point.time)} cy={environmentY(point.value)} r="2" fill="#a78bfa"/> : null)}<line x1={environmentX(Date.parse(environmentFrame.time))} x2={environmentX(Date.parse(environmentFrame.time))} y1="12" y2="92" stroke="currentColor" strokeDasharray="3 3"/>{environmentFrame.values[environmentField]!=null && <circle cx={environmentX(Date.parse(environmentFrame.time))} cy={environmentY(environmentFrame.values[environmentField] as number)} r="4" fill="#a78bfa" stroke="currentColor"/>}</svg><p>Range: {environmentMin.toFixed(1)} to {environmentMax.toFixed(1)} {environment.unit} · {environmentValues.length}/{environmentSeries.length} valid samples</p><small>Relative concentration trend, not an AQI or health-risk classification.</small></figure> : <p>No valid samples for this pollutant.</p>}<dl>{[['pm2_5','PM2.5'],['pm10','PM10'],['carbon_monoxide','CO'],['nitrogen_dioxide','NO₂'],['sulphur_dioxide','SO₂'],['ozone','O₃']].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{environmentFrame.values[key]?.toFixed(1) ?? 'Unavailable'} {environmentFrame.values[key] != null ? environment.unit : ''}</dd></div>)}</dl></>}</section>}
          <label><input type="checkbox" checked={showTraffic} disabled={!ready || showFloodRisk} onChange={e=>{setShowTraffic(e.target.checked); setTrafficPlaying(false); if(e.target.checked && !trafficData) setTrafficStatus('Loading simulation…')}}/> Show simulated traffic congestion</label>
          {showTraffic && <>{trafficData && !showFloodRisk && <><label>Simulation interval {trafficMinute + 1} / {trafficData.frames.length}<input aria-label="Simulation interval" type="range" min={0} max={trafficData.frames.length-1} value={trafficMinute} onChange={e=>{setTrafficPlaying(false); setTrafficMinute(Number(e.target.value))}}/></label><div><button type="button" disabled={trafficData.frames.length < 2} onClick={()=>{if(trafficPlaying){setTrafficPlaying(false)}else{if(trafficMinute >= trafficData.frames.length-1) setTrafficMinute(0); setTrafficPlaying(true)}}}>{trafficPlaying ? 'Pause' : 'Play'}</button> <button type="button" onClick={()=>{setTrafficPlaying(false); setTrafficMinute(0)}}>Restart</button></div><label>Playback speed <select value={trafficPlaybackSpeed} onChange={e=>setTrafficPlaybackSpeed(Number(e.target.value))}>{[0.5,1,2].map(speed=><option key={speed} value={speed}>{speed}×</option>)}</select></label><p>1× advances one simulation interval per second.</p><label><input type="checkbox" checked={showVehicles} onChange={e=>setShowVehicles(e.target.checked)}/> Illustrative moving vehicle markers</label>{showVehicles && <p>Up to 120 sampled road markers at zoom 14 or above. Motion is schematic, not individual SUMO trajectories or measured speeds.</p>}</>}<p role="status">{showFloodRisk ? 'Traffic hidden while flood overlay is active.' : trafficStatus}</p><p>SUMO replay; not live traffic. Green: smooth; amber: moderate; red: severe. Unmatched roads omitted.</p></>}
          <label><input type="checkbox" checked={showFloodRisk} disabled={!ready} onChange={e=>{setShowFloodRisk(e.target.checked); setTrafficPlaying(false)}}/> Show modeled flood susceptibility</label>
          {showFloodRisk && <><p role="status">{floodStatus}</p><p>Hypothetical scenario: 50 mm/h for 120 min; drainage 10 mm/h; runoff coefficient 0.8. Index only, not inundation depth or safe travel advice.</p><p>Index: <span style={{color:'#16a34a'}}>0–19</span> · <span style={{color:'#eab308'}}>20–39</span> · <span style={{color:'#ea580c'}}>40–59</span> · <span style={{color:'#dc2626'}}>60–100</span>. Unmatched roads omitted.</p></>}
          {terrainEnabled && <p>Map centre elevation estimate: {terrainSample === null ? 'Waiting for elevation tiles' : Math.round(terrainSample) + ' m'} (DEM preview)</p>}
          {terrainError && <p role="status">Elevation unavailable. Flat map restored; retry when connected.</p>}
          <p>Mapzen / AWS Open Data elevation. Visual preview only; not surveyed elevation or flood analysis.</p>
        </div>
        <div>
          <h4>Geographic features</h4>
          <label><input type="checkbox" disabled={!ready} checked={geographyMode} onChange={e => {setGeographyStatus(e.target.checked ? 'Loading geographic features…' : ''); setGeographyMode(e.target.checked)}}/> Roads, water, parks and vegetation</label>

          <p>Optional OSM overlay for {CITY.studyArea}, capped at 2,500 ways; not complete city coverage. Road widths and dashed center markings are illustrative, not surveyed lane layouts.</p>
        </div>
        <div>
          <h4>Distance measurement</h4>
          <button disabled={!ready} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}>{measuring ? 'Finish measurement' : 'Measure distance'}</button>
          <button disabled={!measurement.length} onClick={() => setMeasurement([])}>Clear measurement</button>
          <button disabled={!measurement.length} onClick={() => setMeasurement(points => points.slice(0, -1))}>Undo point</button>
          <p>{measurement.length} points · {distance >= 1000 ? (distance / 1000).toFixed(2) + ' km' : distance.toFixed(1) + ' m'}</p>
          <p>Click map locations to measure a path (up to 100 points). Horizontal geodesic distance, not terrain-following or surveyed distance.</p>
        </div>
        <label>Building opacity · {buildingOpacity}%<input type="range" min={25} max={100} step={5} value={buildingOpacity} onChange={e => setBuildingOpacity(Number(e.target.value))}/></label>
        <button onClick={() => {setMaterial('architectural'); setThreePreview(true); setLighting('day'); setBuildingOpacity(85); setShowShadows(false); setTerrainEnabled(false); setTerrainScale(1); setTerrainError(false)}}>Reset appearance</button>
        <p>Illustrative materials and lighting; not surveyed facade colours or validated shadow analysis.</p>
        <div data-tour-controls>
          <h4>Cinematic city tour</h4>
          <button disabled={!ready || tourStep >= 0} onClick={() => startTour()}>Start city tour</button>
          <button disabled={!ready || tourStep >= 0 || !landmarkTourStops.length} onClick={() => startTour('landmarks')}>Tour matching landmarks ({landmarkTourStops.length})</button>
          <button disabled={tourStep < 0} onClick={stopTour}>Stop tour</button>
          <p role="status">{tourLabel || 'Explore four viewpoints or up to six matching OSM landmarks.'}</p>
        </div>
        <button disabled={!ready} aria-pressed={showCityTitle} onClick={() => {
          if (!showCityTitle) mapRef.current?.flyTo({center: CITY_LNGLAT, zoom: 15.5, pitch: 45, bearing: 0, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200})
          setShowCityTitle(!showCityTitle)
        }}>{showCityTitle ? 'Hide' : 'Show'} 3D {CITY_TITLE} title</button>
        {showCityTitle && <div><label>Title elevation · {titleHeight} m<input aria-label="Title elevation" type="range" min={100} max={250} step={10} value={titleHeight} onChange={e => setTitleHeight(Number(e.target.value))}/></label><label>Title finish<select value={titleColor} onChange={e => setTitleColor(e.target.value)}><option value="#c58d59">Bronze</option><option value="#e6e4dc">Ivory</option><option value="#365b48">Forest green</option></select></label><button onClick={() => {setTitleHeight(100); setTitleColor('#c58d59')}}>Reset title</button><p>Decorative trial lettering · not a real structure · visible at zoom 13–17.</p></div>}

        <div className="map-controls">
          <button
            disabled={!ready}
            onClick={() => {
              mapRef.current?.fitBounds(
                [[PILOT_BOUNDS[1], PILOT_BOUNDS[0]], [PILOT_BOUNDS[3], PILOT_BOUNDS[2]]],
                {
                  padding: 40,
                  pitch: 0,
                  bearing: 0,
                  duration: 1200
                }
              )
            }}
          >
            Study Area
          </button>
          <button disabled={!ready} onClick={() => mapRef.current?.flyTo({center:CITY_LNGLAT,zoom:11.5,pitch:0,bearing:0})}>City overview</button>
          <p>Expanded OSM building coverage loads as you navigate. The outlined area remains the original research pilot.</p>

          <button disabled={!ready}
            onClick={() => changeCamera(0, 14.5)}>
            Top-down
          </button>

          <button disabled={!ready}
            onClick={() => changeCamera(50, 16)}>
            Aerial View
          </button>

          <button disabled={!ready}
            onClick={() => changeCamera(65, 17.5)}>
            Low-angle View
          </button>

          <button disabled={!ready}
            onClick={toggleBuildings}>
            {showBuildings ? 'Hide Buildings' : 'Show Buildings'}
          </button>
        </div>

        <label>
          Minimum building height: {minHeight} m
          <input
            type="range"
            min="0"
            max="50"
            step="1"
            disabled={!ready}
            value={minHeight}
            onChange={e => filterHeight(Number(e.target.value))}
          />
        </label>
      </div>
      </aside>
      <div className="spatial-canvas">
      <p role="status">{status}</p>

      <div style={{position:"relative"}}>
      <div
        ref={container}
        style={{
          width: '100%',
          height: 'clamp(420px, 68vh, 850px)',
          borderRadius: '3px',
          overflow: 'hidden'
        }}
      />
      {showWeather && <div aria-label="Regional wind compass" style={{position:'absolute',top:12,left:12,zIndex:2,pointerEvents:'none',background:'#20372e',color:'#f5f4ef',border:'1px solid #718579',borderRadius:4,padding:8,textAlign:'center',maxWidth:150,fontSize:12}}>
        <strong>Regional wind</strong>
        {(() => {
          const direction = weather?.values.wind_direction_10m
          const speed = weather?.values.wind_speed_10m
          const valid = typeof direction === 'number' && Number.isFinite(direction) && direction >= 0 && direction <= 360
          const calm = speed === 0
          const compass = valid ? ['N','NE','E','SE','S','SW','W','NW'][Math.round(direction / 45) % 8] : 'Unavailable'
          return <><svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={calm?'Calm wind':valid?'Wind from '+compass:'Wind direction unavailable'} style={{display:'block',margin:'4px auto'}}><circle cx="42" cy="42" r="29" fill="none" stroke="currentColor" opacity=".6"/><g fill="currentColor" fontSize="10" textAnchor="middle"><text x="42" y="10">N</text><text x="78" y="45">E</text><text x="42" y="82">S</text><text x="6" y="45">W</text></g>{valid && !calm && <g transform={'rotate('+direction+' 42 42)'}><path d="M42 18 L34 33 L42 28 L50 33 Z" fill="#c4a5ff"/><path d="M42 28 V60" stroke="#c4a5ff" strokeWidth="3"/></g>}</svg><div>{calm?'Calm':valid?'From '+compass:weatherStatus || 'Unavailable'}</div><div>{typeof speed==='number' && Number.isFinite(speed)?speed.toFixed(1)+' km/h':'Speed unavailable'}</div><small>North-up · modeled{weather ? ' · '+weather.source : ''}</small></>
        })()}
      </div>}
      </div>

      {material === 'solar' && <section aria-label="Loaded building solar capacity statistics">
        <h3>Loaded building solar capacity</h3>
        <dl>
          <dt>Illustrative total capacity</dt>
          <dd>{solarSummary.valid ? solarSummary.total.toLocaleString('en-IN', {maximumFractionDigits:1}) + ' kWp' : 'Unavailable'}</dd>
          <dt>Valid capacity estimates</dt>
          <dd>{solarSummary.valid.toLocaleString()} / {visibleBuildings.length.toLocaleString()} loaded buildings</dd>
          <dt>High-capacity candidates (100+ kWp)</dt>
          <dd>{solarSummary.counts[3].toLocaleString()}</dd>
        </dl>
        {['Below 10', '10 to below 50', '50 to below 100', '100+'].map((label, i) => <div key={label}>
          <span>{label} kWp: {solarSummary.counts[i].toLocaleString()} buildings </span>
          <meter min={0} max={Math.max(1, solarSummary.valid)} value={solarSummary.counts[i]} aria-label={label + ' kWp building count'} />
        </div>)}
        <h4>Top loaded solar capacity areas</h4>
        <button type="button" disabled={!solarHotspots.length} onClick={exportSolarZones}>Export ranked solar zones (CSV)</button>
        <p>Export includes the current top ten loaded grid cells, not citywide totals. Click an exposed zone on the map for details; building selection takes priority.</p>
        <label><input type="checkbox" checked={showSolarZones} onChange={e=>setShowSolarZones(e.target.checked)}/> Show ranked solar zones on map</label>
        {showSolarZones && <p>Zone colours indicate rank: dark amber 1–3, amber 4–6, pale gold 7–10. Select a ranked area below to navigate. Rankings update as loaded coverage changes.</p>}
        <p>Approximate 500 m grid cells ranked by summed hypothetical capacity. Buildings are assigned by representative footprint vertex average, not roof suitability.</p>
        {solarHotspots.length ? <ol>{solarHotspots.map(cell=><li key={cell.lng+'/'+cell.lat}>
          <button type="button" onClick={()=>mapRef.current?.flyTo({center:[cell.lng,cell.lat],zoom:16})}>
            {cell.total.toFixed(1)} kWp · {cell.count} buildings · {cell.high} at 100+ kWp
          </button>
          <small> {cell.lat.toFixed(4)}, {cell.lng.toFixed(4)}</small>
        </li>)}</ol> : <p>No eligible loaded footprints.</p>}
        <p>Statistics cover loaded footprints, including buffered map tiles, not the whole city or strictly the visible viewport. Assumes 50% usable footprint and 200 Wp/m²; high capacity does not establish roof suitability.</p>
      </section>}
      <div className="height-legend">
        {material === 'solar' ? <><strong>Illustrative rooftop capacity (kWp)</strong>{[['#d9d4a4','Below 10'],['#b4a04b','10–49.9'],['#827027','50–99.9'],['#514619','100+'],['#999999','Unavailable']].map(([color,label])=><span key={label}><i style={{background:color}}/> {label}</span>)}<small>50% usable footprint · 200 Wp/m² · no shading assessment</small></> : material === 'height' ? <><strong>Building height</strong>
        <span><i style={{background: '#b5b9a8'}}/> 0 m</span>
        <span><i style={{background: '#8daa91'}}/> 10 m</span>
        <span><i style={{background: '#587568'}}/> 25 m</span>
        <span><i style={{background: '#25483e'}}/> 60+ m</span></> : <><strong>Illustrative material</strong><span><i style={{background: material === 'architectural' ? '#e8e4db' : material === 'stone' ? '#c5c0b2' : '#b98b70'}}/> {material === 'architectural' ? 'Procedural facade preview' : material === 'stone' ? 'Architectural stone' : 'Clay model'}</span></>}
        {selected && <span><i style={{background: '#c58d59'}}/> Selected building</span>}
      </div>
      <p>
        OpenStreetMap building footprints.
        Heights may be estimated. {material === 'height' ? 'Colours interpolate between legend values.' : material === 'solar' ? 'Capacity estimates cover loaded footprints only; not validated roof suitability.' : 'Material colours are illustrative.'} Extrusion gradually reaches modelled height at zoom 14.5.
      </p>

      {selected && (
        <article className="building-inspector">
          <div className="inspector-heading">
            <small>BUILDING INSPECTOR</small>
            <button
              aria-label="Close building inspector"
              onClick={() => setSelected(null)}
            >
              ×
            </button>
          </div>

          <h3>{selected.name || `Unnamed building · OSM ${selected.osm_id}`}</h3>

          <dl>
            <dt>Building type</dt>
            <dd>{selected.building === 'yes'
              ? 'Unspecified'
              : selected.building}</dd>

            <dt>Modelled height</dt>
            <dd>{selected.height} m</dd>

            <dt>Approximate footprint area</dt>
            <dd>{selectedFootprint ? selectedFootprint.area.toFixed(0) + ' m²' : 'Footprint not loaded'}</dd>
            <dt>Approximate boundary length</dt>
            <dd>{selectedFootprint ? selectedFootprint.perimeter.toFixed(1) + ' m' : 'Footprint not loaded'}</dd>
            <dt>Height source</dt>
            <dd>{selected.height_source || 'Not recorded'}</dd>

            <dt>OSM feature type</dt>
            <dd>{selected.osm_type ?? 'way (default)'}</dd>

            <dt>OSM ID</dt>
            <dd>{selected.osm_id}</dd>
          </dl>

          {selectedFootprint && Number.isFinite(selectedFootprint.area) && selectedFootprint.area > 0 && (
            <RooftopSolarScenario footprintArea={selectedFootprint.area} />
          )}

          <p className="inspector-note">
            Building heights may be estimated.
          </p>

          <div className="inspector-actions">
            <a
              href={`https://www.openstreetmap.org/${selected.osm_type === 'relation' ? 'relation' : 'way'}/${selected.osm_id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on OpenStreetMap
            </a>

            <button onClick={() => {
              const blob = new Blob(
                [JSON.stringify(selected, null, 2)],
                { type: 'application/json' }
              )
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `building-${selected.osm_id}.json`
              link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}>
              Export building data
            </button>
          </div>
        </article>
      )}
      </div>
    </div>
  )
}
