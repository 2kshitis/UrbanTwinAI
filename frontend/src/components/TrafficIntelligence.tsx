import { useEffect, useState } from 'react'
import {
  Car, Gauge, Clock, Timer, Zap,
  TriangleAlert, Activity, Download
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip,
  ResponsiveContainer, Cell
} from 'recharts'
import { CITY, dataUrl } from '../config'

interface Scenario {
  id: string
  name: string
  scheduled_vehicles: number
  inserted_vehicles: number
  running_vehicles: number
  waiting_for_insertion: number
  teleport_events: number
  jam_teleports: number
  yield_teleports: number
  average_speed_kmh: number
  average_waiting_seconds: number
  average_time_loss_seconds: number
  average_duration_seconds: number
  execution_time_seconds: number
  insertion_rate_percent: number
}

interface TrafficReport {
  city: string
  engine: string
  data_type: string
  limitations: string[]
  scenarios: Scenario[]
}

export default function TrafficIntelligence() {
  const [report, setReport] =
    useState<TrafficReport | null>(null)

  const [selected, setSelected] = useState('baseline')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    fetch(dataUrl('traffic_analytics.json'), {
      signal: controller.signal
    })
      .then(response => {
        if (!response.ok) {
          throw new Error('Traffic data unavailable')
        }
        return response.json()
      })
      .then(setReport)
      .catch(err => {
        if (err.name !== 'AbortError') {
          setError(err.message)
        }
      })

    return () => controller.abort()
  }, [])

  if (error) {
    return (
      <section id="traffic" className="panel">
        <h2>Simulation scenario comparison</h2>
        <p>{error}</p>
      </section>
    )
  }

  if (!report) {
    return (
      <section id="traffic" className="panel">
        <p>Loading traffic analytics...</p>
      </section>
    )
  }

  const scenario = report.scenarios.find(
    item => item.id === selected
  ) ?? report.scenarios[0]

  if (!scenario) return null

  const metrics = [
    {
      label: 'Scheduled vehicles',
      value: scenario.scheduled_vehicles,
      unit: 'vehicles',
      icon: Car
    },
    {
      label: 'Average speed',
      value: scenario.average_speed_kmh,
      unit: 'km/h',
      icon: Gauge
    },
    {
      label: 'Average waiting',
      value: scenario.average_waiting_seconds,
      unit: 'seconds',
      icon: Clock
    },
    {
      label: 'Time loss',
      value: scenario.average_time_loss_seconds,
      unit: 'seconds',
      icon: Timer
    },
    {
      label: 'Teleport events',
      value: scenario.teleport_events,
      unit: 'events',
      icon: TriangleAlert
    },
    {
      label: 'Execution time',
      value: scenario.execution_time_seconds,
      unit: 'seconds',
      icon: Zap
    }
  ]

  return (
    <section id="traffic" className="panel traffic-panel">

      <div className="traffic-heading">
        <div>
          <span className="traffic-eyebrow">
            MOBILITY RESEARCH
          </span>
          <h2>Simulation scenario comparison</h2>
          <p>
            Experimental traffic simulation across{' '}
            {CITY.studyArea}.
          </p>
        </div>

        <a
          className="traffic-download"
          href={dataUrl('traffic_analytics.json')}
          download
        >
          <Download size={16}/>
          Export results
        </a>
      </div>

      <div className="traffic-banner">
        <Activity size={24}/>
        <div>
          <strong>{report.engine}</strong>
          <p>
            Synthetic demand · 60-minute experiments
          </p>
        </div>
      </div>

      <div className="traffic-tabs">
        {report.scenarios.map(item => (
          <button
            key={item.id}
            className={
              item.id === selected ? 'active' : ''
            }
            onClick={() => setSelected(item.id)}
            aria-pressed={item.id === selected}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div className="traffic-metrics">
        {metrics.map(metric => (
          <div
            className="traffic-metric"
            key={metric.label}
          >
            <metric.icon size={21}/>
            <span>{metric.label}</span>
            <strong>
              {metric.value.toLocaleString()}
            </strong>
            <small>{metric.unit}</small>
          </div>
        ))}
      </div>

      <p className="traffic-comparison-note">Selected scenario: <strong>{scenario.name}</strong>. Highlighted bars identify the selected scenario in both comparisons.</p>
      <div className="traffic-charts">
        <div className="traffic-chart">
          <h3>Average vehicle speed</h3>
          <p>Scenario comparison · km/h</p>

          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={report.scenarios}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#e5e9e4"
              />
              <XAxis dataKey="name" fontSize={11}/>
              <YAxis fontSize={11}/>
              <Tooltip contentStyle={{ background: "#FFFEFA", border: "1px solid #D8D7CE", borderRadius: 3 }} />
              <Bar
                dataKey="average_speed_kmh"
                name="Speed (km/h)"
                fill="#47785e"
                radius={[2,2,0,0]}>
                {report.scenarios.map(item => <Cell key={item.id} fill={item.id === scenario.id ? '#365B48' : '#A9B6AD'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="traffic-chart">
          <h3>Average waiting time</h3>
          <p>Scenario comparison · seconds</p>

          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={report.scenarios}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#e5e9e4"
              />
              <XAxis dataKey="name" fontSize={11}/>
              <YAxis fontSize={11}/>
              <Tooltip contentStyle={{ background: "#FFFEFA", border: "1px solid #D8D7CE", borderRadius: 3 }} />
              <Bar
                dataKey="average_waiting_seconds"
                name="Waiting (seconds)"
                fill="#b58a52"
                radius={[2,2,0,0]}>
                {report.scenarios.map(item => <Cell key={item.id} fill={item.id === scenario.id ? '#365B48' : '#A9B6AD'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="traffic-quality">
        <h3>Simulation quality</h3>

        <div className="traffic-quality-label">
          <span>Vehicle insertion rate</span>
          <strong>
            {scenario.insertion_rate_percent}%
          </strong>
        </div>

        <div className="traffic-progress" role="progressbar" aria-label="Vehicle insertion rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={scenario.insertion_rate_percent}>
          <div style={{
            width: `${scenario.insertion_rate_percent}%`
          }}/>
        </div>

        <div className="traffic-detail-grid">
          <div>
            <span>Still running</span>
            <strong>{scenario.running_vehicles}</strong>
          </div>
          <div>
            <span>Pending insertion</span>
            <strong>
              {scenario.waiting_for_insertion}
            </strong>
          </div>
          <div>
            <span>Jam teleports</span>
            <strong>{scenario.jam_teleports}</strong>
          </div>
          <div>
            <span>Yield teleports</span>
            <strong>{scenario.yield_teleports}</strong>
          </div>
        </div>
      </div>

      <div className="traffic-limitations">
        <h3>Research transparency</h3>
        <ul>
          {report.limitations.map(item => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>

    </section>
  )
}
