// Project settings from config/urbantwin.json, injected at build time by vite.config.ts.

export type ModuleKey =
  | 'digital_twin' | 'traffic' | 'traffic_ai' | 'environment' | 'flood'
  | 'energy' | 'satellite' | 'emergency' | 'agentic'

export type Accent = 'lime' | 'cobalt' | 'ember'

/** [south, west, north, east], the order Overpass uses. */
export type Bounds = [number, number, number, number]

type UrbanTwinConfig = {
  city: {
    name: string
    state: string
    country: string
    latitude: number
    longitude: number
    timezone: string
    studyArea: string
    /** [south, west, north, east] */
    bounds?: Bounds
    coreBounds?: Bounds
    pilotBounds?: Bounds
  }
  modules: Partial<Record<ModuleKey, boolean>>
  appearance: { accent?: Accent, theme?: 'light' | 'dark' }
  data?: { path?: string, buildings?: string, geography?: string }
}

declare const __URBANTWIN_CONFIG__: UrbanTwinConfig

export const config = __URBANTWIN_CONFIG__

export const CITY = config.city

/** [latitude, longitude], the order Leaflet expects. */
export const CITY_LATLNG: [number, number] = [CITY.latitude, CITY.longitude]

/** [longitude, latitude], the order MapLibre expects. */
export const CITY_LNGLAT: [number, number] = [CITY.longitude, CITY.latitude]

export const MODULE_LABELS: Record<ModuleKey, string> = {
  digital_twin: '3D digital twin',
  traffic: 'Traffic & mobility',
  traffic_ai: 'Traffic AI forecast',
  environment: 'Environment',
  flood: 'Flood & elevation',
  energy: 'Energy',
  satellite: 'Satellite',
  emergency: 'Emergency',
  agentic: 'Agentic AI'
}

export function moduleEnabledInConfig(key: ModuleKey): boolean {
  // The forecast runs on traffic data, so it needs the traffic module too.
  if (key === 'traffic_ai' && config.modules.traffic === false) return false
  return config.modules[key] !== false
}

/** The city's data folder under frontend/public, e.g. /data or /data/packs/demo-city. */
export const DATA_PATH = (config.data?.path ?? '/data').replace(/\/$/, '')

/** File names that differ between data packs. */
export const DATA_FILES = {
  buildings: config.data?.buildings ?? 'nagpur_buildings.geojson',
  geography: config.data?.geography ?? 'nagpur-geography.json'
}

/** URL of a file in the city's data folder. */
export function dataUrl(file: string): string {
  return `${DATA_PATH}/${file.replace(/^\//, '')}`
}

function around(km: number): Bounds {
  const dLat = km / 111.32
  const dLon = km / (111.32 * Math.cos(CITY.latitude * Math.PI / 180))
  return [CITY.latitude - dLat, CITY.longitude - dLon, CITY.latitude + dLat, CITY.longitude + dLon]
}

/** Whole study rectangle: points outside it are rejected. */
export const CITY_BOUNDS: Bounds = CITY.bounds ?? around(15)
/** Central area used for detailed overlays. */
export const CORE_BOUNDS: Bounds = CITY.coreBounds ?? around(5)
/** Small pilot block outlined on the 3D map. */
export const PILOT_BOUNDS: Bounds = CITY.pilotBounds ?? around(1)

export function insideBounds(lat: number, lon: number, [south, west, north, east]: Bounds = CITY_BOUNDS): boolean {
  return lat >= south && lat <= north && lon >= west && lon <= east
}
