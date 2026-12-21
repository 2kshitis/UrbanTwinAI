import assert from 'node:assert/strict'
import test from 'node:test'
import { dateInputValueForTimeZone, solarPosition, utcOffsetMinutes } from '../src/components/architecturalSolar.ts'

test('date input uses the requested local date across UTC midnight', () => {
  const instant = new Date('2026-12-14T19:30:00.000Z')

  assert.equal(dateInputValueForTimeZone('Asia/Kolkata', instant), '2026-12-15')
  assert.equal(dateInputValueForTimeZone('UTC', instant), '2026-12-14')
})

test('utc offset reads the time zone, including half-hour offsets', () => {
  const instant = new Date('2026-12-14T12:00:00.000Z')
  assert.equal(utcOffsetMinutes('Asia/Kolkata', instant), 330)
  assert.equal(utcOffsetMinutes('UTC', instant), 0)
  assert.equal(utcOffsetMinutes('America/New_York', instant), -300)
})

test('solar position for Nagpur at local noon is high in the southern sky', () => {
  const { elevation, azimuth } = solarPosition('2026-12-14', 12, { latitude: 21.1458, longitude: 79.0882, utcOffsetMinutes: 330 })
  assert.ok(elevation > 40 && elevation < 50, `elevation ${elevation}`)
  assert.ok(azimuth > 170 && azimuth < 190, `azimuth ${azimuth}`)
})
