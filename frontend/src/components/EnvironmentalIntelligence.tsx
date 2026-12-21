import { useEffect, useState } from 'react'
import './EnvironmentalIntelligence.css'
import { CITY } from '../config'

const fields = [['pm2_5','PM2.5'],['pm10','PM10'],['carbon_monoxide','CO'],['nitrogen_dioxide','NO₂'],['sulphur_dioxide','SO₂'],['ozone','O₃']]
type Payload = { status: string; stale?: boolean; retrieved_at: string; latitude: number; longitude: number; times: string[]; pollutants: Record<string, (number | null)[]>; unit: string }

export default function EnvironmentalIntelligence() {
  const [data,setData] = useState<Payload|null>(null)
  const [status,setStatus] = useState('Loading modeled concentrations…')
  const [field,setField] = useState('pm2_5')
  const [hour,setHour] = useState(0)
  const [refresh,setRefresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/v1/environment/air-quality',{signal:controller.signal}).then(async r => {
      if (!r.ok) throw new Error('Unavailable')
      const p: Payload = await r.json()
      if (p.status !== 'available' || !p.times?.length) throw new Error('Unavailable')
      if (controller.signal.aborted) return
      const now = Date.now()
      const index = p.times.reduce((best,t,i) => Math.abs(Date.parse(t)-now)<Math.abs(Date.parse(p.times[best])-now)?i:best,0)
      setHour(index); setData(p); setStatus(p.stale ? 'Showing cached modeled concentrations; provider refresh failed.' : 'Available')
    }).catch(() => { if (!controller.signal.aborted) setStatus('Environmental data unavailable. Try again later.') })
    return () => controller.abort()
  },[refresh])
  const values = data?.pollutants[field] ?? []
  const max = Math.max(1,...values.map(v=>v??0))
  const format = (t:string) => new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
  return <section id="environment" className="panel environment-panel">
    <div className="panel-heading"><div><h2>Environmental intelligence</h2><p>{CITY.name} regional air quality · Modeled concentrations</p></div><button className="environment-refresh" onClick={()=>{setStatus('Loading modeled concentrations…');setData(null);setRefresh(n=>n+1)}}>Refresh data</button></div>
    <p className="environment-note">Open-Meteo / CAMS global · Approx. 45 km model resolution. Not ground-station observations, street-level estimates or Indian AQI.</p>
    <p role="status">{status}</p>
    {data && <><p>Retrieved: {format(data.retrieved_at)} IST{data.stale ? ' · stale cache' : ''} · Model initialization time unavailable · Grid: {data.latitude.toFixed(2)}, {data.longitude.toFixed(2)}</p>
    <label>Valid time (IST) <select value={hour} onChange={e=>setHour(Number(e.target.value))}>{data.times.map((t,i)=><option key={t} value={i}>{format(t)}</option>)}</select></label>
    <div className="environment-metrics">{fields.map(([key,label])=><button key={key} aria-pressed={field===key} onClick={()=>setField(key)}><span>{label}</span><strong>{data.pollutants[key]?.[hour]?.toFixed(1)??'Unavailable'}</strong><small>{data.unit}</small></button>)}</div>
    <h3>{fields.find(f=>f[0]===field)?.[1]} hourly modeled concentrations</h3>
    <div className="environment-chart" aria-label="Hourly concentration timeline">{values.map((v,i)=><button key={i} title={`${format(data.times[i])}: ${v??'Unavailable'} ${data.unit}`} aria-label={`${format(data.times[i])}: ${v??'Unavailable'}`} aria-pressed={hour===i} onClick={()=>setHour(i)}><span style={{height:v===null?'0%':`${Math.max(2,v/max*100)}%`}}/>{v===null?'×':''}</button>)}</div><small>Hourly valid times in IST · Missing values marked × · Chart scale varies by pollutant</small></>}
    <HistoricalForecast />
    <CombinedScenario />
    <p><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">Copernicus Atmosphere Monitoring Service</a></p>
  </section>
}

