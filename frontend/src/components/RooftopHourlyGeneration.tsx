import { useEffect, useState } from 'react'
import { forecastModeLabel, parseRooftopForecast } from './rooftopHourlyForecast.ts'
import type { Forecast, Hour } from './rooftopHourlyForecast.ts'

const intervalTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export default function RooftopHourlyGeneration({ capacity, ratio }: { capacity: number; ratio: number }) {
  const [attempt, setAttempt] = useState(0)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!attempt) return
    const controller = new AbortController()
    const query = new URLSearchParams({ capacity_kwp: String(capacity), performance_ratio: String(ratio) })
    async function load() {
      try {
        const response = await fetch('/api/v1/energy/scenario?' + query, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = parseRooftopForecast(await response.json())
        if (!data) throw new Error()
        if (!controller.signal.aborted) setForecast(data)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt, capacity, ratio])

  if (capacity < 0.1 || capacity > 10000) return <p>Hourly forecasts support capacities from 0.1 to 10,000 kWp.</p>
  if (!forecast) return <>
    <button type="button" disabled={attempt > 0 && !failed} onClick={() => {
      setFailed(false)
      setAttempt(value => value + 1)
    }}>{failed ? 'Retry hourly forecast' : 'Load hourly solar forecast'}</button>
    {attempt > 0 && <p role="status">{failed ? 'Hourly forecast unavailable.' : 'Loading regional solar forecast…'}</p>}
  </>

  const validRows = forecast.balance.rows.filter(row => row.generation_kwh !== null)
  const total = validRows.reduce((sum, row) => sum + (row.generation_kwh ?? 0), 0)
  const peakRow = validRows.reduce<Hour | null>((best, row) => !best || (row.generation_kwh ?? 0) > (best.generation_kwh ?? 0) ? row : best, null)
  const peak = Math.max(0.01, peakRow?.generation_kwh ?? 0)
  return <section aria-label="Hourly solar generation">
    <h5>{forecastModeLabel(forecast.mode)}</h5>
    <p>Estimated generation uses regional solar radiation, roof capacity and performance ratio. Times mark the end of each hour in IST.</p>
    <dl>
      <dt>Generation across available intervals</dt>
      <dd>{validRows.length ? total.toFixed(2) + ' kWh' : 'Unavailable'}</dd>
      <dt>Peak hourly generation</dt>
      <dd>{peakRow ? (peakRow.generation_kwh ?? 0).toFixed(2) + ' kWh · ' + intervalTime.format(new Date(peakRow.interval_end_utc)) + ' IST' : 'Unavailable'}</dd>
      <dt>Data completeness</dt>
      <dd>{validRows.length}/{forecast.balance.rows.length} intervals</dd>
    </dl>
    {validRows.length < forecast.balance.rows.length && <p>Missing intervals are excluded from the total; this is not a complete forecast-period estimate.</p>}
    <table><thead><tr><th>Interval end</th><th>Generation (kWh)</th></tr></thead>
      <tbody>{forecast.balance.rows.map(row => <tr key={row.interval_end_utc}>
        <td>{intervalTime.format(new Date(row.interval_end_utc))}</td>
        <td>{row.generation_kwh === null ? 'Unavailable' : <>
          <meter aria-hidden="true" min={0} max={peak} value={row.generation_kwh} /> {row.generation_kwh.toFixed(2)}
        </>}</td>
      </tr>)}</tbody>
    </table>
  </section>
}
