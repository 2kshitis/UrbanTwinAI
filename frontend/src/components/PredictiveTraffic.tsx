import { RoadMetadata, RoadSearch } from './RoadMetadata'
import { roadLabel } from './roadLabel'
import { useEffect, useMemo, useState } from 'react'
import { BrainCircuit, Route, TriangleAlert, Activity } from 'lucide-react'

import TrafficMap from './TrafficMap'
import type { RoadNetwork, RoadMetrics } from './TrafficMap'

import './PredictiveTraffic.css'
import { dataUrl } from '../config'

type Prediction = {
  road_id: string
  current_congestion: string
  predicted_congestion: string
  current_class: number
  predicted_class: number
  trend: string
  speed_kmh: number | null
  density: number | null
  occupancy: number | null
  waiting_seconds: number | null
  time_loss_seconds: number | null
  sampled_seconds: number
  model_probability: number
  prediction_source?: "model" | "persistence"
  class_probabilities: Record<string, number>
}

type Forecast = {
  status: string
  scenario: string
  minute: number
  forecast_minute: number
  observed_roads: number
  worsening_roads: number
  predicted_severe_roads: number
  inference_ms: number
  distribution: Record<string, number>
  emerging_hotspots: Prediction[]
  predictions: Prediction[]
}

type Scenario = {
  id: string
  name: string
  first_minute: number
  last_forecast_minute: number
}

type Performance = {
  test_records?: number
  model?: string
  seed?: number
  real_world_validated?: boolean
  overall?: { records: number; candidate: { accuracy: number; macro_f1: number }; persistence: { accuracy: number; macro_f1: number } }
  lightgbm?: {
    accuracy: number
    macro_f1: number
  }
  baseline?: {
    accuracy: number
    macro_f1: number
  }
}

const API = '/api/v1/traffic/ai'

const COLORS: Record<string, string> = {
  'Free Flow': '#365B48',
  Moderate: '#805A19',
  Heavy: '#A65324',
  Severe: '#A43C30'
}

const MAP_CLASSES = [
  'smooth', 'moderate', 'heavy', 'severe'
]