type Replay = { available_dates:string[]; mode:string; source:string; issue_time_utc:string; unit:string; predictions:{pollutant:string; horizon_hours:number; prediction:number; reference:number; persistence:number}[]; limitations:string }
function HistoricalForecast() {
  const [date,setDate] = useState('2024-12-30')
  const [dates,setDates] = useState<string[]>([])
  const [replay,setReplay] = useState<Replay|null>(null)
  const [status,setStatus] = useState('Loading historical example…')
  useEffect(()=>{
    const controller = new AbortController()
    fetch('/api/v1/environment/forecast/replay?date='+encodeURIComponent(date),{signal:controller.signal}).then(async r=>{
      if (!r.ok) throw new Error('Unavailable')
      const p:Replay = await r.json()
      if(p.mode !== 'historical_replay' || !Array.isArray(p.predictions)) throw new Error('Invalid replay')
      if(!controller.signal.aborted){setReplay(p);setDates(p.available_dates ?? []);setStatus('Historical example available')}
    }).catch(()=>{if(!controller.signal.aborted)setStatus('Historical replay unavailable')})
    return ()=>controller.abort()
  },[date])
  return <section aria-label="Historical pollution forecast">
    <h3>Historical pollution forecast replay</h3>
    <p className="environment-note">Retrospective CAMS EAC4 model demonstration. Not a live forecast or ground-station measurement.</p>
    {dates.length > 0 && <label>Historical date (UTC) <select value={date} onChange={e=>{setReplay(null);setStatus('Loading historical example…');setDate(e.target.value)}}>{dates.map(d=><option key={d} value={d}>{d}</option>)}</select></label>}
    <p role="status">{status}</p>
    {replay && <><p>Issue time: {new Date(replay.issue_time_utc).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {replay.source} · {replay.unit}</p>
    <div className="environment-metrics">{replay.predictions.map(r=><div key={r.pollutant+r.horizon_hours}><h4>{r.pollutant==='pm2_5'?'PM2.5':'PM10'} · {r.horizon_hours}h</h4><p>AI prediction: <strong>{r.prediction.toFixed(1)}</strong></p><p>Reanalysis reference: {r.reference.toFixed(1)}</p><p>Persistence baseline: {r.persistence.toFixed(1)}</p></div>)}</div>
    <small>{replay.limitations}</small></>}
  </section>
}

type Combined = {mode:string; environment:Replay; traffic:{simulated_roads:number; forecast_minute:number; predicted_congestion_distribution:Record<string,number>}; limitations:string[]}
function CombinedScenario(){
  const [date,setDate]=useState('2024-12-30')
  const [scenario,setScenario]=useState('morning_rush')
  const [minute,setMinute]=useState(60)
  const [result,setResult]=useState<Combined|null>(null)
  const [status,setStatus]=useState('Select inputs and run a hypothetical scenario.')
  const [request,setRequest]=useState<{query:string}|null>(null)
  useEffect(()=>{
    if(!request)return
    const controller=new AbortController()
    fetch('/api/v1/intelligence/environment-traffic?'+request.query,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw new Error('Unavailable')
      const p:Combined=await r.json()
      if(p.mode!=='hypothetical_simulation')throw new Error('Invalid response')
      if(!controller.signal.aborted){setResult(p);setStatus('Scenario available')}
    }).catch(()=>{if(!controller.signal.aborted)setStatus('Scenario unavailable. Try another input.')})
    return ()=>controller.abort()
  },[request])
  return <section aria-label="Combined environmental traffic scenario">
    <h3>Environmental and traffic scenario</h3>
    <p className="environment-note">Hypothetical comparison only. Historical pollution and simulated traffic are not synchronized.</p>
    <label>Historical date (UTC) <select value={date} onChange={e=>setDate(e.target.value)}>{['2024-07-01','2024-08-01','2024-09-01','2024-10-01','2024-11-01','2024-12-01','2024-12-30'].map(d=><option key={d}>{d}</option>)}</select></label>
    <label> Traffic scenario <select value={scenario} onChange={e=>setScenario(e.target.value)}>{['early_morning','morning_rush','afternoon','evening_rush','night','variable_demand'].map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
    <label> Simulation minute <input type="number" min={1} max={235} value={minute} onChange={e=>setMinute(Number(e.target.value))}/></label>
    <button className="environment-refresh" disabled={!Number.isInteger(minute)||minute<1||minute>235} onClick={()=>{setResult(null);setStatus('Running scenario…');setRequest({query:new URLSearchParams({date,traffic_scenario:scenario,minute:String(minute)}).toString()})}}>Run scenario</button>
    <p role="status">{status}</p>
    {result && <><p>Historical issue time: {result.environment.issue_time_utc} · Traffic forecast minute: {result.traffic.forecast_minute}</p>
    <h4>Regional modeled pollution predictions ({result.environment.unit})</h4>
    <div className="environment-metrics">{result.environment.predictions.map(r=><div key={r.pollutant+r.horizon_hours}>{r.pollutant==='pm2_5'?'PM2.5':'PM10'} · {r.horizon_hours}h <strong>{r.prediction.toFixed(1)}</strong></div>)}</div>
    <h4>Simulated congestion · {result.traffic.simulated_roads} roads</h4>
    <div className="environment-metrics">{Object.entries(result.traffic.predicted_congestion_distribution).map(([k,v])=><div key={k}>{k}: <strong>{v}</strong></div>)}</div>
    {result.limitations.map(l=><p key={l} className="environment-note">{l}</p>)}</>}
  </section>
}
