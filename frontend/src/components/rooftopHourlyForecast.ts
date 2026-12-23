export type ForecastMode = 'live_forecast' | 'cached_forecast' | 'historical_forecast_replay'

export type Hour = {
  interval_end_utc: string
  generation_kwh: number | null
}

export type Forecast = {
  mode: ForecastMode
  balance: { rows: Hour[] }
}

const FORECAST_MODE_LABELS: Record<ForecastMode, string> = {
  live_forecast: 'Live regional forecast',
  cached_forecast: 'Cached regional forecast',
  historical_forecast_replay: 'Historical regional forecast replay',
}

function isForecastMode(value: unknown): value is ForecastMode {
  return typeof value === 'string' && Object.hasOwn(FORECAST_MODE_LABELS, value)
}

function isValidHour(value: unknown): value is Hour {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Record<string, unknown>
  return (
    typeof row.interval_end_utc === 'string' &&
    Number.isFinite(Date.parse(row.interval_end_utc)) &&
    (row.generation_kwh === null ||
      (typeof row.generation_kwh === 'number' &&
        Number.isFinite(row.generation_kwh) &&
        row.generation_kwh >= 0))
  )
}

/** Validate an `/api/v1/energy/scenario` payload for hourly rooftop generation. */
export function parseRooftopForecast(data: unknown): Forecast | null {
  if (typeof data !== 'object' || data === null) return null
  const record = data as Record<string, unknown>
  if (!isForecastMode(record.mode)) return null
  if (typeof record.balance !== 'object' || record.balance === null) return null
  const rows = (record.balance as Record<string, unknown>).rows
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isValidHour)) return null
  return {
    mode: record.mode,
    balance: { rows },
  }
}

/** Return the user-facing heading label for a validated forecast mode. */
export function forecastModeLabel(mode: ForecastMode): string {
  return FORECAST_MODE_LABELS[mode]
}
