import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, Polyline, Popup, GeoJSON, Circle, useMapEvents } from 'react-leaflet'
import type { GeoJsonObject } from 'geojson'
import type { RoadNetwork } from './TrafficMap'
import { roadLabel } from './roadLabel'
import { CITY, CITY_LATLNG, dataUrl } from '../config'
type Route = {edges:string[];cost_seconds:number}
type Dispatch = {baseline_order:string[];scenario_order:string[];candidates:{origin:string;baseline:Route|null;scenario:Route|null;status:string}[]}
type RouteComparison = {baseline:Route|null;scenario:Route|null}
type Result = {road_id:string; score:number|null; terrain_factors?:Record<string,number>}
type MobilityRoad = {road_id:string; baseline_speed_kmh:number|null; scenario_speed_kmh:number|null; assumed_speed_reduction_fraction:number|null; status:string}
type Mobility = {roads:MobilityRoad[]; matched_roads:number; traffic_roads:number}
type Scenario = {roads:Result[]; available:number; mean_score:number|null; water_balance:{residual_runoff_mm:number}}
type ExposureRoad = {edge_id:string;name:string;road_class:string;geometry:{type:'LineString';coordinates:number[][]}}
type RoadExposure = {mode:string;real_world_validated:boolean;zone:{longitude:number;latitude:number;radius_m:number};intersecting_segments:number;total_segments:number;illustrative_drainage_stress:number;roads:ExposureRoad[];limitations:string[]}
function ExposureCenterPicker({enabled,onPick}:{enabled:boolean;onPick:(point:[number,number])=>void}){
 useMapEvents({click(event){if(enabled)onPick([event.latlng.lat,event.latlng.lng])}})
 return null
}
const color = (v:number|null|undefined) => v==null?'#777':v<20?'#16a34a':v<40?'#eab308':v<60?'#ea580c':'#dc2626'
export default function FloodMap(){
 const [dispatchEnabled,setDispatchEnabled]=useState(false)
 const [origins,setOrigins]=useState<string[]>([])
 const [dispatch,setDispatch]=useState<Dispatch|null>(null)
 const [dispatchError,setDispatchError]=useState('')
 const [routeEnabled,setRouteEnabled]=useState(false)
 const [eligible,setEligible]=useState<string[]>([])
 const [start,setStart]=useState('')
 const [end,setEnd]=useState('')
 const [routes,setRoutes]=useState<RouteComparison|null>(null)
 const [routeError,setRouteError]=useState('')
 const [routeLoading,setRouteLoading]=useState(false)
 const [network,setNetwork]=useState<RoadNetwork|null>(null)
 const [waterways,setWaterways]=useState<GeoJsonObject|null>(null)
 const [scenario,setScenario]=useState<Scenario|null>(null)
 const [rain,setRain]=useState(50)
 const [duration,setDuration]=useState(120)
 const [drain,setDrain]=useState(10)
 const [runoff,setRunoff]=useState(.8)
 const [mobility,setMobility]=useState<Mobility|null>(null)
 const [trafficEnabled,setTrafficEnabled]=useState(false)
 const [trafficScenario,setTrafficScenario]=useState('morning_rush')
 const [minute,setMinute]=useState(60)
 const [reduction,setReduction]=useState(.5)
 const [trafficLoading,setTrafficLoading]=useState(false)
 const [trafficError,setTrafficError]=useState('')
 const [showWater,setShowWater]=useState(true)
 const [exposureEnabled,setExposureEnabled]=useState(false)
 const [exposureCenter,setExposureCenter]=useState<[number,number]>(CITY_LATLNG)
 const [exposureRadius,setExposureRadius]=useState(500)
 const [exposureDrain,setExposureDrain]=useState(30)
 const [exposure,setExposure]=useState<RoadExposure|null>(null)
 const [exposureLoading,setExposureLoading]=useState(false)
 const [exposureError,setExposureError]=useState('')
 const [error,setError]=useState('')
 const [dataError,setDataError]=useState('')
 const [loading,setLoading]=useState(true)
 const [selected,setSelected]=useState<string|null>(null)
 useEffect(()=>{
  const c=new AbortController()
  Promise.all([dataUrl('traffic_roads.geojson'),dataUrl('flood/waterways.geojson')].map(async url=>{const r=await fetch(url,{signal:c.signal});if(!r.ok)throw Error('Dataset unavailable');return r.json()})).then(([n,w])=>{if(!c.signal.aborted){setNetwork(n);setWaterways(w)}}).catch(()=>{if(!c.signal.aborted)setDataError('Map datasets unavailable. Refresh to retry.')})
  return ()=>c.abort()
 },[])
 useEffect(()=>{
  const c=new AbortController()
  const timer=setTimeout(async()=>{
   setLoading(true);setError('')
   try{
    const q=new URLSearchParams({intensity_mm_h:String(rain),duration_minutes:String(duration),drainage_mm_h:String(drain),runoff_coefficient:String(runoff)})
    const r=await fetch('/api/v1/flood/scenario?'+q,{signal:c.signal})
    if(!r.ok)throw Error('Scenario unavailable')
    const data=await r.json()
    if(!c.signal.aborted)setScenario(data)
   }catch{if(!c.signal.aborted){setError('Scenario unavailable. Change a control to retry.');setScenario(null)}}
   finally{if(!c.signal.aborted)setLoading(false)}
  },300)
  return ()=>{clearTimeout(timer);c.abort()}
 },[rain,duration,drain,runoff])
 useEffect(()=>{
  if(!trafficEnabled)return
  const c=new AbortController()
  const timer=setTimeout(async()=>{
   setTrafficLoading(true);setTrafficError('')
   try{
    const q=new URLSearchParams({traffic_scenario:trafficScenario,minute:String(minute),maximum_speed_reduction:String(reduction),intensity_mm_h:String(rain),duration_minutes:String(duration),drainage_mm_h:String(drain),runoff_coefficient:String(runoff)})
    const r=await fetch('/api/v1/flood/mobility?'+q,{signal:c.signal})
    if(!r.ok)throw Error('Mobility unavailable')
    const data=await r.json()
    if(!c.signal.aborted)setMobility(data)
   }catch{if(!c.signal.aborted){setMobility(null);setTrafficError('Combined scenario unavailable.')}}
   finally{if(!c.signal.aborted)setTrafficLoading(false)}
  },400)
  return ()=>{clearTimeout(timer);c.abort()}
 },[trafficEnabled,trafficScenario,minute,reduction,rain,duration,drain,runoff])
 useEffect(()=>{
  if(!routeEnabled)return
  const c=new AbortController()
  fetch('/api/v1/flood/routing/endpoints',{signal:c.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(!c.signal.aborted)setEligible(d.road_ids)}).catch(()=>{if(!c.signal.aborted)setRouteError('Routing endpoints unavailable.')})
  return ()=>c.abort()
 },[routeEnabled])
 useEffect(()=>{
  if(!routeEnabled||!start||!end)return
  const c=new AbortController()
  const timer=setTimeout(async()=>{
   setRouteLoading(true);setRouteError('')
   try{
    const q=new URLSearchParams({start,end,intensity_mm_h:String(rain),duration_minutes:String(duration),drainage_mm_h:String(drain),runoff_coefficient:String(runoff),maximum_speed_reduction:String(reduction)})
    const r=await fetch('/api/v1/flood/routing?'+q,{signal:c.signal})
    if(!r.ok)throw Error()
    const d=await r.json()
    if(!c.signal.aborted)setRoutes(d)
   }catch{if(!c.signal.aborted){setRoutes(null);setDispatch(null);setRouteError('Route comparison unavailable.')}}
   finally{if(!c.signal.aborted)setRouteLoading(false)}
  },350)
  return ()=>{clearTimeout(timer);c.abort()}
 },[routeEnabled,start,end,rain,duration,drain,runoff,reduction])
 useEffect(()=>{
  if(!routeEnabled||!dispatchEnabled||!origins.length||!end)return
  const c=new AbortController()
  const timer=setTimeout(async()=>{
   setDispatch(null);setDispatchError('')
   try{
    const q=new URLSearchParams({destination:end,intensity_mm_h:String(rain),duration_minutes:String(duration),drainage_mm_h:String(drain),runoff_coefficient:String(runoff),maximum_speed_reduction:String(reduction)})
    origins.forEach(o=>q.append('origins',o))
    const r=await fetch('/api/v1/flood/response?'+q,{signal:c.signal})
    if(!r.ok)throw Error()
    const d=await r.json()
    if(!c.signal.aborted)setDispatch(d)
   }catch{if(!c.signal.aborted)setDispatchError('Response comparison unavailable.')}
  },350)
  return ()=>{clearTimeout(timer);c.abort()}
 },[routeEnabled,dispatchEnabled,origins,end,rain,duration,drain,runoff,reduction])
 const eligibleSet=useMemo(()=>new Set(eligible),[eligible])
 const routeOptions=useMemo(()=>network?.features.filter(f=>eligibleSet.has(f.properties.edge_id)).map(f=>({id:f.properties.edge_id,label:roadLabel(f.properties)})).sort((a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id))??[],[network,eligibleSet])
 async function loadExposure(){
  setExposureLoading(true);setExposureError('')
  try{
   const q=new URLSearchParams({longitude:String(exposureCenter[1]),latitude:String(exposureCenter[0]),radius_m:String(exposureRadius),rainfall_mm_h:String(rain),drainage_capacity_mm_h:String(exposureDrain)})
   const r=await fetch('/api/v1/intelligence/road-exposure?'+q)
   if(!r.ok)throw Error('Exposure screen unavailable')
   const data:RoadExposure=await r.json()
   if(data.mode!=='hypothetical_geographic_exposure'||!Array.isArray(data.roads)||!Number.isFinite(data.intersecting_segments)||!Number.isFinite(data.illustrative_drainage_stress))throw Error('Invalid exposure response')
   setExposure(data)
  }catch{setExposure(null);setExposureError('Road exposure screen unavailable. Adjust the scenario or try again.')}
  finally{setExposureLoading(false)}
 }
 const mobilityScores=useMemo(()=>new Map(mobility?.roads.map(r=>[r.road_id,r])),[mobility])
 const selectedMobility=selected?mobilityScores.get(selected):undefined
 const scores=useMemo(()=>new Map(scenario?.roads.map(r=>[r.road_id,r])),[scenario])
 const road=network?.features.find(f=>f.properties.edge_id===selected)
 const result=selected?scores.get(selected):undefined
 return <section id="flood" className="panel">
 <div className="panel-heading"><div><h2>Flood intelligence laboratory</h2><p>Hypothetical rainfall and terrain susceptibility · {CITY.studyArea}</p></div></div>
 <p>Experimental index, not flood probability, inundation depth or safe travel advice. No observed flood validation.</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:20,margin:'16px 0'}}>
 {([{label:'Rainfall (mm/h)',value:rain,min:0,max:300,step:5,set:setRain},{label:'Duration (min)',value:duration,min:15,max:1440,step:15,set:setDuration},{label:'Drainage (mm/h)',value:drain,min:0,max:300,step:5,set:setDrain},{label:'Runoff coefficient',value:runoff,min:0,max:1,step:.05,set:setRunoff}]).map(c=><label key={c.label}>{c.label}: {c.value}<input style={{display:'block'}} type="range" min={c.min} max={c.max} step={c.step} value={c.value} onChange={e=>{setLoading(true);setRoutes(null);if(trafficEnabled)setTrafficLoading(true);c.set(Number(e.target.value))}}/></label>)}
 </div>
 <p aria-live="polite">{loading?'Updating scenario…':scenario? `Residual runoff: ${scenario.water_balance.residual_runoff_mm.toFixed(2)} mm · Mean index: ${scenario.mean_score?.toFixed(2)??'Unavailable'} · ${scenario.available} available roads`:'Scenario unavailable'}</p>
 {(error||dataError)&&<p role="alert">{error} {dataError}</p>}
 <div style={{padding:'12px 0'}}>
 <label><input type="checkbox" checked={trafficEnabled} onChange={e=>{setTrafficEnabled(e.target.checked);setTrafficLoading(e.target.checked)}}/> Show hypothetical traffic speed impact</label>
 {trafficEnabled&&<div style={{display:'flex',flexWrap:'wrap',gap:16,margin:'12px 0'}}>
 <label>Traffic replay <select value={trafficScenario} onChange={e=>{setTrafficLoading(true);setTrafficScenario(e.target.value)}}>{['early_morning','morning_rush','afternoon','evening_rush','night','variable_demand'].map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
 <label>Replay minute: {minute}<input type="range" min={5} max={235} step={5} value={minute} onChange={e=>{setTrafficLoading(true);setMinute(Number(e.target.value))}}/></label>
 <label>Maximum assumed speed reduction: {Math.round(reduction*100)}%<input type="range" min={0} max={.9} step={.05} value={reduction} onChange={e=>{setTrafficLoading(true);setRoutes(null);setReduction(Number(e.target.value))}}/></label>
 <p aria-live="polite">{trafficLoading?'Updating traffic impact…':trafficError|| (mobility? `${mobility.matched_roads}/${mobility.traffic_roads} replay roads matched`:'No traffic data')}</p>
 </div>}
 {trafficEnabled&&<p>Assumed speed reduction on SUMO replay, not predicted road closures or actual traffic redistribution.</p>}
 </div>
 <div style={{padding:'12px 0'}}>
 <label><input type="checkbox" checked={routeEnabled} onChange={e=>{setRouteEnabled(e.target.checked);setRoutes(null);setRouteError('')}}/> Compare experimental routes</label>
 {routeEnabled&&<div>
 <p>Static reference travel costs, not live navigation or flood-safe routes. Select road segments from the map or list.</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
 {([{label:'Origin road',value:start,set:setStart},{label:'Destination road',value:end,set:setEnd}]).map(c=><label key={c.label}>{c.label}<select aria-label={c.label} style={{display:'block',maxWidth:260}} value={c.value} onChange={e=>{setRoutes(null);c.set(e.target.value)}}><option value="">Select road</option>{routeOptions.map(o=><option key={o.id} value={o.id}>{o.label} ({o.id})</option>)}</select></label>)}
 <label>Route maximum reduction: {Math.round(reduction*100)}%<input type="range" min={0} max={.9} step={.05} value={reduction} onChange={e=>{setRoutes(null);if(trafficEnabled)setTrafficLoading(true);setReduction(Number(e.target.value))}}/></label>
 </div>
 <p aria-live="polite">{routeError||(!start||!end?'Choose both endpoints.':routeLoading?'Comparing routes…':routes?routes.baseline&&routes.scenario?`Baseline: ${(routes.baseline.cost_seconds/60).toFixed(2)} min · Scenario: ${(routes.scenario.cost_seconds/60).toFixed(2)} min`:'No connected route in the modeled network.':'Waiting for comparison…')}</p>
 <label><input type="checkbox" checked={dispatchEnabled} onChange={e=>{setDispatchEnabled(e.target.checked);setDispatch(null)}}/> Compare hypothetical response origins</label>
 {dispatchEnabled&&<div>
 <p>Experimental planning only. No actual ambulance locations, availability or emergency priority. Uses the destination road above.</p>
 <label>Response origins (up to 10)<select aria-label="Response origins" multiple size={5} style={{display:'block',maxWidth:'100%'}} value={origins} onChange={e=>{setDispatch(null);setOrigins(Array.from(e.target.selectedOptions,o=>o.value).slice(0,10))}}>{routeOptions.map(o=><option key={o.id} value={o.id}>{o.label} ({o.id})</option>)}</select></label>
 <p aria-live="polite">{dispatchError||(!origins.length||!end?'Select origins and destination.':dispatch?'Response comparison ready':'Comparing response origins…')}</p>
 {dispatch&&<div style={{overflowX:'auto'}}><table><thead><tr><th>Origin</th><th>Baseline (min)</th><th>Scenario (min)</th><th>Scenario rank</th></tr></thead><tbody>{dispatch.candidates.map(c=><tr key={c.origin}><td>{c.origin}</td><td>{c.baseline?(c.baseline.cost_seconds/60).toFixed(2):'Unreachable'}</td><td>{c.scenario?(c.scenario.cost_seconds/60).toFixed(2):'Unreachable'}</td><td>{c.scenario?dispatch.scenario_order.indexOf(c.origin)+1:'Unavailable'}</td></tr>)}</tbody></table></div>}
 </div>}
 <p><span style={{color:'#60a5fa'}}>● Baseline</span> · <span style={{color:'#e879f9'}}>● Rainfall-adjusted</span></p>
 </div>}
 </div>
 <div style={{padding:'12px 0',borderTop:'1px solid #64748b'}}>
 <label><input type="checkbox" checked={exposureEnabled} onChange={e=>{setExposureEnabled(e.target.checked);setExposureError('')}}/> Show illustrative road exposure screen</label>
 {exposureEnabled&&<div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:16,margin:'12px 0'}}>
 <p>Click the map to set the circle centre. This is a user-defined scenario zone, not a flood extent.</p>
 <label>Radius: {exposureRadius} m<input type="range" min={100} max={2000} step={100} value={exposureRadius} onChange={e=>{setExposure(null);setExposureRadius(Number(e.target.value))}}/></label>
 <label>Assumed drainage: {exposureDrain} mm/h<input type="range" min={1} max={300} step={1} value={exposureDrain} onChange={e=>{setExposure(null);setExposureDrain(Number(e.target.value))}}/></label>
 <button type="button" disabled={exposureLoading} onClick={loadExposure}>{exposureLoading?'Screening roads…':'Update exposure screen'}</button>
 <p>Centre: {exposureCenter[0].toFixed(5)}, {exposureCenter[1].toFixed(5)} · Rainfall input: {rain} mm/h</p>
 {exposureError&&<p role="alert">{exposureError}</p>}
 {exposure&&<div aria-live="polite"><p>{exposure.intersecting_segments} road features intersect the circle · Illustrative drainage stress: {(100*exposure.illustrative_drainage_stress).toFixed(0)}% · Not a flood forecast or closure indicator.</p>
 <div style={{overflowX:'auto'}}><table><thead><tr><th>Road</th><th>Road class</th><th>Edge ID</th></tr></thead><tbody>{exposure.roads.slice(0,10).map(r=><tr key={r.edge_id}><td>{r.name}</td><td>{r.road_class}</td><td>{r.edge_id}</td></tr>)}</tbody></table></div>
 {exposure.roads.length>10&&<small>Showing 10 of {exposure.roads.length} intersecting road features. Click a highlighted road on the map to inspect it.</small>}
 <p>{exposure.limitations.join(' ')}</p></div>}
 </div>}
 </div>
 <label><input type="checkbox" checked={showWater} onChange={e=>setShowWater(e.target.checked)}/> Show mapped waterways</label>
 <p>{trafficEnabled?'Map legend: assumed speed reduction (%)':'Map legend: susceptibility index'}</p>
 <div style={{display:'flex',gap:12,flexWrap:'wrap',margin:'12px 0'}}>{[[0,'0–19'],[20,'20–39'],[40,'40–59'],[60,'60–100']].map(([v,l])=><span key={l}><span style={{color:color(Number(v))}}>●</span> {l}</span>)}<span>● Unavailable / updating</span></div>
 {network&&<MapContainer center={CITY_LATLNG} zoom={14} preferCanvas style={{height:520,width:'100%',background:'#152820'}}><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><ExposureCenterPicker enabled={exposureEnabled} onPick={point=>{setExposureCenter(point);setExposure(null)}}/>{exposureEnabled&&<Circle center={exposureCenter} radius={exposureRadius} interactive={false} pathOptions={{color:'#f97316',fillColor:'#f97316',fillOpacity:.08,weight:2,dashArray:'6 5'}}/>}{exposureEnabled&&exposure?.roads.map(r=><Polyline key={'exposure-'+r.edge_id} positions={r.geometry.coordinates.map(([x,y])=>[y,x] as [number,number])} pathOptions={{color:'#c2410c',weight:6,opacity:.95}}><Popup>{r.name} · {r.road_class} · Illustrative exposure only</Popup></Polyline>)}{showWater&&waterways&&<GeoJSON data={waterways} style={{color:'#38bdf8',weight:3,opacity:.85}}/>}{network.features.filter(f=>f.geometry.coordinates.length>=2).map(f=>{const id=f.properties.edge_id;const v=trafficEnabled?(trafficLoading?null:(mobilityScores.get(id)?.assumed_speed_reduction_fraction==null?null:100*mobilityScores.get(id)!.assumed_speed_reduction_fraction!)):(loading?null:scores.get(id)?.score);return <Polyline key={id} positions={f.geometry.coordinates.map(([x,y])=>[y,x] as [number,number])} pathOptions={{color:color(v),weight:selected===id?7:3,opacity:.9}} eventHandlers={{click:()=>setSelected(id)}}><Popup>{roadLabel(f.properties)} · {trafficEnabled?'Assumed reduction (%)':'Index'}: {v==null?'Unavailable':v.toFixed(2)}</Popup></Polyline>})}{routeEnabled&&!routeLoading&&routes&&([['baseline','#60a5fa'],['scenario','#e879f9']] as const).map(([kind,shade])=>{const ids=new Set(routes[kind]?.edges??[]);return network.features.filter(f=>ids.has(f.properties.edge_id)&&f.geometry.coordinates.length>=2).map(f=><Polyline key={kind+f.properties.edge_id} positions={f.geometry.coordinates.map(([x,y])=>[y,x] as [number,number])} interactive={false} pathOptions={{color:shade,weight:kind==='baseline'?9:5,opacity:.95,dashArray:kind==='scenario'?'8 5':undefined}}/>)})}</MapContainer>}
 {road&&!loading&&<article style={{padding:16}}><h3>{roadLabel(road.properties)}</h3>{routeEnabled&&selected&&eligibleSet.has(selected)&&<div><button onClick={()=>{setRoutes(null);setStart(selected)}}>Use as origin</button> <button onClick={()=>{setRoutes(null);setEnd(selected)}}>Use as destination</button></div>}<p>Road ID: {selected} · Index: {result?.score??'Unavailable'}</p>{Object.entries(result?.terrain_factors??{}).map(([k,v])=><p key={k}>{k.replaceAll('_',' ')}: {v.toFixed(3)}</p>)}</article>}
 {trafficEnabled&&road&&!trafficLoading&&<article style={{padding:16}}><h3>Selected road traffic impact</h3><p>Baseline speed: {selectedMobility?.baseline_speed_kmh?.toFixed(2)??'Unavailable'} km/h · Scenario speed: {selectedMobility?.scenario_speed_kmh?.toFixed(2)??'Unavailable'} km/h</p><p>Assumed reduction: {selectedMobility?.assumed_speed_reduction_fraction==null?'Unavailable':(100*selectedMobility.assumed_speed_reduction_fraction).toFixed(2)+'%'}</p></article>}
 <p>Sources: Copernicus GLO-30 surface model and OpenStreetMap. Waterways may be incomplete; bridges and drainage infrastructure are not hydraulically modeled.</p>
 </section>
}
