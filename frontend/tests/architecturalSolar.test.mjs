import assert from 'node:assert/strict'
import test from 'node:test'
import { dateInputValueForTimeZone } from '../src/components/architecturalSolar.ts'

test('date input uses the requested local date across UTC midnight', () => {
  const instant = new Date('2026-12-14T19:30:00.000Z')

  assert.equal(dateInputValueForTimeZone('Asia/Kolkata', instant), '2026-12-15')
  assert.equal(dateInputValueForTimeZone('UTC', instant), '2026-12-14')
})