async function getJSON<T>(
  url: string,
  signal: AbortSignal
): Promise<T> {
  const response = await fetch(url, { signal })

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`)
  }

  return response.json()
}

export default function PredictiveTraffic() {
  const [network, setNetwork] =
    useState<RoadNetwork | null>(null)

  const [scenarios, setScenarios] =
    useState<Scenario[]>([])

  const [scenario, setScenario] =
    useState('morning_rush')

  const [minute, setMinute] = useState(60)

  const [forecast, setForecast] =
    useState<Forecast | null>(null)

  const [performance, setPerformance] =
    useState<Performance | null>(null)

  const [selected, setSelected] =
    useState<string | null>(null)

  const [mode, setMode] =
    useState<'current' | 'predicted'>('predicted')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [initialError, setInitialError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      getJSON<RoadNetwork>(
        dataUrl('traffic_roads.geojson'),
        controller.signal
      ),
      getJSON<{ scenarios: Scenario[] }>(
        `${API}/scenarios`,
        controller.signal
      ),
      getJSON<Performance>(
        `${API}/performance`,
        controller.signal
      )
    ])
      .then(([geometry, available, metrics]) => {
        setNetwork(geometry)
        setScenarios(available.scenarios)
        setPerformance(metrics)
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setInitialError(err.message)
        }
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        scenario,
        minute: String(minute)
      })

      getJSON<Forecast>(
        `${API}/forecast?${params}`,
        controller.signal
      )
        .then(data => {
          if (!controller.signal.aborted) {
            setForecast(data)
          }
        })
        .catch(err => {
          if (!controller.signal.aborted) {
            setError(err.message)
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false)
          }
        })
    }, 180)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [scenario, minute])

  function resetForecast() {
    setLoading(true)
    setError('')
    setForecast(null)
  }

  const activeForecast =
    forecast?.scenario === scenario &&
    forecast.minute === minute
      ? forecast
      : null

  const roads = useMemo(() => {
    const result: Record<string, RoadMetrics> = {}

    for (const road of activeForecast?.predictions ?? []) {
      const category = mode === 'predicted'
        ? road.predicted_class
        : road.current_class

      result[road.road_id] = {
        speed_kmh: road.speed_kmh,
        speed_ratio: null,
        density: road.density,
        occupancy: road.occupancy,
        waiting_seconds: road.waiting_seconds,
        time_loss_seconds: road.time_loss_seconds,
        travel_seconds: null,
        sampled_seconds: road.sampled_seconds,
        congestion: MAP_CLASSES[category]
      }
    }

    return result
  }, [activeForecast, mode])

  const selectedPrediction =
    activeForecast?.predictions.find(
      road => road.road_id === selected
    )

  const selectedRoad = network?.features.find(
    feature => feature.properties.edge_id === selected
  )?.properties

  const modelMetrics = performance?.overall?.candidate ?? performance?.lightgbm
  const baselineMetrics = performance?.overall?.persistence ?? performance?.baseline
  const modelName = performance?.model === 'rf_60_14' ? 'Random Forest' : 'LightGBM'

  const scenarioInfo = scenarios.find(
    item => item.id === scenario
  )

  return (
    <section className="predictive-traffic">

      <header className="predictive-header">
        <div>
          <div className="predictive-eyebrow">
            <BrainCircuit size={18} />
            URBANTWIN / PREDICTIVE INTELLIGENCE
          </div>
          <h2>AI Traffic Forecasting</h2>
          <p>
            Five-minute congestion forecasts powered by
            {modelName} and SUMO simulation.
          </p>
        </div>
        <span className="predictive-tag">
          Simulation AI
        </span>
      </header>

      {initialError && (
        <p role="alert">{initialError}</p>
      )}

      <div className="predictive-controls">

        <label>
          Traffic scenario
          <select
            value={scenario}
            onChange={event => {
              const nextScenario = event.target.value

              if (nextScenario !== scenario) {
                resetForecast()
                setScenario(nextScenario)
                setSelected(null)
              }
            }}
          >
            {scenarios.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Simulation minute: {minute}
          <input
            type="range"
            min={scenarioInfo?.first_minute ?? 1}
            max={scenarioInfo?.last_forecast_minute ?? 235}
            value={minute}
            onChange={event => {
              const nextMinute = Number(event.target.value)

              if (nextMinute !== minute) {
                resetForecast()
                setMinute(nextMinute)
              }
            }}
          />
        </label>

        <div className="predictive-toggle">
          <button
            className={mode === 'current' ? 'active' : ''}
            aria-pressed={mode === 'current'}
            onClick={() => setMode('current')}
          >
            Current
          </button>
          <button
            className={mode === 'predicted' ? 'active' : ''}
            aria-pressed={mode === 'predicted'}
            onClick={() => setMode('predicted')}
          >
            AI forecast +5m
          </button>
        </div>
      </div>

      {loading && <p role="status">Generating AI forecast...</p>}
      {error && <p role="alert">{error}</p>}

      <div className="predictive-kpis">
        <div>
          <Route size={20} />
          <small>Observed roads</small>
          <strong>
            {activeForecast?.observed_roads ?? '—'}
          </strong>
        </div>
        <div>
          <TriangleAlert size={20} />
          <small>Predicted severe</small>
          <strong style={{ color: '#A43C30' }}>
            {activeForecast?.predicted_severe_roads ?? '—'}
          </strong>
        </div>
        <div>
          <Activity size={20} />
          <small>Worsening roads</small>
          <strong style={{ color: '#805A19' }}>
            {activeForecast?.worsening_roads ?? '—'}
          </strong>
        </div>
        <div>
          <BrainCircuit size={20} />
          <small>Forecast minute</small>
          <strong>{minute + 5}</strong>
        </div>
      </div>

      <div className="predictive-workspace">

        {network && (
          <TrafficMap
            network={network}
            roads={roads}
            selected={selected}
            onSelect={setSelected}
          />
        )}

        <aside className="predictive-inspector">

          <h3>Road AI Intelligence</h3>
          <RoadSearch network={network} onSelect={setSelected} />

          {selectedRoad ? (
            <>
              <h4>
                {roadLabel(selectedRoad)}
              </h4>
              <small>{selectedRoad.edge_id}</small>
              <RoadMetadata road={selectedRoad} />
            </>
          ) : (
            <p>Select a road to inspect its forecast.</p>
          )}

          {selected && !selectedPrediction && (
            <p>No forecast available. This road has no usable traffic observation in the selected interval.</p>
          )}

          {selectedPrediction && (
            <>
              <div className="predictive-road-forecast">
                <small>Current congestion</small>
                <strong style={{
                  color: COLORS[
                    selectedPrediction.current_congestion
                  ]
                }}>
                  {selectedPrediction.current_congestion}
                </strong>

                <small>Predicted congestion (+5 min)</small>
                <strong style={{
                  color: COLORS[
                    selectedPrediction.predicted_congestion
                  ]
                }}>
                  {selectedPrediction.predicted_congestion}
                </strong>

                <small>Prediction method</small>
                <strong>{selectedPrediction.prediction_source === "persistence" ? "Current condition fallback" : "Model"}</strong>

                <small>Traffic trend</small>
                <strong>{selectedPrediction.trend}</strong>

                <small>Model score for selected class (uncalibrated)</small>
                <strong>
                  {(selectedPrediction.model_probability * 100)
                    .toFixed(1)}%
                </strong>

                <small>Current measured speed</small>
                <strong>
                  {selectedPrediction.speed_kmh?.toFixed(2)
                    ?? 'Unavailable'} km/h
                </strong>
              </div>

              <h4>Class probabilities</h4>

              {Object.entries(
                selectedPrediction.class_probabilities
              ).map(([name, probability]) => (
                <div className="predictive-bar-row" key={name}>
                  <span>{name}</span>
                  <div className="predictive-bar">
                    <i style={{
                      width: `${probability * 100}%`,
                      background: COLORS[name]
                    }} />
                  </div>
                  <small>
                    {(probability * 100).toFixed(1)}%
                  </small>
                </div>
              ))}
            </>
          )}

          <h3>Emerging severe hotspots</h3>

          {activeForecast &&
            activeForecast.emerging_hotspots.length === 0 && (
              <p>No emerging severe hotspots predicted.</p>
            )}

          {activeForecast?.emerging_hotspots.map(road => (
            <button
              className="predictive-hotspot"
              key={road.road_id}
              onClick={() => setSelected(road.road_id)}
            >
              <TriangleAlert size={16} />
              <span>
                {roadLabel(network?.features.find(feature => feature.properties.edge_id === road.road_id)?.properties)}
                <small>
                  {road.current_congestion} → Severe
                </small>
              </span>
            </button>
          ))}
        </aside>
      </div>

      <div className="predictive-legend">
        {Object.entries(COLORS).map(([name, color]) => (
          <span key={name}>
            <i style={{ background: color }} />
            {name}
          </span>
        ))}
        <span><i style={{ background: '#697d74' }} />No data</span>
      </div>

      <div className="predictive-bottom">

        <div className="predictive-panel">
          <h3>Predicted congestion distribution</h3>

          {Object.entries(COLORS).map(([name, color]) => {
            const count =
              activeForecast?.distribution[name] ?? 0

            const total =
              activeForecast?.observed_roads || 1

            return (
              <div className="predictive-bar-row" key={name}>
                <span>{name}</span>
                <div className="predictive-bar">
                  <i style={{
                    width: `${count / total * 100}%`,
                    background: color
                  }} />
                </div>
                <strong>
                  {activeForecast ? count : '—'}
                </strong>
              </div>
            )
          })}
        </div>

        <div className="predictive-panel">
          <h3>Model performance</h3>
          <div className="predictive-model-metrics">
            <div>
              <small>Test accuracy</small>
              <strong>
                {modelMetrics ? `${(modelMetrics.accuracy * 100)
                    .toFixed(2)}%`
                  : '—'}
              </strong>
            </div>
            <div>
              <small>Macro F1</small>
              <strong>
                {modelMetrics ? `${(modelMetrics.macro_f1 * 100)
                    .toFixed(2)}%`
                  : '—'}
              </strong>
            </div>
            <div>
              <small>Persistence accuracy</small>
              <strong>
                {baselineMetrics ? `${(baselineMetrics.accuracy * 100)
                    .toFixed(2)}%`
                  : '—'}
              </strong>
            </div>
            <div>
              <small>Model inference</small>
              <strong>
                {activeForecast
                  ? `${activeForecast.inference_ms} ms`
                  : '—'}
              </strong>
            </div>
          </div>
          <p>
            Evaluated on {
              (performance?.overall?.records ?? performance?.test_records)?.toLocaleString() ?? '—'
            } simulated observations with known future targets.
            {performance?.real_world_validated === false &&
              ' This held-out SUMO evaluation has not been validated against live traffic.'}
          </p>
        </div>
      </div>

      <footer className="predictive-footer">
        {modelName} · SUMO · 56 model features ·
        Experimental simulation forecasts.
        Not live traffic data or real-world validated predictions.
      </footer>
    </section>
  )
}
