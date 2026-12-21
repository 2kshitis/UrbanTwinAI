import { useEffect, useState } from 'react'
import './EnergyIntelligence.css'
import { CITY } from '../config'

type Row = { interval_end_utc: string; generation_kwh: number | null; demand_kwh: number | null; surplus_kwh: number | null; deficit_kwh: number | null; self_consumed_kwh: number | null }
type Result = { mode: 'live_forecast' | 'historical_forecast_replay'; balance: { rows: Row[]; totals: Record<string, number | null>; complete: boolean }; weather: { retrieved_utc: string; temperature_2m: number[]; shortwave_radiation: number[] }; disclaimer: string }
const format = (v: number | null) => v == null ? 'Unavailable' : v.toFixed(2)
const localTime = (s: string) => new Date(s).toLocaleString('en-IN', {timeZone:'Asia/Kolkata', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', hour12:false})

export default function EnergyIntelligence() {
  const [capacity,setCapacity] = useState(5)
  const [reference,setReference] = useState(5)
  const [profile,setProfile] = useState('residential')
  const [ratio,setRatio] = useState(.8)
  const [query,setQuery] = useState('capacity_kwp=5&reference_kw=5&profile=residential&performance_ratio=0.8')
  const [result,setResult] = useState<Result | null>(null)
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(true)
  const [revision,setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/v1/energy/scenario?'+query,{signal:controller.signal})
      .then(r => {if(!r.ok) throw new Error('Energy scenario unavailable ('+r.status+')'); return r.json()})
      .then(data => {if(!controller.signal.aborted) setResult(data)})
      .catch(e => {if(!controller.signal.aborted) setError(String(e.message))})
      .finally(() => {if(!controller.signal.aborted) setLoading(false)})
    return () => controller.abort()
  },[query,revision])
  const rows = result?.balance.rows ?? []
  const peak = Math.max(1,...rows.flatMap(r=>[r.generation_kwh ?? 0,r.demand_kwh ?? 0]))
  return <section id="energy" className="panel energy-panel">
    <div className="panel-heading"><div><h2>Energy intelligence</h2><p>Hypothetical solar and electricity demand scenario for {CITY.name}</p></div></div>
    <section aria-label="Spatial solar analysis">
      <h3>Spatial solar planning</h3>
      <p><a href="#city-map">Open spatial explorer</a> and select Rooftop solar capacity to inspect buildings, compare ranked 500 m zones and export their statistics. Use an individual building estimate as an input to the scenario below (0.1–10,000 kWp).</p>
      <p>Loaded footprint totals are not citywide inventories. The map assumes 50% usable footprint and 200 Wp/m²; the scenario below models generation and demand independently, without assessing roof suitability.</p>
    </section>
    <form className="energy-controls" onSubmit={e=>{e.preventDefault();setLoading(true);setError('');setResult(null);setQuery(new URLSearchParams({capacity_kwp:String(capacity),reference_kw:String(reference),profile,performance_ratio:String(ratio)}).toString());setRevision(v=>v+1)}}>
      <label>Solar capacity (kWp)<input type="number" min=".1" max="10000" step=".1" required value={capacity} onChange={e=>setCapacity(e.target.valueAsNumber)}/></label>
      <label>Reference demand (kW)<input type="number" min=".1" max="10000" step=".1" required value={reference} onChange={e=>setReference(e.target.valueAsNumber)}/></label>
      <label>Performance ratio<input type="number" min=".1" max="1" step=".01" required value={ratio} onChange={e=>setRatio(e.target.valueAsNumber)}/></label>
      <label>Demand profile<select value={profile} onChange={e=>setProfile(e.target.value)}><option value="residential">Residential</option><option value="commercial">Commercial</option></select></label>
      <button type="submit" disabled={loading}>Run scenario</button>
    </form>
    {loading && <p role="status">Loading energy scenario…</p>}
    {error && <p role="alert">{error}. Run scenario to retry.</p>}
    {result && <>
      <p role="status"><strong>{result.mode === 'live_forecast' ? 'Live modeled forecast' : 'Saved forecast replay (not live)'}</strong>{result.mode !== 'live_forecast' && ' · Live weather unavailable or rate-limited. Showing a dated forecast snapshot.'}</p>
      <div className="energy-metrics">{Object.entries(result.balance.totals).map(([key,value])=><article key={key}><span>{key.replace('_kwh','').replaceAll('_',' ')}</span><strong>{format(value)}{value != null ? ' kWh':''}</strong></article>)}</div>
      <h3>Environmental drivers</h3>
      <p>Modeled outdoor temperature and horizontal solar radiation from the same weather window. Cooling demand increases above 26°C in the synthetic profile.</p>
      <div className="energy-metrics">
        <article><span>Peak outdoor temperature</span><strong>{format(Math.max(...result.weather.temperature_2m))} °C</strong></article>
        <article><span>Peak hourly radiation</span><strong>{format(Math.max(...result.weather.shortwave_radiation))} W/m²</strong></article>
      </div>
      <p><a href="#environment">Explore environmental air quality</a>. Air pollution is not used to estimate PV output or electricity demand.</p>
      <h3>Hourly energy balance (IST interval end)</h3>
      <p>Solar generation / electricity demand. Each bar represents one hour.</p>
      <div className="energy-chart">{rows.map(r=><div className="energy-hour" key={r.interval_end_utc}><span>{localTime(r.interval_end_utc)}</span><div><div className="energy-solar" style={{width:((r.generation_kwh??0)/peak*100)+'%'}}/><div className="energy-demand" style={{width:((r.demand_kwh??0)/peak*100)+'%'}}/></div><span>{format(r.generation_kwh)} / {format(r.demand_kwh)}</span></div>)}</div>
      <p>{result.disclaimer} No battery storage or grid constraints. Weather model: <a href="https://open-meteo.com/">Open-Meteo</a>. Retrieved: {result.weather.retrieved_utc}.</p>
    </>}
  </section>
}
