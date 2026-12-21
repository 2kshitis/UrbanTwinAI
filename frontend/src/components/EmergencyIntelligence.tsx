import './EmergencyIntelligence.css'
import {adaptRoads,nearbyNodes,loadRoutingData} from './emergencyRoadAdapter'
import {applyFloodStress,fetchFloodScores} from './emergencyFlood'
import {shortestPath} from './emergencyRouting'
import {facilityCandidates,distanceKm} from './emergencyCandidates'
import {useState,useEffect,useRef} from 'react'
import {MapContainer,TileLayer,CircleMarker,Popup,Polyline,useMap,useMapEvents} from 'react-leaflet'
import { CITY, CITY_LATLNG, dataUrl, CITY_BOUNDS, insideBounds } from '../config'
type Facility={id:string;name:string;kind:string;lat:number;lon:number}
type Incident={id:number;kind:string;severity:string;lat:number;lon:number;status:'Open'|'Resolved'}
const CACHE='urbantwin-emergency-facilities-v1'
const INCIDENTS='urbantwin-simulated-incidents-v1'
function read<T>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)??'null')??fallback}catch{return fallback}}
function save(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
function validFacility(f:Facility){return f&&typeof f.id==='string'&&typeof f.name==='string'&&['hospital','police','fire_station'].includes(f.kind)&&Number.isFinite(f.lat)&&Number.isFinite(f.lon)&&insideBounds(f.lat,f.lon)}
function cachedFacilities(){const c=read<{rows:Facility[];at:string}>(CACHE,{rows:[],at:''});return {rows:Array.isArray(c.rows)?c.rows.filter(validFacility):[],at:typeof c.at==='string'?c.at:''}}
function validPoint(lat:unknown,lon:unknown){return typeof lat==='number'&&typeof lon==='number'&&Number.isFinite(lat)&&Number.isFinite(lon)&&insideBounds(lat,lon)}
function validIncident(i:Incident){return !!i&&Number.isSafeInteger(i.id)&&i.id>0&&validPoint(i.lat,i.lon)&&['Open','Resolved'].includes(i.status)&&['Medical','Fire','Flood','Road accident'].includes(i.kind)&&['Low','Moderate','High','Critical'].includes(i.severity)}
function cachedIncidents(){const a=read<Incident[]>(INCIDENTS,[]);return Array.isArray(a)?Array.from(new Map(a.filter(validIncident).map(i=>[i.id,i])).values()):[]}
function checkedIncident(row:Incident){if(!validIncident(row))throw Error('Invalid scenario response');return row}

function Pick({onPick}:{onPick:(lat:number,lon:number)=>void}){
 useMapEvents({click:e=>onPick(e.latlng.lat,e.latlng.lng)})
 return null
}
function FitRoute({lines,origin,destination}:{lines:[number,number][][];origin:[number,number];destination:[number,number]}){
 const map=useMap()
 useEffect(()=>{map.fitBounds([origin,destination,...lines.flat()],{padding:[24,24],maxZoom:16,animate:false})},[map,lines,origin,destination])
 return null
}
export default function EmergencyIntelligence(){
 const [facilities,setFacilities]=useState<Facility[]>(()=>cachedFacilities().rows)
 const snapshotRef=useRef<{rows:Facility[];at:string;source:string}>({...cachedFacilities(),source:'Cached OSM snapshot'})
 const [facilityStatus,setFacilityStatus]=useState(()=>cachedFacilities().rows.length?'Cached OSM snapshot: '+cachedFacilities().at+' (not live availability)':'Not loaded')
 const [airContext,setAirContext]=useState('Not requested')
 async function loadAirContext(){
  setAirContext('Loading modeled city air quality...')
  try{
   const response=await fetch('/api/v1/environment/air-quality',{signal:AbortSignal.timeout(15000)})
   if(!response.ok)throw Error('Unavailable')
   const d=await response.json()
   if(d.status!=='available'||!Array.isArray(d.times)||!Array.isArray(d.pollutants?.pm2_5))throw Error('Unavailable')
   const now=Date.now()
   const i=d.times.findIndex((t:string)=>Date.parse(t)<=now&&now-Date.parse(t)<3600000)
   const v=d.pollutants.pm2_5[i]
   if(i<0||typeof v!=='number'||!Number.isFinite(v)||v<0)throw Error('No current modeled value')
   setAirContext('Modeled PM2.5: '+v.toFixed(1)+' μg/m³ · '+d.times[i]+' · Open-Meteo / CAMS global'+(d.stale?' · stale cache':''))
  }catch{setAirContext('Current modeled air quality unavailable')}
 }
 const [filter,setFilter]=useState('All')
 useEffect(()=>{
  let cancelled=false
  if(cachedFacilities().rows.length)return
  fetch(dataUrl('emergency/facilities.json')).then(r=>{if(!r.ok)throw Error('No bundled snapshot');return r.json()}).then((data:{rows:Facility[];at:string})=>{
   if(cancelled||!Array.isArray(data.rows)||typeof data.at!=='string')return
   const rows=data.rows.filter(validFacility)
   if(!['hospital','police','fire_station'].every(k=>rows.some(r=>r.kind===k)))return
   if(snapshotRef.current.rows.length)return
   snapshotRef.current={rows,at:data.at,source:'Bundled OSM snapshot'}
   setFacilities(rows)
   setFacilityStatus(old=>old.startsWith('Loading')?old:'Bundled OSM snapshot: '+data.at+' (not live availability)')
  }).catch(()=>{})
  return ()=>{cancelled=true}
 },[])
 async function loadFacilities(){
  setFacilityStatus('Loading OpenStreetMap facilities...')
  try{
   const query=`[out:json][timeout:25];nwr["amenity"~"^(hospital|police|fire_station)$"](${CITY_BOUNDS.join(',')});out center;`
   const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(35000)})
   if(!res.ok)throw Error('Source unavailable')
   const data=await res.json() as {elements:{type:string;id:number;lat?:number;lon?:number;center?:{lat:number;lon:number};tags?:Record<string,string>}[]}
   const rows:Facility[]=data.elements.flatMap(e=>{
    const lat=e.lat??e.center?.lat,lon=e.lon??e.center?.lon,kind=e.tags?.amenity
    if(lat===undefined||lon===undefined||!Number.isFinite(lat)||!Number.isFinite(lon)||!kind||!['hospital','police','fire_station'].includes(kind))return []
    return [{id:e.type+':'+e.id,name:e.tags?.name??'Unnamed '+kind.replace('_',' '),kind,lat,lon}]
   })
   const unique=Array.from(new Map(rows.filter(validFacility).map(r=>[r.id,r])).values())
   if(!unique.length||!['hospital','police','fire_station'].every(k=>unique.some(r=>r.kind===k)))throw Error('Incomplete facility response')
   const at=new Date().toISOString()
   snapshotRef.current={rows:unique,at,source:'Cached OSM snapshot'};setFacilities(unique);const stored=save(CACHE,{rows:unique,at});setFacilityStatus('Loaded '+unique.length+' OSM features at '+at+(stored?' · cached locally':' · cache unavailable'))
  }catch{const snapshot=snapshotRef.current;setFacilityStatus(snapshot.rows.length?'Live facility source unavailable. Retaining '+snapshot.rows.length+' mapped features · '+snapshot.source+': '+snapshot.at+' (not live availability)':'Facility source unavailable. No snapshot loaded; retry later.')}
 }
 const [localIncidents,setLocalIncidents]=useState<Incident[]>(cachedIncidents)
 const [remoteIncidents,setRemoteIncidents]=useState<Incident[]>([])
 const [token,setToken]=useState('')
 const [connected,setConnected]=useState(false)
 const [busy,setBusy]=useState(false)
 const [apiStatus,setApiStatus]=useState('')
 const incidents=connected?remoteIncidents:localIncidents
 async function request(path:string,body?:unknown){
  const r=await fetch('/api/v1/emergency/incidents'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error('Backend request failed ('+r.status+')')
  return r.json()
 }
 async function connect(){
  setBusy(true)
  try{const data=await request('');if(!Array.isArray(data.incidents)||!data.incidents.every(validIncident)||new Set(data.incidents.map((i:Incident)=>i.id)).size!==data.incidents.length)throw Error('Invalid scenario list');setRemoteIncidents(data.incidents);setConnected(true);setApiStatus('Connected to research database')}
  catch(e){setApiStatus(String(e))}
  finally{setBusy(false)}
 }
 async function resolve(id:number){
  if(!connected){setLocalIncidents(old=>old.map(x=>x.id===id?{...x,status:'Resolved'}:x));return}
  setBusy(true)
  try{const row=checkedIncident(await request('/'+id+'/resolve',{}));if(row.id!==id||row.status!=='Resolved')throw Error('Unexpected resolution response');setRemoteIncidents(old=>old.map(x=>x.id===id?row:x));setApiStatus('Scenario resolved')}
  catch(e){setApiStatus(String(e))}
  finally{setBusy(false)}
 }
 const [kind,setKind]=useState('Medical')
 const [severity,setSeverity]=useState('High')
 const [point,setPoint]=useState<[number,number]>(CITY_LATLNG)
 const [next,setNext]=useState(()=>Math.max(0,...cachedIncidents().map(i=>i.id))+1)
 const [storageOk,setStorageOk]=useState(true)
 useEffect(()=>{const ok=save(INCIDENTS,localIncidents);const timer=setTimeout(()=>setStorageOk(ok),0);return ()=>clearTimeout(timer)},[localIncidents])
 const candidates=facilityCandidates(point,kind,facilities)
 const coverage=validPoint(...point)?['hospital','police','fire_station'].map(type=>{
  const distances=facilities.filter(f=>f.kind===type).map(f=>distanceKm(point,[f.lat,f.lon]))
  return {type,total:distances.length,nearest:distances.length?Math.min(...distances):null,within1:distances.filter(d=>d<=1).length,within3:distances.filter(d=>d<=3).length,within5:distances.filter(d=>d<=5).length}
 }):[]
 const [routingData,setRoutingData]=useState<Awaited<ReturnType<typeof loadRoutingData>>|null>(null)
 const [frameIndex,setFrameIndex]=useState(0)
 const [routingStatus,setRoutingStatus]=useState('')
 const [floodEnabled,setFloodEnabled]=useState(false)
 const [rain,setRain]=useState(50)
 const routeGeneration=useRef(0)
 const [routingBusy,setRoutingBusy]=useState(false)
 const [route,setRoute]=useState<{lines:[number,number][][];destination:[number,number];facilityId:string;name:string;km:number;minutes:number;observed:number;count:number;floodKnown:number;baselineMinutes:number}|null>(null)
 const [alternatives,setAlternatives]=useState<NonNullable<typeof route>[]>([])
 useEffect(()=>{routeGeneration.current++;const timer=setTimeout(()=>{setRoute(null);setAlternatives([]);setRoutingStatus('');setRoutingBusy(false)},0);return ()=>clearTimeout(timer)},[point,kind,frameIndex,facilities,floodEnabled,rain])
 async function calculateRoute(){
  if(routingBusy||!validPoint(...point)||!candidates.length)return
  const generation=++routeGeneration.current
  setRoutingBusy(true);setRoute(null);setAlternatives([]);setRoutingStatus('Calculating simulation route...')
  try{
   const data=routingData??await loadRoutingData(AbortSignal.timeout(30000))
   setRoutingData(data)
   const frame=data.frames[frameIndex]
   if(!frame)throw Error('Replay frame unavailable')
   const baseline=adaptRoads(data.network,frame.roads,data.topology)
   const scores=floodEnabled?await fetchFloodScores(rain,AbortSignal.timeout(20000)):{}
   const edges=applyFloodStress(baseline,scores)
   const baseById=new Map(baseline.map(e=>[e.id,e]))
   const starts=nearbyNodes(edges,point)
   if(!starts.length)throw Error('No road endpoint within 500 m of selected location')
   const byId=new Map(edges.map(e=>[e.id,e]))
   const options:NonNullable<typeof route>[]=[]
   for(const f of candidates){
    let best:typeof route=null
    const ends=nearbyNodes(edges,[f.lat,f.lon])
    for(const start of starts)for(const end of ends){
    if(end.id===start.id)continue
    const result=shortestPath(edges,start.id,end.id,'time')
    if(!result||!result.edges.length)continue
    const selected=result.edges.map(e=>byId.get(e.id)!)
    const option={lines:selected.map(e=>e.geometry),destination:[f.lat,f.lon] as [number,number],facilityId:f.id,name:f.name,km:result.distanceKm,minutes:result.minutes,observed:selected.filter(e=>e.observed).length,count:selected.length,floodKnown:selected.filter(e=>e.floodKnown).length,baselineMinutes:selected.reduce((sum,e)=>sum+60*e.km/baseById.get(e.id)!.speedKmh,0)}
    if(!best||option.minutes<best.minutes)best=option
    }
    if(best)options.push(best)
   }
   options.sort((a,b)=>a.minutes-b.minutes||a.km-b.km)
   if(!options.length)throw Error('No connected route to the shortlisted facilities')
   if(generation===routeGeneration.current){setAlternatives(options);setRoute(options[0]);setRoutingStatus('Routes calculated for '+options.length+' of '+candidates.length+' shortlisted facilities')}
  }catch(e){if(generation===routeGeneration.current)setRoutingStatus(String(e))}
  finally{if(generation===routeGeneration.current)setRoutingBusy(false)}
 }
 return <section id="emergency" className="panel">
 <div className="panel-heading"><div><h2>Emergency Command Centre</h2><p>Simulated incident management · Research prototype only</p></div></div>
 <p>No live dispatch, emergency monitoring or verified response times. For real emergencies in India call 112.</p>
 <div className="metrics"><article><p>Scenario incidents</p><h2>{incidents.length}</h2></article><article><p>Open</p><h2>{incidents.filter(i=>i.status==='Open').length}</h2></article><article><p>Resolved</p><h2>{incidents.filter(i=>i.status==='Resolved').length}</h2></article></div>
 <div className="metrics"><article><p>Critical open scenarios</p><h2>{incidents.filter(i=>i.status==='Open'&&i.severity==='Critical').length}</h2></article><article><p>Mapped hospitals</p><h2>{facilities.filter(f=>f.kind==='hospital').length}</h2></article><article><p>Mapped police stations</p><h2>{facilities.filter(f=>f.kind==='police').length}</h2></article><article><p>Mapped fire stations</p><h2>{facilities.filter(f=>f.kind==='fire_station').length}</h2></article></div>
 <h3>Scenario priority queue</h3><p>Open simulated incidents ordered by assigned severity, then scenario ID. No automated triage or dispatch.</p><div style={{overflowX:'auto'}}><table><thead><tr><th>Scenario</th><th>Type</th><th>Priority</th><th>Location</th></tr></thead><tbody>{incidents.filter(i=>i.status==='Open').sort((a,b)=>['Critical','High','Moderate','Low'].indexOf(a.severity)-['Critical','High','Moderate','Low'].indexOf(b.severity)||a.id-b.id).map(i=><tr key={i.id}><td>{i.id}</td><td>{i.kind}</td><td>{i.severity}</td><td><button disabled={routingBusy} onClick={()=>{setPoint([i.lat,i.lon]);setKind(i.kind);setSeverity(i.severity)}}>Select scenario</button></td></tr>)}</tbody></table></div>
 <form onSubmit={async e=>{e.preventDefault();if(busy||!validPoint(...point))return;const item={kind,severity,lat:point[0],lon:point[1]};if(!connected){setLocalIncidents(old=>[...old,{...item,id:next,status:'Open'}]);setNext(n=>n+1);return}setBusy(true);try{const row=checkedIncident(await request('',item));setRemoteIncidents(old=>[row,...old]);setApiStatus('Scenario saved')}catch(e){setApiStatus(String(e))}finally{setBusy(false)}}} style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',margin:'16px 0'}}>
 <label>Incident <select value={kind} onChange={e=>setKind(e.target.value)}>{['Medical','Fire','Flood','Road accident'].map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Scenario severity <select value={severity} onChange={e=>setSeverity(e.target.value)}>{['Low','Moderate','High','Critical'].map(k=><option key={k}>{k}</option>)}</select></label>
 <span>Selected: {point[0].toFixed(5)}, {point[1].toFixed(5)}</span><button type="submit" disabled={busy||!validPoint(...point)}>Add simulated incident</button></form>
 <p>Click the map to choose an incident location inside the {CITY.name} study rectangle. Local mode stores simulated records in this browser; connected mode uses the research database. Do not enter personal or real emergency details.</p>
 {!validPoint(...point)&&<p role="status">Selected location is outside the study rectangle.</p>}<p>{!storageOk?'Browser storage unavailable; incidents may be lost on refresh.':''}</p><button type="button" disabled={connected||busy} onClick={()=>{setLocalIncidents([]);setNext(1)}}>Clear local simulated incidents</button><div><label>Research operator token <input type="password" autoComplete="off" value={token} disabled={connected||busy} onChange={e=>setToken(e.target.value)}/></label> {connected?<button disabled={busy} onClick={()=>{setConnected(false);setToken('');setRemoteIncidents([]);setApiStatus('Disconnected')}}>Disconnect</button>:<button disabled={busy||!token.trim()} onClick={connect}>Connect research database</button>} <span role="status">{apiStatus}</span></div><div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',margin:'12px 0'}}><button type="button" disabled={facilityStatus.startsWith('Loading')} onClick={loadFacilities}>Load OSM emergency facilities</button><label>Facility type <select value={filter} onChange={e=>setFilter(e.target.value)}>{['All','hospital','police','fire_station'].map(k=><option key={k} value={k}>{k.replace('_',' ')}</option>)}</select></label><span role="status">{facilityStatus}</span></div>
 <p>OSM mapped locations in the provisional {CITY.name} study rectangle. Completeness, duplicates, access, operating hours and response capacity are not verified. Loading contacts the public Overpass service.</p>
 <MapContainer center={CITY_LATLNG} zoom={12} style={{height:420,width:'100%'}}><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><Pick onPick={(lat,lon)=>setPoint([lat,lon])}/><CircleMarker center={point} radius={8} pathOptions={{color:'#0f766e',weight:3,fillOpacity:0.8}}><Popup>Selected scenario location · {kind}</Popup></CircleMarker>{incidents.map(i=><CircleMarker key={i.id} center={[i.lat,i.lon]} radius={9} pathOptions={{color:i.status==='Resolved'?'#64748b':i.severity==='Critical'?'#b91c1c':'#ea580c',fillOpacity:.8}}><Popup>Scenario {i.id}: {i.kind} · {i.severity} · {i.status}</Popup></CircleMarker>)}{facilities.filter(f=>filter==='All'||f.kind===filter).map(f=><CircleMarker key={f.id} center={[f.lat,f.lon]} radius={6} pathOptions={{color:f.kind==='hospital'?'#15803d':f.kind==='police'?'#4338ca':'#dc2626',fillOpacity:.8}}><Popup>{f.name} · {f.kind.replace('_',' ')} · OSM location, unverified availability</Popup></CircleMarker>)}{route?.lines.map((line,i)=><Polyline key={'route-'+i} positions={line} pathOptions={{color:'#2563eb',weight:5,opacity:.9,interactive:false}}/>)}{route&&<><CircleMarker center={route.destination} radius={10} pathOptions={{color:'#7c3aed',weight:3,fillOpacity:.85}}><Popup>Selected destination: {route.name} · access leg not modeled</Popup></CircleMarker><FitRoute lines={route.lines} origin={point} destination={route.destination}/></>}</MapContainer><p>Map legend: teal selected location · orange open scenario · dark red critical scenario · gray resolved scenario · blue selected road path · purple selected destination. Facilities: green hospitals · indigo police · red fire stations. OSM contributors, ODbL.</p>
 <h3>Environmental scenario context</h3><button disabled={airContext.startsWith("Loading")} onClick={loadAirContext}>Load modeled air quality</button><p role="status">{airContext}</p><p>City-scale modeled context (approximately 45 km grid), not station measurements, street exposure or a routing speed factor.</p><h3>Traffic-aware scenario routing</h3><label><input type="checkbox" checked={floodEnabled} disabled={routingBusy} onChange={e=>setFloodEnabled(e.target.checked)}/> Experimental flood speed stress</label> <label>Rainfall (mm/h) <input type="number" min={0} max={300} value={rain} disabled={routingBusy||!floodEnabled} onChange={e=>setRain(Math.max(0,Math.min(300,Number(e.target.value))))}/></label><p>Hypothetical speed reduction up to 50%; unknown susceptibility retains baseline speed. Not safe-route advice.</p><label>Replay frame <select disabled={routingBusy||!routingData} value={frameIndex} onChange={e=>setFrameIndex(Number(e.target.value))}>{(routingData?.frames??[{begin:0,end:0}]).map((f,i)=><option key={i} value={i}>Frame {i+1} · {Math.floor(f.begin/60)} min</option>)}</select></label> <button disabled={routingBusy||!candidates.length||!validPoint(...point)} onClick={calculateRoute}>Calculate simulated route</button><p role="status">{routingStatus}</p>{route&&<p>{route.name} · {route.km.toFixed(2)} km · {route.minutes.toFixed(1)} simulated minutes · {route.observed}/{route.count} edges with replay speeds{floodEnabled&&<> · {route.floodKnown}/{route.count} edges with flood scores · same path without flood stress: {route.baselineMinutes.toFixed(1)} min · modeled additional delay: {Math.max(0,route.minutes-route.baselineMinutes).toFixed(1)} min</>}</p>}{route&&<p>Replay speed coverage: {(100*route.observed/route.count).toFixed(0)}% of route edges. Remaining edges use speed-limit fallback.{floodEnabled&&<> Flood delay compares the same selected path, not an independently optimized baseline route. Unknown flood scores do not imply safe conditions.</>}</p>}<p>Research only. Uses SUMO junction connectivity, five shortlisted facilities and speed-limit fallback. Excludes access legs, turn restrictions and verified emergency response times.</p>{alternatives.length>0&&<><h3>Simulated facility route comparison</h3><p>Fastest among reachable shortlisted facilities, not a dispatch recommendation. {candidates.length-alternatives.length} shortlisted facilities have no computed connected path. Map endpoints show scenario and facility locations; access legs are excluded.</p><div style={{overflowX:'auto'}}><table><thead><tr><th>Facility</th><th>Distance (km)</th><th>Simulated minutes</th>{floodEnabled&&<th>Same-path flood delay (min)</th>}<th>Map</th></tr></thead><tbody>{alternatives.map((option,index)=><tr key={option.facilityId}><td>{option.name}{index===0?' · Fastest simulated':''}</td><td>{option.km.toFixed(2)}</td><td>{option.minutes.toFixed(1)}</td>{floodEnabled&&<td>{Math.max(0,option.minutes-option.baselineMinutes).toFixed(1)}</td>}<td><button type="button" aria-pressed={route===option} disabled={routingBusy} onClick={()=>setRoute(option)}>{route===option?'Selected':'Inspect route'}</button></td></tr>)}</tbody></table></div></>}<h3>Mapped facility proximity</h3><p>Counts within illustrative 1, 3 and 5 km straight-line radii of the selected scenario. These are not service areas, road accessibility, capacity or verified availability. Study boundary and incomplete OSM coverage may exclude facilities.</p>{coverage.length?<div style={{overflowX:'auto'}}><table><thead><tr><th>Facility type</th><th>Mapped total</th><th>Nearest (km)</th><th>Within 1 km</th><th>Within 3 km</th><th>Within 5 km</th></tr></thead><tbody>{coverage.map(r=><tr key={r.type}><td>{r.type.replace('_',' ')}</td><td>{r.total||'None mapped'}</td><td>{r.nearest===null?'Unavailable':r.nearest.toFixed(2)}</td><td>{r.total?r.within1:'—'}</td><td>{r.total?r.within3:'—'}</td><td>{r.total?r.within5:'—'}</td></tr>)}</tbody></table></div>:<p>Select a location within the study rectangle.</p>}<h3>Nearby scenario facility candidates</h3><p>Ranked by straight-line distance from the selected map point. Not road routes, travel times, dispatch recommendations or verified availability.</p>{candidates.length?<table><thead><tr><th>Mapped facility</th><th>Type</th><th>Air distance (km)</th></tr></thead><tbody>{candidates.map(f=><tr key={f.id}><td>{f.name}</td><td>{f.kind.replace('_',' ')}</td><td>{f.distanceKm.toFixed(2)}</td></tr>)}</tbody></table>:<p>No matching mapped facilities loaded.</p>}
 <div style={{overflowX:'auto'}}><table><thead><tr><th>ID</th><th>Incident</th><th>Severity</th><th>Status</th><th>Action</th></tr></thead><tbody>{incidents.map(i=><tr key={i.id}><td>{i.id}</td><td>{i.kind}</td><td>{i.severity}</td><td>{i.status}</td><td><button type="button" disabled={busy||i.status==='Resolved'} onClick={()=>resolve(i.id)}>Resolve scenario</button></td></tr>)}</tbody></table></div>
 </section>
}
