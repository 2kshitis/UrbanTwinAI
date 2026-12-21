import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import type { FeatureCollection } from 'geojson'
import { CITY_LATLNG, dataUrl } from '../config'

type HeatGrid = FeatureCollection & { metadata: { mean_c:number; min_c:number; max_c:number; p90_c:number; acquisition_utc:string; source:string; scope:string } }
const validTemp = (v:unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= -100 && v <= 100
const heatColor = (v:unknown) => !validTemp(v) ? '#9ca3af' : v < 27 ? '#2563eb' : v < 29 ? '#65a5c8' : v < 31 ? '#eab308' : v < 33 ? '#f97316' : '#b91c1c'
export default function SatelliteHeat() {
  const [grid,setGrid] = useState<HeatGrid|null>(null)
  const [error,setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(dataUrl('satellite/temperature_grid.geojson'),{signal:controller.signal})
      .then(r=>{if(!r.ok) throw new Error('Unavailable');return r.json()})
      .then((g:HeatGrid)=>{if(controller.signal.aborted)return; const m=g?.metadata; if(g?.type!=='FeatureCollection'||!Array.isArray(g.features)||!m||![m.mean_c,m.min_c,m.max_c,m.p90_c].every(validTemp)||m.min_c>m.mean_c||m.mean_c>m.max_c||m.p90_c<m.min_c||m.p90_c>m.max_c||typeof m.acquisition_utc!=='string'||!Number.isFinite(Date.parse(m.acquisition_utc))||typeof m.source!=='string'||typeof m.scope!=='string') throw new Error('Invalid grid');setGrid(g)})
      .catch(()=>{if(!controller.signal.aborted)setError(true)})
    return ()=>controller.abort()
  },[])
  const counts = [0,0,0,0,0,0]
  let hotspots = 0
  for(const f of grid?.features??[]){
    const v=f.properties?.mean_c
    counts[!validTemp(v)?5:v<27?0:v<29?1:v<31?2:v<33?3:4]++
    if(grid && validTemp(v) && v>=grid.metadata.p90_c) hotspots++
  }
  return <div style={{marginTop:24}}>
    <h3>Land surface temperature</h3>
    {error && <p role="status">Thermal research data is unavailable or invalid.</p>}
    {!grid && !error && <p>Loading thermal grid...</p>}
    {grid && <>
      <div className="metrics">{[['Mean',grid.metadata.mean_c],['Minimum',grid.metadata.min_c],['Maximum',grid.metadata.max_c],['Hotspot threshold',grid.metadata.p90_c]].map(([label,v])=><article key={label}><p>{label}</p><h2>{Number(v).toFixed(2)} °C</h2></article>)}</div>
      <MapContainer center={CITY_LATLNG} zoom={13} scrollWheelZoom={false} style={{height:440,width:'100%'}}>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <GeoJSON data={grid} style={f=>({color:heatColor(f?.properties?.mean_c),weight:.5,fillOpacity:.75})} onEachFeature={(f,layer)=>{layer.bindPopup('Mean surface temperature: '+(validTemp(f.properties?.mean_c)?f.properties.mean_c.toFixed(2)+' °C':'Unavailable')+' · Hotspot pixels: '+(typeof f.properties?.hotspot_fraction==='number'&&f.properties.hotspot_fraction>=0&&f.properties.hotspot_fraction<=1?(f.properties.hotspot_fraction*100).toFixed(1)+'%':'Unavailable'))}}/>
      </MapContainer>
      <div style={{display:'flex',gap:12,flexWrap:'wrap',padding:'12px 0'}}>{[26,28,30,32,34,NaN].map((v,i)=><span key={v}><span style={{display:'inline-block',width:12,height:12,background:heatColor(v),marginRight:6}}/>{['Below 27','27 to 29','29 to 31','31 to 33','33 and above','Unavailable'][i]}{i<5?' °C':''}</span>)}</div>
      <h4>Temperature distribution (grid cell counts)</h4>
      {['Below 27','27 to below 29','29 to below 31','31 to below 33','33 and above','Unavailable'].map((label,i)=><div key={label}>{label}{i<5?' °C':''}: {counts[i]} <meter min={0} max={Math.max(1,grid.features.length)} value={counts[i]} aria-label={label+' cell count'}/></div>)}
      <p>{hotspots} cells have mean temperature at or above the sample pixel 90th percentile. Cell counts are not area estimates or urban heat island intensity.</p>
      <p>{grid.metadata.acquisition_utc.slice(0,10)} · {grid.metadata.source} · {grid.metadata.scope}</p>
      <p>Historical land surface temperature, not air temperature. Relative hotspots use the sample 90th percentile, not urban heat island intensity. Native thermal resolution 100 m; delivered raster 30 m.</p>
    </>}
  </div>
}
