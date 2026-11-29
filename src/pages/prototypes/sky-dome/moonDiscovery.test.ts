import { expect, it } from 'vitest'
import {
  INITIAL_MOON_DISCOVERY, MOON_MAX_FRAME_GAP_MS, MOON_SENSOR_MAX_AGE_MS, moonDiscoveryProgress,
  moonProjectionReason, moonSensorReason, resetMoonDiscovery, updateMoonDiscovery,
} from './moonDiscovery'
import type { DiscoveryReason } from './moonDiscovery'

const step = (previous = INITIAL_MOON_DISCOVERY, at = 0, angle = 3, reason: DiscoveryReason | null = null) =>
  updateMoonDiscovery(previous, at, angle, reason)

function acquire() {
  return [0, 250, 500, 750, 1_000].reduce((state, time) => step(state, time), INITIAL_MOON_DISCOVERY)
}

it('enters on the inclusive 3° boundary and takes a full continuous second regardless of frame count', () => {
  let state = step()
  expect(state.phase).toBe('ACQUIRING')
  expect(moonDiscoveryProgress(state)).toBe(0)
  for (const time of [330, 650, 999]) state = step(state, time)
  expect(state.phase).toBe('ACQUIRING')
  expect(moonDiscoveryProgress(state)).toBe(99)
  state = step(state, 1_000)
  expect(state).toMatchObject({ phase: 'FOUND', finds: 1, elapsedMs: 1_000 })
  expect(moonDiscoveryProgress(state)).toBe(100)
})

it('clears the dwell if the angle exceeds 3° even briefly', () => {
  let state = step(step(), 250)
  state = step(state, 260, 3.01)
  expect(state).toMatchObject({ phase: 'SEARCHING', elapsedMs: 0, finds: 0 })
  expect(step(state, 270)).toMatchObject({ phase: 'ACQUIRING', elapsedMs: 0 })
})

it('keeps FOUND through 5°, releases above it, and counts each new find once', () => {
  const found = acquire()
  expect(step(found, 1_100, 3.1)).toBe(found)
  expect(step(found, 1_200, 5)).toBe(found)
  const released = step(found, 1_250, 5.01)
  expect(released).toMatchObject({ phase: 'SEARCHING', elapsedMs: 0, finds: 1 })
  const reacquired = [1_300, 1_550, 1_800, 2_050, 2_300].reduce((state, time) => step(state, time, 0), released)
  expect(reacquired).toMatchObject({ phase: 'FOUND', finds: 2 })
  expect(step(reacquired, 2_350, 0)).toBe(reacquired)
})

it.each<DiscoveryReason>(['observation', 'moon', 'camera', 'horizon', 'hidden', 'offscreen', 'behind', 'sensor', 'stale', 'preview'])(
  'blocks acquisition and clears an existing lock for %s', reason => {
    expect(step(step(), 250, 0, reason)).toMatchObject({ phase: 'SEARCHING', elapsedMs: 0, finds: 0, reason })
    expect(step(acquire(), 1_100, 0, reason)).toMatchObject({ phase: 'SEARCHING', elapsedMs: 0, finds: 1, reason })
  },
)

it('rejects invalid angles and timestamps', () => {
  for (const angle of [null, NaN, Infinity, -1, 181]) {
    expect(updateMoonDiscovery(step(), 250, angle, null)).toMatchObject({ phase: 'SEARCHING', elapsedMs: 0, reason: 'angle' })
  }
  expect(step(step(), NaN)).toMatchObject({ phase: 'SEARCHING', reason: 'suspended' })
})

it('starts a fresh dwell after a pause or backward clock step and resets when suspended', () => {
  const acquiring = step(step(), 300)
  expect(step(acquiring, 300 + MOON_MAX_FRAME_GAP_MS + 1)).toMatchObject({ phase: 'ACQUIRING', elapsedMs: 0 })
  expect(step(acquiring, 299)).toMatchObject({ phase: 'ACQUIRING', elapsedMs: 0 })
  const hidden = resetMoonDiscovery(acquiring, 'suspended')
  expect(step(hidden, 10_000)).toMatchObject({ phase: 'ACQUIRING', elapsedMs: 0 })
  expect(resetMoonDiscovery(acquire(), 'suspended')).toMatchObject({ phase: 'SEARCHING', finds: 1 })
})

it('requires a fresh usable pose and a projected center in the aspect-correct camera frustum', () => {
  expect(moonSensorReason(false, 100)).toBe('sensor')
  expect(moonSensorReason(true, null)).toBe('sensor')
  expect(moonSensorReason(true, MOON_SENSOR_MAX_AGE_MS)).toBeNull()
  expect(moonSensorReason(true, MOON_SENSOR_MAX_AGE_MS + 1)).toBe('stale')
  expect(moonProjectionReason(0, 0, 1, 3, 2)).toBe('behind')
  expect(moonProjectionReason(0.34, 0, -1, 3, 2)).toBe('offscreen')
  expect(moonProjectionReason(0, -0.51, -1, 3, 2)).toBe('offscreen')
  expect(moonProjectionReason(0, 0.5, -1, 3, 2)).toBeNull()
  expect(moonProjectionReason(NaN, 0, -1, 3, 2)).toBe('camera')
})
