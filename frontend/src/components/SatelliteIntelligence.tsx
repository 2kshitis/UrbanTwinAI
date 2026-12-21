import { useEffect, useState } from 'react'
import WideSatellite from './WideSatellite'
import SatelliteHeat from './SatelliteHeat'
import SatelliteLandcover from './SatelliteLandcover'
import SatelliteCombined from './SatelliteCombined'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import type { FeatureCollection } from 'geojson'
import { CITY_LATLNG, dataUrl } from '../config'

type Summary = { mean_ndvi: number; median_ndvi: number; valid_fraction: number; ndvi_above_0_3_fraction: number; acquisition_utc: string; source: string; scope: string }
type Grid = FeatureCollection & { metadata: Summary }
const color = (v: number) => !Number.isFinite(v) || Math.abs(v)>1 ? '#999999' : v < 0 ? '#64748b' : v < .2 ? '#c6a66b' : v < .4 ? '#a3c76b' : v < .6 ? '#55984e' : '#195b35'

export default function SatelliteIntelligence() {
  const [grid, setGrid] = useState<Grid | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(dataUrl('satellite/ndvi_grid.geojson'), {signal: controller.signal})
      .then(r => { if (!r.ok) throw new Error('Unavailable'); return r.json() })
      .then((g: Grid) => { if (controller.signal.aborted) return
        const m = g?.metadata
        if (g?.type !== 'FeatureCollection' || !Array.isArray(g.features) || !m ||
          !Number.isFinite(m.mean_ndvi) || Math.abs(m.mean_ndvi) > 1 ||
          ![m.valid_fraction,m.ndvi_above_0_3_fraction].every(v=>Number.isFinite(v)&&v>=0&&v<=1) ||
          ![m.acquisition_utc,m.source,m.scope].every(v=>typeof v==='string'&&v.length>0) ||
          !Number.isFinite(Date.parse(m.acquisition_utc))) throw new Error('Invalid dataset')
        setGrid(g) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [])
  return <section id="satellite" className="panel">
    <div className="panel-heading"><div><h2>Satellite intelligence</h2><p>Vegetation, surface temperature and historical land cover · research prototype</p></div></div>
    <WideSatellite />
    {error && <p role="alert">NDVI dataset unavailable or invalid. Other satellite sections may still be available.</p>}
    {!grid && !error && <p>Loading satellite observations...</p>}
    {grid && <>
      <div className="metrics">
        <article><p>Mean NDVI</p><h2>{grid.metadata.mean_ndvi.toFixed(3)}</h2></article>
        <article><p>Valid pixels</p><h2>{(grid.metadata.valid_fraction*100).toFixed(1)}%</h2></article>
        <article><p>Pixels above NDVI 0.3</p><h2>{(grid.metadata.ndvi_above_0_3_fraction*100).toFixed(1)}%</h2></article>
      </div>
      <MapContainer center={CITY_LATLNG} zoom={13} scrollWheelZoom={false} style={{height:480,width:'100%'}}>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <GeoJSON data={grid} style={f => ({color:color((typeof f?.properties?.mean_ndvi === 'number' ? f.properties.mean_ndvi : NaN)),weight:0.5,fillOpacity:.75})}
          onEachFeature={(f,layer) => layer.bindPopup('Mean NDVI: '+(typeof f.properties?.mean_ndvi === 'number' && Number.isFinite(f.properties.mean_ndvi) && Math.abs(f.properties.mean_ndvi)<=1 ? f.properties.mean_ndvi.toFixed(3) : 'Unavailable')+' · Valid: '+(typeof f.properties?.valid_fraction === 'number' && f.properties.valid_fraction>=0 && f.properties.valid_fraction<=1 ? (f.properties.valid_fraction*100).toFixed(1)+'%' : 'Unavailable'))}/>
      </MapContainer>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,padding:'12px 0'}}>{[-.1,.1,.3,.5,.7,2].map((v,i)=><span key={v}><span style={{display:'inline-block',width:12,height:12,background:color(v),marginRight:6}}/>{['Negative','0–0.2','0.2–0.4','0.4–0.6','0.6–1','Unavailable'][i]}</span>)}</div>
      <p>Acquired {grid.metadata.acquisition_utc.slice(0,10)} · {grid.metadata.source} · {grid.metadata.scope}.</p>
      <p>200 m nominal aggregated cells. Provisional calibration; original raster encoding not independently verified. NDVI threshold is not a land-cover classification.</p>
    </>}
    <SatelliteHeat />
    <SatelliteLandcover />
    <SatelliteCombined />
  </section>
}
