import {useEffect,useState,useMemo} from 'react'
import {MapContainer,TileLayer,GeoJSON,CircleMarker,Popup} from 'react-leaflet'
import type {FeatureCollection} from 'geojson'
import { CITY, dataUrl, CITY_LATLNG } from '../config'
type Mode='ndvi_2025'|'ndvi_2026'|'change'|'mean_c'|'landcover'
type Grid=FeatureCollection & {metadata:{cell_count:number;mean_change:number;paired_valid_fraction:number}}

function validObservation(value: unknown, limit: number): value is number {
 return typeof value==='number' && Number.isFinite(value) && Math.abs(value)<=limit
}
function displayObservation(value: unknown, limit: number){return validObservation(value,limit)?value.toFixed(3):'Unavailable'}

function correlate(grid:FeatureCollection,heat:FeatureCollection){
 const cells=new Map<string,{x:number;y:number;t:number}[]>()
 const center=(f:FeatureCollection['features'][number])=>{
  if(f.geometry.type!=='Polygon')return null
  const p=f.geometry.coordinates[0].slice(0,-1)
  if(!p.length)return null
  return [p.reduce((a,b)=>a+b[0],0)/p.length,p.reduce((a,b)=>a+b[1],0)/p.length]
 }
 const bucket=(x:number,y:number)=>[Math.floor(x/.005),Math.floor(y/.005)]
 for(const f of heat.features){
  const p=center(f),t=f.properties?.mean_c
  if(!p||typeof t!=='number'||!Number.isFinite(t)||!(f.properties?.valid_fraction>=.8))continue
  const k=bucket(p[0],p[1]).join(':')
  const a=cells.get(k)??[];a.push({x:p[0],y:p[1],t});cells.set(k,a)
 }
 const pairs:{v:number;t:number;x:number;y:number}[]=[]
 for(const f of grid.features){
  const p=center(f),v=f.properties?.ndvi_2026
  if(!p||typeof v!=='number'||!Number.isFinite(v)||!(f.properties?.paired_valid_fraction>=.8))continue
  const [x,y]=bucket(p[0],p[1]);let best:{x:number;y:number;t:number}|undefined;let distance=300
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const c of cells.get([x+i,y+j].join(':'))??[]){
   const d=Math.hypot((c.x-p[0])*104000,(c.y-p[1])*111000)
   if(d<distance){best=c;distance=d}
  }
  if(best)pairs.push({v,t:best.t,x:p[0],y:p[1]})
 }
 const n=pairs.length
 const mv=pairs.reduce((a,p)=>a+p.v,0)/n,mt=pairs.reduce((a,p)=>a+p.t,0)/n
 const vv=pairs.reduce((a,p)=>a+(p.v-mv)**2,0),tt=pairs.reduce((a,p)=>a+(p.t-mt)**2,0)
 const r=n>2&&vv>0&&tt>0?pairs.reduce((a,p)=>a+(p.v-mv)*(p.t-mt),0)/Math.sqrt(vv*tt):null
 return {n,r,pairs,candidates:pairs.filter(p=>p.v<.3&&p.t>=35).map(p=>({...p,score:Math.round(100*(.6*Math.min(1,Math.max(0,(p.t-35)/10))+.4*Math.min(1,Math.max(0,(.3-p.v)/.3))))})).sort((a,b)=>b.score-a.score||b.t-a.t)}
}


