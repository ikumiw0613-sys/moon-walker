// @vitest-environment jsdom
import { act, useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { NorthCalibrationProvider } from '../../features/north-calibration/NorthCalibrationProvider'
import { useNorthCalibration } from '../../features/north-calibration/useNorthCalibration'
import { CALIBRATION_SAMPLING_LIMITS as limits } from '../../features/north-calibration/calibrationSampling'
import { ObservationTimeProvider } from '../../shared/time/ObservationTimeProvider'
import { CalibrationPage } from '../../pages/calibration/CalibrationPage'
import { ARPage } from '../../pages/ar/ARPage'
import { getMoonDeviceState } from '../../features/moon-guide/moonDeviceNavigation'
import { getMagneticDeclination } from '../../shared/geo/magneticDeclination'

const moon = { azimuth: 90, altitude: 0, isAboveHorizon: true }
vi.mock('../../features/moon/astronomy', () => ({
  getMoonPosition: () => ({ azimuth: 90, altitude: 0, isAboveHorizon: true }),
}))
const location = { status: 'success' as const, location: { latitude: 35.68, longitude: 139.76, accuracy: 10, timestamp: 0 } }
let root: ReturnType<typeof createRoot> | undefined
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  root = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function showFlow() {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-08T00:00:00Z'))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  function Flow() {
    const [page, setPage] = useState('calibration')
    const navigate = useCallback(() => setPage('ar'), [])
    const calibration = useNorthCalibration()
    return <>
      <output data-calibration>{JSON.stringify({ northCorrection: calibration.northCorrection, calibratedAt: calibration.calibratedAt })}</output>
      {page === 'calibration' ? <CalibrationPage navigate={navigate} />
        : <ARPage navigate={navigate} state={location} requestLocation={vi.fn()} />}
    </>
  }
  const container = document.createElement('div')
  root = createRoot(container)
  await act(async () => root!.render(<NorthCalibrationProvider location={location.location}>
    <ObservationTimeProvider><Flow /></ObservationTimeProvider>
  </NorthCalibrationProvider>))
  return container
}

it('passes only the aggregated correction into the unchanged real AR transform and projection', async () => {
  const container = await showFlow()
  async function sensor(alpha = 315, compass = 90) {
    await act(async () => {
      vi.advanceTimersByTime(100)
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), {
        alpha, beta: 90, gamma: 0, absolute: false, webkitCompassHeading: compass, webkitCompassAccuracy: 5,
      }))
    })
  }
  // The first event starts settling. Stop one sample before the stable interval ends.
  for (let elapsed = 0; elapsed < limits.settlingMs + limits.durationMs; elapsed += 100) await sensor()
  expect(JSON.parse(container.querySelector('output')!.textContent!).northCorrection).toBeNull()
  await sensor(313) // Last candidate differs by 2 degrees; the stored median must remain -45.
  const saved = JSON.parse(container.querySelector('output')!.textContent!)
  expect(saved).toEqual({ northCorrection: -45, calibratedAt: Date.now() })
  await act(async () => vi.advanceTimersByTime(600))
  for (let i = 0; i < 6; i++) await sensor()
  const main = container.querySelector('main')!
  const expected = getMoonDeviceState({ alpha: 315, beta: 90, gamma: 0 }, -45, moon)
  expect(JSON.parse(main.dataset.correctedRotation!)).toEqual(expected.correctedRotation)
  expect(JSON.parse(main.dataset.moonInDevice!)).toEqual(expected.moonInDevice)
  expect(Number(main.dataset.correctedHeading)).toBeCloseTo(90)
  const sprite = container.querySelector<HTMLElement>('.moon-sprite')!
  expect(parseFloat(sprite.style.left)).toBeCloseTo(50)
  expect(parseFloat(sprite.style.top)).toBeCloseTo(50)
  const before = main.dataset.correctedRotation
  await sensor(315, 270)
  expect(main.dataset.correctedRotation).toBe(before)
  expect(JSON.parse(container.querySelector('output')!.textContent!)).toEqual(saved)
})

it('prepares Android with one absolute reading and keeps AR guided while the device is still', async () => {
  const container = await showFlow()
  const { magneticDeclination } = getMagneticDeclination(location.location, new Date(Date.now()))
  expect(magneticDeclination).toBeLessThan(-5)
  const alpha = 270 + magneticDeclination!
  async function send(type: string, pose: { alpha: number | null; beta: number | null; gamma: number | null; absolute: boolean }) {
    await act(async () => window.dispatchEvent(Object.assign(new Event(type), pose)))
  }
  const relative = { alpha: 0, beta: 90, gamma: 0, absolute: false }
  const absolute = { alpha, beta: 90, gamma: 0, absolute: true }
  await send('deviceorientation', relative)
  await send('deviceorientationabsolute', { ...absolute, beta: 0 })
  expect(JSON.parse(container.querySelector('output')!.textContent!).northCorrection).toBeNull()
  await send('deviceorientationabsolute', absolute)
  expect(JSON.parse(container.querySelector('output')!.textContent!).northCorrection).toBeCloseTo(-magneticDeclination!)
  await act(async () => vi.advanceTimersByTime(600))

  const main = container.querySelector<HTMLElement>('main[aria-label="月を探す"]')!
  expect(main).not.toBeNull()
  await send('deviceorientation', relative)
  expect(main.dataset.correctedHeading).toBe('null')
  await send('deviceorientationabsolute', absolute)
  await act(async () => vi.advanceTimersByTime(6000))
  expect(Number(main.dataset.correctedHeading)).toBeCloseTo(90)
  expect(main.dataset.poseStability).toBe('stable')
  expect(container.querySelector('.moon-sprite')).not.toBeNull()

  await send('deviceorientation', { ...absolute, alpha: alpha - 90 })
  expect(Number(main.dataset.correctedHeading)).toBeCloseTo(180)
  await send('deviceorientation', { alpha: null, beta: null, gamma: null, absolute: true })
  expect(main.dataset.correctedHeading).toBe('null')
  expect(container.querySelector('.moon-sprite')).toBeNull()
})
