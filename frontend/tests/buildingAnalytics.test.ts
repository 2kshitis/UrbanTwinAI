import assert from 'node:assert/strict'
import { test } from 'node:test'

// buildingAnalytics imports the build-time city config, which Vite injects
// via a define. Provide the same global before importing the service.
;(globalThis as Record<string, unknown>).__URBANTWIN_CONFIG__ = {
  city: {
    name: 'Nagpur',
    state: 'Maharashtra',
    country: 'India',
    latitude: 21.1458,
    longitude: 79.0882,
    timezone: 'Asia/Kolkata',
    studyArea: 'Nagpur'
  },
  modules: {},
  appearance: {}
}

const { loadBuildingAnalytics } =
  await import('../src/services/buildingAnalytics.ts')

const originalFetch = globalThis.fetch

function buildingFeature(
  osmId: number,
  heightSource: string
) {
  return {
    properties: {
      name: `Building ${osmId}`,
      building: 'residential',
      height: 12,
      height_source: heightSource,
      osm_id: osmId
    }
  }
}

test('loadBuildingAnalytics loads normally and forwards the signal', async () => {
  const controller = new AbortController()
  let receivedSignal: AbortSignal | null | undefined

  globalThis.fetch = async (_input, init) => {
    receivedSignal = init?.signal
    return {
      ok: true,
      json: async () => ({
        features: [
          buildingFeature(1, 'OSM height tag'),
          buildingFeature(2, 'estimated default')
        ]
      })
    } as Response
  }

  try {
    const result = await loadBuildingAnalytics(controller.signal)

    assert.equal(receivedSignal, controller.signal)
    assert.equal(result.total, 2)
    assert.equal(result.taggedHeights, 1)
    assert.equal(result.defaultEstimated, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('loadBuildingAnalytics rejects with AbortError when aborted', async () => {
  const controller = new AbortController()
  let receivedSignal: AbortSignal | null | undefined

  globalThis.fetch = (_input, init) => {
    receivedSignal = init?.signal
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted', 'AbortError'))
      })
    })
  }

  try {
    const loading = loadBuildingAnalytics(controller.signal)
    controller.abort()

    await assert.rejects(loading, { name: 'AbortError' })
    assert.equal(receivedSignal, controller.signal)
  } finally {
    globalThis.fetch = originalFetch
  }
})