function insideRing(x:number,y:number,ring:number[][]){
 let inside=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j]
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside
 }
 return inside
}
function WardAnalytics({pairs}:{pairs:{x:number;y:number;v:number;t:number}[]}){
 const [wards,setWards]=useState<FeatureCollection|null>(null)
 const [error,setError]=useState('')
 const [field,setField]=useState('ward_id')
 const rows=useMemo(()=>wards?.features.map((f,i)=>{
  const g=f.geometry
  const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]
  const matches=pairs.filter(p=>polygons.some(poly=>insideRing(p.x,p.y,poly[0])&&!poly.slice(1).some(r=>insideRing(p.x,p.y,r))))
  const n=matches.length
  return {id:String(f.properties?.[field]??('Feature '+(i+1))),n,ndvi:n?matches.reduce((a,p)=>a+p.v,0)/n:null,temp:n?matches.reduce((a,p)=>a+p.t,0)/n:null,candidates:matches.filter(p=>p.v<.3&&p.t>=35).length}
 })??[],[wards,pairs,field])
 return <section><h3>Imported boundary analytics</h3><p>Import authorized WGS84 GeoJSON ward polygons. Boundaries are user supplied and not independently verified. Results are unweighted matched cell-centre averages, not full ward coverage.</p><label>Boundary GeoJSON <input type="file" accept=".geojson,.json" onChange={async e=>{
  setWards(null);setError('')
  const file=e.target.files?.[0];if(!file)return
  try{
   if(file.size>10000000)throw Error('File exceeds 10 MB')
   const data=JSON.parse(await file.text()) as FeatureCollection
   if(data.type!=='FeatureCollection'||!Array.isArray(data.features)||!data.features.length||data.features.length>500)throw Error('Expected 1–500 polygon features')
   for(const f of data.features){
    const g=f.geometry
    if(!g||(g.type!=='Polygon'&&g.type!=='MultiPolygon'))throw Error('Only Polygon and MultiPolygon are supported')
    const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates
    if(!polys.length||polys.some(p=>!p.length||p.some(r=>r.length<4||r.some(c=>!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[0])>180||Math.abs(c[1])>90))))throw Error('Invalid WGS84 polygon coordinates')
   }
   setWards(data)
  }catch(err){setError(err instanceof Error?err.message:'Invalid boundary file')}
 }}/></label><label>Ward ID property <input value={field} onChange={e=>setField(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}
 {wards&&<div style={{overflowX:'auto'}}><table><thead><tr><th>Boundary ID</th><th>Matched cells</th><th>Mean NDVI</th><th>Mean surface °C</th><th>Screening cells</th></tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td>{r.id}</td><td>{r.n}</td><td>{r.ndvi?.toFixed(3)??'No coverage'}</td><td>{r.temp?.toFixed(2)??'No coverage'}</td><td>{r.candidates}</td></tr>)}</tbody></table></div>}</section>
}


function printSatelliteReport(lines:string[]){
 const frame=document.createElement('iframe')
 frame.title='Satellite intelligence printable report'
 frame.style.cssText='position:fixed;width:0;height:0;border:0'
 document.body.appendChild(frame)
 const doc=frame.contentDocument,win=frame.contentWindow
 if(!doc||!win){frame.remove();return}
 doc.open()
 doc.write('<!doctype html><html><head><title>UrbanTwinAI Satellite Intelligence Report</title><style>@page{size:A4;margin:18mm}body{font:12pt Arial,sans-serif;color:#172b36;line-height:1.5}h1{font-size:23pt}p{margin:8px 0}pre{white-space:pre-wrap;font:10pt monospace}</style></head><body></body></html>')
 doc.close()
 const title=doc.createElement('h1');title.textContent='UrbanTwinAI | Satellite intelligence';doc.body.appendChild(title)
 for(const line of lines){const p=doc.createElement('p');p.textContent=line;doc.body.appendChild(p)}
 win.addEventListener('afterprint',()=>frame.remove(),{once:true})
 win.focus();win.print()
}

