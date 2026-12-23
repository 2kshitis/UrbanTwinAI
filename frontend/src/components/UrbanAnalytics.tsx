import { useEffect, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts'
import {
  Building2, MapPin, Ruler,
  Database, AlertTriangle, Download
} from 'lucide-react'
import {
  loadBuildingAnalytics,
  type BuildingAnalytics
} from '../services/buildingAnalytics'
import { CITY } from '../config'

export default function UrbanAnalytics() {
  const [data, setData] =
    useState<BuildingAnalytics | null>(null)

  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    loadBuildingAnalytics(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Unable to load dataset')
        }
      })

    return () => { controller.abort() }
  }, [])

  if (error) return <p>{error}</p>
  if (!data) return <p>Analysing city dataset...</p>

  const metrics = [
    {
      label: 'Mapped buildings',
      value: data.total.toLocaleString(),
      icon: Building2
    },
    {
      label: 'Height metadata coverage',
      value: `${data.metadataCoverage.toFixed(2)}%`,
      icon: MapPin
    },
    {
      label: 'Default modelled height',
      value: data.defaultHeights.length === 1
        ? `${data.defaultHeights[0]} m`
        : data.defaultHeights.length > 1
          ? 'Multiple values'
          : 'Unavailable',
      icon: Ruler
    },
    {
      label: 'OSM-tagged heights',
      value: data.taggedHeights,
      icon: Database
    }
  ]

  function exportCSV() {
    if (!data) return

    const escape = (value: unknown) => {
      let text = String(value ?? '')
      if (/^\s*[=+\-@]/.test(text)) {
        text = "'" + text
      }
      return '"' + text.replace(/"/g, '""') + '"'
    }

    const rows = [
      ['OSM ID', 'Name', 'Type', 'Height', 'Height Source'],
      ...data.buildings.map(b => [
        b.osm_id, b.name, b.building,
        b.height, b.height_source
      ])
    ]

    const csv = rows.map(
      row => row.map(escape).join(',')
    ).join('\n')

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;'
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = `urbantwin-${CITY.name.toLowerCase().replace(/\s+/g, '-')}-buildings.csv`
    link.click()

    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section id="analytics" className="panel urban-analytics">

      <div className="panel-heading">
        <div>
          <h2>Building dataset overview</h2>
          <p>Building inventory and spatial data quality.</p>
        </div>

        <button
          className="analytics-export"
          onClick={exportCSV}
        >
          <Download size={16}/> Export CSV
        </button>
      </div>

      <div className="analytics-metrics">
        {metrics.map(metric => (
          <article key={metric.label}>
            <div className="metric-label">
              {metric.label}
              <metric.icon size={18}/>
            </div>
            <h2>{metric.value}</h2>
          </article>
        ))}
      </div>

      <div className="analytics-charts">

        <article>
          <h3>Building classification</h3>
          <p>
            Eight most common categories.
            Unspecified means no specific building type is tagged.
          </p>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              data={data.classification.slice(0, 8)}
              layout="vertical"
              margin={{left: 10, right: 20}}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e1e6de"
                horizontal={false}
              />
              <XAxis type="number" allowDecimals={false}/>
              <YAxis
                type="category"
                dataKey="name"
                width={95}
                tick={{fontSize: 11}}
              />
              <Tooltip cursor={false}/>
              <Bar
                dataKey="count"
                name="Buildings"
                fill="#587568"
                radius={[0, 4, 4, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </article>

        <article>
          <h3>Modelled height distribution</h3>
          <p>
            Includes default estimates; not a measured
            city height distribution.
          </p>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.distribution}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e1e6de"
                vertical={false}
              />
              <XAxis
                dataKey="range"
                tick={{fontSize: 11}}
              />
              <YAxis allowDecimals={false}/>
              <Tooltip cursor={false}/>
              <Bar
                dataKey="count"
                name="Buildings"
                fill="#8daa91"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </article>

      </div>

      <div className="analytics-charts metadata-charts">
        <article>
          <h3>Height metadata distribution</h3>
          <p>
            {data.metadataCount} buildings with usable height-related
            metadata. Excludes default height estimates.
          </p>

          {data.metadataCount > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={data.metadataDistribution}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e1e6de"
                  vertical={false}
                />
                <XAxis dataKey="height"/>
                <YAxis allowDecimals={false}/>
                <Tooltip cursor={false}/>
                <Legend/>
                <Bar
                  dataKey="levels"
                  name="Floor-based estimate"
                  fill="#8daa91"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="tagged"
                  name="OSM height tag"
                  fill="#587568"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p>No usable height metadata available.</p>
          )}
        </article>
      </div>

      <article className="data-quality">
        <h3>Dataset quality assessment</h3>

        <div className="quality-summary">
          <AlertTriangle size={22}/>
          <div>
            <strong>
              {data.estimatedPercentage.toFixed(2)}%
              {' '}default height estimates
            </strong>
            <p>
              {data.defaultEstimated.toLocaleString()}
              {' '}buildings use default height estimates.
              Only {data.metadataCount} buildings have usable
              height-related metadata. OSM tags and floor-based
              estimates are not independently verified measurements.
              The 3D city model is illustrative.
            </p>
          </div>
        </div>

        {data.heightSources.map(source => (
          <div className="quality-row" key={source.name}>
            <div>
              <span>{source.name}</span>
              <strong>
                {source.count.toLocaleString()}
                {' '}({(source.count / data.total * 100).toFixed(2)}%)
              </strong>
            </div>

            <div className="quality-track">
              <div style={{
                width: `${source.count / data.total * 100}%`
              }}/>
            </div>
          </div>
        ))}

        <p>
          Source: OpenStreetMap · {CITY.studyArea} pilot dataset
        </p>
      </article>

    </section>
  )
}
