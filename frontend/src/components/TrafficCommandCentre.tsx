import { RoadMetadata, RoadSearch } from './RoadMetadata'
import { roadLabel } from './roadLabel'
import PredictiveTraffic from './PredictiveTraffic'
import { useEffect, useMemo, useState } from 'react'
import {
  Play, Pause, SkipBack, SkipForward,
  Activity, Gauge, Route, TriangleAlert,
  Clock, X, MapPin, Layers, RotateCcw
} from 'lucide-react'

import TrafficMap from './TrafficMap'
import type {
  RoadNetwork,
  RoadMetrics
} from './TrafficMap'

import './TrafficCommandCentre.css'
import { CITY, dataUrl, moduleEnabledInConfig } from '../config'

type Frame = {
  begin: number
  end: number
  roads: Record<string, RoadMetrics>
}

type Timeline = {
  city: string
  scenario: string
  total_road_edges: number
  frames: Frame[]
}

function format(value: number | null | undefined, unit = '') {
  return value == null
    ? 'Unavailable'
    : `${value.toFixed(2)}${unit}`
}

export default function TrafficCommandCentre() {
  const [network, setNetwork] = useState<RoadNetwork | null>(null)
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  const [minute, setMinute] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      fetch(dataUrl('traffic_roads.geojson'), {
        signal: controller.signal
      }).then(response => {
        if (!response.ok) throw new Error('Road network unavailable')
        return response.json()
      }),
      fetch(dataUrl('traffic_timeline.json'), {
        signal: controller.signal
      }).then(response => {
        if (!response.ok) throw new Error('Timeline unavailable')
        return response.json()
      })
    ])
      .then(([geometry, data]) => {
        setNetwork(geometry)
        setTimeline(data)
      })
      .catch(error => {
        if (error.name !== 'AbortError') {
          setError(error.message)
        }
      })

    return () => controller.abort()
  }, [])

  const frame = timeline?.frames[minute]
  const lastFrame = (timeline?.frames.length ?? 1) - 1

  useEffect(() => {
    if (!playing || minute >= lastFrame) return

    const timer = window.setInterval(() => {
      setMinute(previous =>
        Math.min(previous + 1, lastFrame)
      )
    }, 1000 / speed)

    return () => window.clearInterval(timer)
  }, [playing, speed, lastFrame, minute])

  const stats = useMemo(() => {
    const roads = Object.values(frame?.roads ?? {})

    const smooth = roads.filter(
      road => road.congestion === 'smooth'
    ).length

    const moderate = roads.filter(
      road => road.congestion === 'moderate'
    ).length

    const severe = roads.filter(
      road => road.congestion === 'severe'
    ).length

    const usable = roads.filter(
      road => road.speed_kmh !== null
    )

    const weight = usable.reduce(
      (sum, road) => sum + road.sampled_seconds, 0
    )

    const averageSpeed = weight > 0
      ? usable.reduce(
          (sum, road) =>
            sum + (road.speed_kmh ?? 0) *
            road.sampled_seconds, 0
        ) / weight
      : null

    return {
      observed: roads.length,
      smooth,
      moderate,
      severe,
      averageSpeed
    }
  }, [frame])

  const hotspots = useMemo(() => {
    return Object.entries(frame?.roads ?? {})
      .filter(([, road]) =>
        road.congestion === 'severe' &&
        road.sampled_seconds >= 10
      )
      .sort((a, b) =>
        (b[1].waiting_seconds ?? 0) -
        (a[1].waiting_seconds ?? 0)
      )
      .slice(0, 5)
  }, [frame])

  const selectedRoad = network?.features.find(
    feature => feature.properties.edge_id === selected
  )?.properties

  const selectedMetrics = selected
    ? frame?.roads[selected]
    : undefined

  const timeLabel = (seconds: number) =>
    `${String(Math.floor(seconds / 60)).padStart(2, '0')}:00`

  if (error) {
    return (
      <section id="mobility" className="panel">
        Unable to load mobility intelligence: {error}
      </section>
    )
  }

  if (!network || !timeline || !frame) {
    return (
      <section id="mobility" className="panel">
        Loading geospatial traffic intelligence...
      </section>
    )
  }

  return (
    <section id="mobility" className="mobility-command">

      <header className="mobility-header">
        <div>
          <div className="mobility-eyebrow">
            <Layers size={14} />
            URBANTWIN / GEOSPATIAL INTELLIGENCE
          </div>

          <h2>Road network replay</h2>

          <p>
            Explore simulated traffic conditions across {CITY.name}.
          </p>
        </div>

        <div className="mobility-mode">
          <span className="mobility-status-dot" />
          Simulation replay
        </div>
      </header>

      <div className="mobility-kpis">
        <div className="mobility-kpi">
          <Route size={20} />
          <span>Observed edges</span>
          <strong>{stats.observed.toLocaleString()}</strong>
          <small>of {timeline.total_road_edges.toLocaleString()}</small>
        </div>

        <div className="mobility-kpi">
          <Gauge size={20} />
          <span>Weighted mean speed</span>
          <strong>{format(stats.averageSpeed)}</strong>
          <small>km/h</small>
        </div>

        <div className="mobility-kpi">
          <TriangleAlert size={20} />
          <span>Severe congestion</span>
          <strong className="mobility-red">
            {stats.severe}
          </strong>
          <small>Observed road edges</small>
        </div>

        <div className="mobility-kpi">
          <Activity size={20} />
          <span>Simulation interval</span>
          <strong>{timeLabel(frame.begin)}</strong>
          <small>to {timeLabel(frame.end)}</small>
        </div>
      </div>

      <div className="mobility-workspace">

        <TrafficMap
          network={network}
          roads={frame.roads}
          selected={selected}
          onSelect={setSelected}
        />

        <aside className="mobility-inspector">
          <RoadSearch network={network} onSelect={setSelected} />

          <div className="mobility-inspector-heading">
            <MapPin size={17} />
            <h3>Road intelligence</h3>

            {selected && (
              <button
                aria-label="Close road inspector"
                onClick={() => setSelected(null)}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {selectedRoad ? (
            <div className="mobility-road-details">

              <h4>{roadLabel(selectedRoad)}</h4>
              <small>{selectedRoad.edge_id}</small>
              <RoadMetadata road={selectedRoad} />

              <div className={`mobility-road-status ${selectedMetrics?.congestion ?? "unknown"}`}>
                {selectedMetrics?.congestion ?? 'No data'}
              </div>

              <dl>
                <dt>Simulated average speed</dt>
                <dd>{format(selectedMetrics?.speed_kmh, ' km/h')}</dd>

                <dt>SUMO reference speed</dt>
                <dd>{selectedRoad.speed_limit_kmh} km/h</dd>

                <dt>Road length</dt>
                <dd>{selectedRoad.length_m} m</dd>

                <dt>Lanes</dt>
                <dd>{selectedRoad.lanes}</dd>

                <dt>Density</dt>
                <dd>{format(selectedMetrics?.density, ' veh/km')}</dd>

                <dt>Occupancy</dt>
                <dd>{format(selectedMetrics?.occupancy, '%')}</dd>

                <dt>Waiting time</dt>
                <dd>{format(selectedMetrics?.waiting_seconds, ' s')}</dd>

                <dt>Time loss</dt>
                <dd>{format(selectedMetrics?.time_loss_seconds, ' s')}</dd>

                <dt>Sampled vehicle-time</dt>
                <dd>{format(selectedMetrics?.sampled_seconds, ' s')}</dd>
              </dl>
            </div>
          ) : (
            <div className="mobility-empty">
              <MapPin size={30} />
              <p>Select a road on the map to inspect its traffic measurements.</p>
            </div>
          )}

          <div className="mobility-hotspots">
            <h3>
              <TriangleAlert size={16} />
              Congestion hotspots
            </h3>

            <p>Ranked by observed waiting time</p>

            {hotspots.length === 0 && (
              <small>No qualifying hotspots in this interval.</small>
            )}

            {hotspots.map(([id, road], index) => (
              <button
                key={id}
                className="mobility-hotspot"
                onClick={() => setSelected(id)}
              >
                <span className="mobility-hotspot-rank">
                  {String(index + 1).padStart(2, '0')}
                </span>

                <span>
                  <strong>
                    {roadLabel(network.features.find(feature => feature.properties.edge_id === id)?.properties)}
                  </strong>
                  <small>{id}</small>
                </span>

                <b>{format(road.speed_kmh, ' km/h')}</b>
              </button>
            ))}
          </div>
        </aside>
      </div>

      <div className="mobility-legend">
        <span><i className="legend-smooth" /> Smooth ({stats.smooth})</span>
        <span><i className="legend-moderate" /> Moderate ({stats.moderate})</span>
        <span><i className="legend-severe" /> Severe ({stats.severe})</span>
        <span><i className="legend-unknown" /> No data</span>
      </div>

      <div className="mobility-timeline">
        <div className="mobility-timeline-heading">
          <Clock size={18} />
          <h3>Simulation Time Machine</h3>
          <strong>{timeLabel(frame.begin)}</strong>
        </div>

        <div className="mobility-playback">

          <button
            aria-label="Restart"
            onClick={() => {
              setPlaying(false)
              setMinute(0)
            }}
          >
            <RotateCcw size={17} />
          </button>

          <button
            aria-label="Previous minute"
            onClick={() => setMinute(Math.max(0, minute - 1))}
          >
            <SkipBack size={18} />
          </button>

          <button
            className="mobility-play"
            aria-label={playing && minute < lastFrame ? 'Pause' : 'Play'}
            onClick={() => {
              if (minute === lastFrame) {
                setMinute(0)
                setPlaying(true)
              } else {
                setPlaying(!playing)
              }
            }}
          >
            {playing && minute < lastFrame
              ? <Pause size={20} />
              : <Play size={20} />}
          </button>

          <button
            aria-label="Next minute"
            onClick={() =>
              setMinute(Math.min(lastFrame, minute + 1))
            }
          >
            <SkipForward size={18} />
          </button>

          <input
            aria-label="Simulation minute"
            type="range"
            min={0}
            max={lastFrame}
            value={minute}
            onChange={event => {
              setPlaying(false)
              setMinute(Number(event.target.value))
            }}
          />

          <select
            aria-label="Playback speed"
            value={speed}
            onChange={event => setSpeed(Number(event.target.value))}
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>
        </div>

        <div className="mobility-time-labels">
          <span>00:00</span>
          <span>15:00</span>
          <span>30:00</span>
          <span>45:00</span>
          <span>60:00</span>
        </div>
      </div>

      {moduleEnabledInConfig('traffic_ai') && <PredictiveTraffic />}

      <footer className="mobility-footer">
        <Activity size={14} />
        Eclipse SUMO · High-demand scenario · Synthetic traffic
        · 60-second intervals · Experimental congestion thresholds
      </footer>

    </section>
  )
}