export default function WideSatellite(){
 const [grid,setGrid]=useState<Grid|null>(null)
 const [heat,setHeat]=useState<FeatureCollection|null>(null)
 useEffect(()=>{const c=new AbortController();fetch(dataUrl('satellite/wide_temperature_grid.geojson'),{signal:c.signal}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then(setHeat).catch(()=>{});return()=>c.abort()},[])
 const [land,setLand]=useState<FeatureCollection|null>(null)
 useEffect(()=>{const c=new AbortController();fetch(dataUrl('satellite/wide_landcover_grid.geojson'),{signal:c.signal}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then(setLand).catch(()=>{});return()=>c.abort()},[])
 const landColors:Record<number,string>={10:'#166534',20:'#a3a34b',30:'#86c65a',40:'#e5c65b',50:'#b4534b',60:'#bca58a',70:'#e5e7eb',80:'#2563eb',90:'#0d9488',95:'#115e59',100:'#b8b5a1'}
 const [mode,setMode]=useState<Mode>('change')
 const [opacity,setOpacity]=useState(.75)
 const [error,setError]=useState(false)
 useEffect(()=>{const c=new AbortController();fetch(dataUrl('satellite/wide_grid.geojson'),{signal:c.signal}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then(setGrid).catch(()=>{if(!c.signal.aborted)setError(true)});return()=>c.abort()},[])
 const changeStats=useMemo(()=>{
 const counts={decline:0,stable:0,gain:0,unavailable:0}
 for(const f of grid?.features??[]){
  const p=f.properties,v=p?.change
  if(!validObservation(v,2)||!validObservation(p?.ndvi_2025,1)||!validObservation(p?.ndvi_2026,1)||typeof p?.paired_valid_fraction!=='number'||!Number.isFinite(p.paired_valid_fraction)||p.paired_valid_fraction<.8||p.paired_valid_fraction>1)counts.unavailable++
  else if(v<-.03)counts.decline++
  else if(v>.03)counts.gain++
  else counts.stable++
 }
 return counts
 },[grid])
 const analysis=useMemo(()=>grid&&heat?correlate(grid,heat):null,[grid,heat])
 const [showCandidates,setShowCandidates]=useState(false)
 const downloadCandidates=()=>{
  if(!analysis)return
  const csv=['longitude,latitude,ndvi_2026,surface_temperature_c,screening_score',...analysis.candidates.map(p=>[p.x.toFixed(6),p.y.toFixed(6),p.v.toFixed(4),p.t.toFixed(3),p.score].join(','))].join('\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='greening-screening.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 const color=(v:number)=>!Number.isFinite(v)?'#9ca3af':mode==='landcover'?(landColors[v]??'#9ca3af'):mode==='mean_c'?(v<25?'#2563eb':v<30?'#facc15':v<35?'#f97316':'#b91c1c'):mode==='change'?(v<-.1?'#b91c1c':v<-.03?'#f59e0b':v<=.03?'#d1d5db':v<=.1?'#86b96b':'#166534'):(v<.2?'#c6a66b':v<.4?'#a3c76b':v<.6?'#55984e':'#195b35')
 return <section style={{marginBottom:24}}><h3>Wider satellite workspace</h3>
 <p>December 3, 2025 and December 3, 2026 · 400 m vegetation display cells · provisional study rectangle</p>
 {error&&<p role="alert">Wider dataset unavailable.</p>}
 {!grid&&!error&&<p>Loading wider vegetation data...</p>}
 {grid&&<><div className="metrics"><article><p>Grid cells</p><h2>{grid.metadata.cell_count}</h2></article><article><p>Mean NDVI change</p><h2>{grid.metadata.mean_change.toFixed(4)}</h2></article><article><p>Paired valid samples</p><h2>{(grid.metadata.paired_valid_fraction*100).toFixed(3)}%</h2></article></div>
 <p>Historical comparison (cells with at least 80% paired valid samples): decline {changeStats.decline} · stable {changeStats.stable} · gain {changeStats.gain} · excluded {changeStats.unavailable}. Change thresholds ±0.03 NDVI; counts are not area estimates. Grey may indicate unavailable observations.</p>
 <div style={{display:'flex',gap:16,flexWrap:'wrap',alignItems:'center',margin:'12px 0'}}><label>Layer <select value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="change">NDVI change</option><option value="ndvi_2025">2025 vegetation</option><option value="ndvi_2026">2026 vegetation</option><option value="mean_c" disabled={!heat}>Surface temperature</option><option value="landcover" disabled={!land}>Land cover (2021)</option></select></label><label>Opacity {Math.round(opacity*100)}% <input type="range" min="0.1" max="1" step=".05" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label><a href={mode==='landcover'?dataUrl('satellite/wide_landcover_grid.geojson'):mode==='mean_c'?dataUrl('satellite/wide_temperature_grid.geojson'):dataUrl('satellite/wide_grid.geojson')} download>Download GeoJSON</a></div>
 <MapContainer center={CITY_LATLNG} zoom={11} scrollWheelZoom={false} style={{height:560,width:'100%'}}><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><GeoJSON key={mode} data={mode==='landcover'&&land?land:mode==='mean_c'&&heat?heat:grid} style={f=>({color:color((mode==='landcover'?(f?.properties?.dominant_codes?.length===1?f.properties.dominant_codes[0]:0):validObservation(f?.properties?.[mode],mode==='mean_c'?100:mode==='change'?2:1)?f?.properties?.[mode]:NaN)),weight:.3,fillOpacity:opacity})} onEachFeature={(f,l)=>{const p=f.properties;l.bindPopup(mode==='landcover'?'Dominant land-cover codes: '+(p.dominant_codes??[]).map(Number).join(', '):mode==='mean_c'?'Surface temperature: '+displayObservation(p?.mean_c,100)+' °C':'2025: '+displayObservation(p?.ndvi_2025,1)+' · 2026: '+displayObservation(p?.ndvi_2026,1)+' · Change: '+displayObservation(p?.change,2))}}/>{showCandidates&&analysis?.candidates.map(p=><CircleMarker key={p.x+':'+p.y} center={[p.y,p.x]} radius={4} pathOptions={{color:'#7c3aed',fillOpacity:.8,weight:1}}><Popup>Screening score: {p.score}/100 · NDVI: {p.v.toFixed(3)} · Surface temperature: {p.t.toFixed(2)} °C</Popup></CircleMarker>)}</MapContainer>
 <p>{mode==='landcover'?'2021 ESA WorldCover: green trees and grass, yellow cropland, red built-up, blue water, grey ties. Historical classification, not zoning. CC BY 4.0; contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.':mode==='mean_c'?'Blue: below 25 °C; yellow: 25–30 °C; orange: 30–35 °C; red: 35 °C and above. Landsat 9, November 19, 2026; surface temperature, not air temperature.':mode==='change'?'Red: below −0.1; orange: −0.1 to −0.03; grey: −0.03 to 0.03; light green: 0.03 to 0.1; dark green: above 0.1.':'Tan: below 0.2; light green: 0.2–0.4; green: 0.4–0.6; dark green: above 0.6.'}</p><p>Copernicus Sentinel-2 via Microsoft Planetary Computer. Nearest-neighbor 40 m samples; provisional calibration. NDVI change is not proof of vegetation loss or gain.</p></>}
 {analysis&&<section><h3>Environmental correlation</h3><p>Matched vegetation cells: {analysis.n} · Pearson r: {analysis.r===null?'Unavailable':analysis.r.toFixed(3)}</p><p>Exploratory greening screening cells: {analysis.candidates.length}</p><label><input type="checkbox" checked={showCandidates} onChange={e=>setShowCandidates(e.target.checked)}/> Show screening hotspots on map</label> <button type="button" onClick={downloadCandidates}>Export screening CSV</button> <button type="button" onClick={()=>printSatelliteReport([
 `${CITY.name} provisional study rectangle | Research prototype`,
 'Generated: '+new Date().toISOString(),
 'Vegetation: Sentinel-2, 3 December 2025 and 3 December 2026; provisional calibration.',
 'Temperature: Landsat 9, 19 November 2026; land surface temperature, not air temperature.',
 'Historical land cover: ESA WorldCover 2021, CC BY 4.0; contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.',
 'Vegetation grid cells: '+(grid?.metadata.cell_count??'Unavailable'),
 'Mean NDVI change: '+(grid?.metadata.mean_change.toFixed(4)??'Unavailable'),
 'Matched cells: '+analysis.n,
 'Pearson correlation: '+(analysis.r?.toFixed(3)??'Unavailable'),
 'Screening candidates: '+analysis.candidates.length,
 'Top 10 screening locations (latitude, longitude, NDVI, surface temperature C, score):',
 ...analysis.candidates.slice(0,10).map((p,i)=>[i+1,p.y.toFixed(5),p.x.toFixed(5),p.v.toFixed(3),p.t.toFixed(2),p.score].join(' | ')),
 'Method: nearest thermal centre within 300 m; minimum 80% valid samples. NDVI below 0.3 and temperature at least 35 C.',
 'Heuristic score: 60% normalized heat excess and 40% normalized vegetation deficit.',
 'Limitations: noncontemporaneous observations; association is not causation; not a validated planting suitability assessment. Field and land-use verification required. Imported ward statistics are not included in this report.'
 ])}>Print / Save PDF report</button><h4>Highest priority screening cells</h4><p>Heuristic score (0–100): 60% heat excess above 35 °C, capped at 10 °C; 40% vegetation deficit below NDVI 0.3, capped at 0.3. Not a validated risk or planting suitability score.</p><div style={{overflowX:'auto'}}><table><thead><tr><th>Latitude</th><th>Longitude</th><th>NDVI</th><th>Surface °C</th><th>Score</th></tr></thead><tbody>{analysis.candidates.slice(0,10).map(p=><tr key={p.x+':'+p.y}><td>{p.y.toFixed(5)}</td><td>{p.x.toFixed(5)}</td><td>{p.v.toFixed(3)}</td><td>{p.t.toFixed(2)}</td><td>{p.score}</td></tr>)}</tbody></table></div>{!analysis.candidates.length&&<p>No matched cells meet the screening thresholds.</p>}<p>Nearest thermal cell centre within 300 m; both layers require at least 80% valid samples. Screening thresholds: NDVI below 0.3 and surface temperature at least 35 °C. Different observation dates; association is not causation. Candidate cells require land-use and field verification.</p></section>}
 {analysis&&<WardAnalytics pairs={analysis.pairs}/>}
 </section>
}
