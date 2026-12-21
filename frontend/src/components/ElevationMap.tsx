import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Polyline, Popup } from 'react-leaflet'
import type { RoadNetwork } from './TrafficMap'
import { roadLabel } from './roadLabel'
import { CITY, CITY_LATLNG, dataUrl } from '../config'
type Sample = { mean_m: number|null; minimum_m:number|null; maximum_m:number|null; variation_m:number|null; endpoint_surface_gradient_pct:number|null; valid_samples:number; sample_count:number }
const color = (v:number|null|undefined) => v == null ? '#777' : v < 300 ? '#2563eb' : v < 310 ? '#0891b2' : v < 320 ? '#16a34a' : v < 330 ? '#d97706' : '#b45309'
const fmt = (v:number|null|undefined, unit='m') => v == null ? 'Unavailable' : v.toFixed(2)+' '+unit
export default function ElevationMap(){
 const [network,setNetwork]=useState<RoadNetwork|null>(null)
 const [samples,setSamples]=useState<Record<string,Sample>>({})
 const [error,setError]=useState('')
 const [threshold,setThreshold]=useState(300)
 const [onlyLow,setOnlyLow]=useState(false)
 const [selected,setSelected]=useState<string|null>(null)
 useEffect(()=>{
  const c=new AbortController()
  Promise.all([dataUrl('traffic_roads.geojson'),dataUrl('road_elevation.json')].map(async url=>{const r=await fetch(url,{signal:c.signal});if(!r.ok)throw Error('Dataset unavailable');return r.json()})).then(([n,s])=>{if(!c.signal.aborted){setNetwork(n);setSamples(s)}}).catch(()=>{if(!c.signal.aborted)setError('Elevation dataset unavailable. Refresh to retry.')})
  return ()=>c.abort()
 },[])
 const low=Object.values(samples).filter(s=>s.mean_m!=null&&s.mean_m<=threshold).length
 const s=selected?samples[selected]:undefined
 const road=network?.features.find(f=>f.properties.edge_id===selected)
 return <section id="elevation" className="panel">
 <div className="panel-heading"><div><h2>Surface elevation intelligence</h2><p>Copernicus GLO-30 · approximately 30 m resolution · {CITY.studyArea}</p></div></div>
 <p>Satellite surface heights include buildings and vegetation. Low elevation is not a flood risk prediction.</p>
 {error&&<p role="alert">{error}</p>}
 <div style={{display:'flex',gap:16,flexWrap:'wrap',margin:'16px 0'}}>
 <label>Screening threshold: {threshold} m <input type="range" min={285} max={354} value={threshold} onChange={e=>setThreshold(Number(e.target.value))}/></label>
 <label><input type="checkbox" checked={onlyLow} onChange={e=>setOnlyLow(e.target.checked)}/> Show only roads at or below threshold</label>
 <strong>{low} segments at or below threshold</strong></div>
 <div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:12}}>{[[299,'Below 300'],[305,'300–309'],[315,'310–319'],[325,'320–329'],[335,'330+']].map(([v,l])=><span key={l}><span style={{color:color(Number(v))}}>●</span> {l} m</span>)}</div>
 {network?<MapContainer center={CITY_LATLNG} zoom={14} preferCanvas style={{height:520,width:'100%',background:'#152820'}}><TileLayer maxNativeZoom={19} attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>{network.features.filter(f=>{const v=samples[f.properties.edge_id]?.mean_m;return !onlyLow||(v!=null&&v<=threshold)}).map(f=>{const id=f.properties.edge_id;return <Polyline key={id} positions={f.geometry.coordinates.map(([x,y])=>[y,x] as [number,number])} pathOptions={{color:color(samples[id]?.mean_m),weight:selected===id?7:3,opacity:.9}} eventHandlers={{click:()=>setSelected(id)}}><Popup>{roadLabel(f.properties)} · {fmt(samples[id]?.mean_m)}</Popup></Polyline>})}</MapContainer>:!error&&<p>Loading elevation data…</p>}
 {road&&s&&<article style={{padding:16}}><h3>{roadLabel(road.properties)}</h3><p>Road ID: {selected}</p><p>Mean: {fmt(s.mean_m)} · Minimum: {fmt(s.minimum_m)} · Maximum: {fmt(s.maximum_m)}</p><p>Variation: {fmt(s.variation_m)} · Endpoint surface gradient: {fmt(s.endpoint_surface_gradient_pct,'%')}</p><p>Valid samples: {s.valid_samples}/{s.sample_count}. {s.valid_samples<s.sample_count?'Partial coverage.':''}</p></article>}
 <p>Source: Copernicus DEM GLO-30 (EGM2008). Not field validated; gradient is not surveyed road grade. Road geometry: OpenStreetMap contributors.</p>
 </section>
}
