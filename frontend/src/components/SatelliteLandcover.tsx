import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import type { FeatureCollection } from 'geojson'
import { CITY_LATLNG, dataUrl } from '../config'

type Distribution = {code:number;label:string;pixels:number;fraction:number}
type LandGrid = FeatureCollection & {metadata:{distribution:Distribution[];year:number;source:string;scope:string;attribution:string;valid_fraction:number}}
const colors:Record<number,string> = {10:'#006400',20:'#ffbb22',30:'#ffff4c',40:'#f096ff',50:'#fa0000',60:'#b4b4b4',70:'#f0f0f0',80:'#0064c8',90:'#0096a0',95:'#00cf75',100:'#fae6a0'}
const validFraction=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1
const validDistribution=(v:unknown):v is Distribution[]=>Array.isArray(v)&&v.every(d=>d&&Number.isInteger(d.code)&&Object.prototype.hasOwnProperty.call(colors,d.code)&&typeof d.label==='string'&&Number.isInteger(d.pixels)&&d.pixels>=0&&validFraction(d.fraction))&&new Set(v.map(d=>d.code)).size===v.length
export default function SatelliteLandcover(){
  const [grid,setGrid]=useState<LandGrid|null>(null)
  const [error,setError]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    fetch(dataUrl('satellite/landcover_grid.geojson'),{signal:controller.signal})
      .then(r=>{if(!r.ok)throw new Error('Unavailable');return r.json()})
      .then((g:LandGrid)=>{if(controller.signal.aborted)return; if(g?.type!=='FeatureCollection'||!Array.isArray(g.features)||!validDistribution(g.metadata?.distribution)||!validFraction(g.metadata.valid_fraction)||!Number.isInteger(g.metadata.year)||![g.metadata.source,g.metadata.scope,g.metadata.attribution].every(v=>typeof v==='string'))throw new Error('Invalid dataset');setGrid(g)})
      .catch(()=>{if(!controller.signal.aborted)setError(true)})
    return ()=>controller.abort()
  },[])
  const built=grid?.metadata.distribution.find(d=>d.code===50)
  const [showBuilt,setShowBuilt]=useState(false)
  return <div style={{marginTop:24}}>
    <h3>Historical land cover</h3>
    {error && <p role="status">Land-cover dataset unavailable.</p>}
    {!grid&&!error&&<p>Loading land cover...</p>}
    {grid&&<>
      <p>Built-up class: {built ? (built.fraction*100).toFixed(2)+'% of valid pixels · '+built.pixels.toLocaleString()+' pixels' : 'Not reported'} · Valid coverage: {(grid.metadata.valid_fraction*100).toFixed(1)}%</p>
      <label><input type="checkbox" checked={showBuilt} onChange={e=>setShowBuilt(e.target.checked)}/> Highlight built-up pixel share</label>
      <MapContainer center={CITY_LATLNG} zoom={13} scrollWheelZoom={false} style={{height:440,width:'100%'}}>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <GeoJSON data={grid} style={f=>({color:'#64748b',weight:.5,fillColor:!validDistribution(f?.properties?.distribution)?'#9ca3af':showBuilt?((f.properties.distribution as Distribution[]).find(d=>d.code===50)?.fraction??0)>=.5?'#fa0000':'#e5e7eb':f?.properties?.dominant_codes?.length===1?(colors[f.properties.dominant_codes[0]]??'#9ca3af'):'#64748b',fillOpacity:.75})}
          onEachFeature={(f,layer)=>{const node=document.createElement('div');node.textContent=validDistribution(f.properties?.distribution)?f.properties.distribution.map((d:Distribution)=>d.label+': '+(d.fraction*100).toFixed(1)+'%').join(' · '):'Unavailable';layer.bindPopup(node)}}/>
      </MapContainer>
      <div style={{display:'grid',gap:8,marginTop:12}}>{[...grid.metadata.distribution].sort((a,b)=>b.fraction-a.fraction).map(d=><div key={d.code}><span style={{display:'inline-block',width:12,height:12,background:colors[d.code],marginRight:8}}/>{d.label}: {(d.fraction*100).toFixed(2)}%<div style={{height:5,background:'#64748b33'}}><div style={{height:5,width:(d.fraction*100)+'%',background:colors[d.code]}}/></div></div>)}</div>
      <p>{showBuilt?'Red cells have at least 50% built-up valid pixels; pale cells have less.':'Slate cells indicate tied dominant classes.'} Grey indicates unavailable observations. Percentages represent valid source pixels, not surveyed land area. A single historical classification cannot establish urban growth.</p>
      <p>{grid.metadata.year} · {grid.metadata.source} · {grid.metadata.scope}</p>
      <p>{grid.metadata.attribution} · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
    </>}
  </div>
}
