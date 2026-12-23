import assert from 'node:assert/strict'
import test from 'node:test'
import { forecastModeLabel, parseRooftopForecast } from '../src/components/rooftopHourlyForecast.ts'

test('accepts cached_forecast and labels it as cached, not live or historical', () => {
  const payload = {
    mode: 'cached_forecast',
    balance: {
      rows: [
        { interval_end_utc: '2026-12-23T06:00:00Z', generation_kwh: 1.25 },
        { interval_end_utc: '2026-12-23T07:00:00Z', generation_kwh: 2.5 },
      ],
    },
  }

  const parsed = parseRooftopForecast(payload)
  assert.ok(parsed)
  assert.equal(parsed.mode, 'cached_forecast')
  assert.equal(parsed.balance.rows.length, 2)

  const label = forecastModeLabel(parsed.mode)
  assert.match(label, /cached/i)
  assert.doesNotMatch(label, /live|historical/i)
})

test('preserves live and historical forecast mode labels', () => {
  assert.equal(forecastModeLabel('live_forecast'), 'Live regional forecast')
  assert.equal(forecastModeLabel('historical_forecast_replay'), 'Historical regional forecast replay')
})

test('handles missing intervals: accepts null generation_kwh and rejects missing or empty rows', () => {
  const withNullInterval = parseRooftopForecast({
    mode: 'cached_forecast',
    balance: {
      rows: [
        { interval_end_utc: '2026-12-23T06:00:00Z', generation_kwh: null },
        { interval_end_utc: '2026-12-23T07:00:00Z', generation_kwh: 1.5 },
      ],
    },
  })
  assert.ok(withNullInterval)
  assert.equal(withNullInterval.balance.rows[0].generation_kwh, null)

  assert.equal(parseRooftopForecast({ mode: 'cached_forecast', balance: { rows: [] } }), null)
  assert.equal(parseRooftopForecast({ mode: 'cached_forecast', balance: {} }), null)
  assert.equal(parseRooftopForecast({ mode: 'cached_forecast' }), null)
})

test('rejects invalid mode and invalid interval values', () => {
  const validRows = [{ interval_end_utc: '2026-12-23T06:00:00Z', generation_kwh: 1.0 }]

  assert.equal(parseRooftopForecast({ mode: 'unknown_mode', balance: { rows: validRows } }), null)
  assert.equal(parseRooftopForecast({ mode: '', balance: { rows: validRows } }), null)
  assert.equal(parseRooftopForecast({ mode: 'toString', balance: { rows: validRows } }), null)
  assert.equal(parseRooftopForecast({ balance: { rows: validRows } }), null)

  assert.equal(
    parseRooftopForecast({
      mode: 'cached_forecast',
      balance: { rows: [{ interval_end_utc: '2026-12-23T06:00:00Z', generation_kwh: -0.1 }] },
    }),
    null,
  )
  assert.equal(
    parseRooftopForecast({
      mode: 'cached_forecast',
      balance: { rows: [{ interval_end_utc: 'not-a-date', generation_kwh: 1.0 }] },
    }),
    null,
  )
})
