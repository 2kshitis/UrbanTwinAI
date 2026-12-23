import { dataUrl, DATA_FILES } from '../config.ts'
export type BuildingRecord = {
  name: string
  building: string
  height: number
  height_source: string
  osm_id: number
}

export async function loadBuildingAnalytics(signal?: AbortSignal) {
  const response = await fetch(
    dataUrl(DATA_FILES.buildings),
    { signal }
  )

  if (!response.ok) {
    throw new Error('Dataset unavailable')
  }

  const data = await response.json()

  const buildings: BuildingRecord[] = data.features.map(
    (feature: { properties: BuildingRecord }) =>
      feature.properties
  )

  const total = buildings.length

  if (!total) {
    throw new Error('Empty dataset')
  }

  const heights = buildings
    .map(b => b.height)
    .filter(h => Number.isFinite(h) && h > 0)

  const classification: Record<string, number> = {}
  const sources: Record<string, number> = {}

  for (const b of buildings) {
    const type = b.building === 'yes'
      ? 'Unspecified'
      : b.building

    classification[type] =
      (classification[type] || 0) + 1

    sources[b.height_source] =
      (sources[b.height_source] || 0) + 1
  }

  const distribution = [
    { range: '0–10 m', min: 0, max: 10 },
    { range: '10–20 m', min: 10, max: 20 },
    { range: '20–30 m', min: 20, max: 30 },
    { range: '30–60 m', min: 30, max: 60 },
    { range: '60+ m', min: 60, max: Infinity }
  ].map(group => ({
    range: group.range,
    count: heights.filter(
      h => h >= group.min && h < group.max
    ).length
  }))

  const metadataBuildings = buildings.filter(
    b =>
      (
        b.height_source === 'OSM height tag' ||
        b.height_source === 'estimated from OSM levels'
      ) &&
      Number.isFinite(b.height) &&
      b.height > 0
  )

  const metadataDistribution = Array.from(
    new Set(metadataBuildings.map(b => b.height))
  )
    .sort((a, b) => a - b)
    .map(height => ({
      height: `${height} m`,
      tagged: metadataBuildings.filter(
        b => b.height === height &&
          b.height_source === 'OSM height tag'
      ).length,
      levels: metadataBuildings.filter(
        b => b.height === height &&
          b.height_source === 'estimated from OSM levels'
      ).length
    }))

  const defaultHeights = Array.from(
    new Set(
      buildings
        .filter(b => b.height_source === 'estimated default')
        .map(b => b.height)
        .filter(h => Number.isFinite(h) && h > 0)
    )
  )

  return {
    total,

    metadataCount: metadataBuildings.length,

    metadataCoverage:
      metadataBuildings.length / total * 100,

    metadataDistribution,

    defaultHeights,

    levelEstimated:
      sources['estimated from OSM levels'] || 0,

    named: buildings.filter(
      b => b.name && b.name !== 'Unnamed building'
    ).length,

    averageHeight: heights.length
      ? heights.reduce((a, b) => a + b, 0) / heights.length
      : null,

    maximumHeight: heights.length
      ? Math.max(...heights)
      : null,

    defaultEstimated: sources['estimated default'] || 0,

    taggedHeights: sources['OSM height tag'] || 0,

    estimatedPercentage:
      ((sources['estimated default'] || 0) / total) * 100,

    classification: Object.entries(classification)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),

    heightSources: Object.entries(sources)
      .map(([name, count]) => ({ name, count })),

    distribution,
    buildings
  }
}

export type BuildingAnalytics =
  Awaited<ReturnType<typeof loadBuildingAnalytics>>
