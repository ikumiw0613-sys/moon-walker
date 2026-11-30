// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { COLLECTION_KEY } from '../../pages/prototypes/sky-dome/lunarCollectionStore'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), dispose: vi.fn(), setFov: vi.fn(), reset: vi.fn(), geolocation: vi.fn(), setAppearance: vi.fn(),
  setPanorama: vi.fn(), retryPanorama: vi.fn(), setAtmosphere: vi.fn(), setLandscape: vi.fn(), setCatalog: vi.fn(),
  setMoon: vi.fn(), setHudGuidance: vi.fn(), setDiscoveryContext: vi.fn(), aimMoon: vi.fn(), retryMoon: vi.fn(),
  setMoonMagnification: vi.fn(), setSensorSettings: vi.fn(), setSensorSample: vi.fn(),
  setConstellationLines: vi.fn(), retryConstellations: vi.fn(),
}))

vi.mock('../../pages/prototypes/sky-dome/createSkyDome', () => ({
  createSkyDome: mocks.create, INITIAL_FOV: 60, INITIAL_PITCH: 12, MIN_FOV: 35, MIN_MOON_FOV: 8, MAX_FOV: 90,
}))
vi.mock('../../features/geolocation/useGeolocation', () => ({
  useGeolocation: mocks.geolocation,
}))

let root: ReturnType<typeof createRoot>
let container: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  mocks.create.mockReset().mockReturnValue({
    dispose: mocks.dispose, setFov: mocks.setFov, reset: mocks.reset, setAppearance: mocks.setAppearance,
    maxTextureSize: 2048, setPanorama: mocks.setPanorama, retryPanorama: mocks.retryPanorama,
    setAtmosphere: mocks.setAtmosphere, setLandscape: mocks.setLandscape, setCatalog: mocks.setCatalog,
    setMoon: mocks.setMoon, setHudGuidance: mocks.setHudGuidance, aimMoon: mocks.aimMoon, retryMoon: mocks.retryMoon,
    setDiscoveryContext: mocks.setDiscoveryContext, setMoonMagnification: mocks.setMoonMagnification,
    setSensorSettings: mocks.setSensorSettings, setSensorSample: mocks.setSensorSample,
    setConstellationLines: mocks.setConstellationLines, retryConstellations: mocks.retryConstellations,
  })
  mocks.setSensorSettings.mockClear()
  mocks.geolocation.mockReset().mockReturnValue({ state: { status: 'error', message: '拒否' }, requestLocation: vi.fn() })
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('requests sensor permission on user tap in experience mode, falls back cleanly to drag with reason when denied, and enables sensor when granted', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('isSecureContext', true)
  const requestPermission = vi.fn<() => Promise<'granted' | 'denied'>>()
  class MockDeviceOrientationEvent extends Event {
    static requestPermission = requestPermission
  }
  vi.stubGlobal('DeviceOrientationEvent', MockDeviceOrientationEvent)

  localStorage.removeItem(COLLECTION_KEY)
  window.history.replaceState(null, '', '/experience')
  await act(async () => root.render(<App />))
  await act(async () => vi.dynamicImportSettled())

  // Direct uncalibrated smartphone entry starts in Drag Mode with direct switcher visible.
  expect(container.querySelector('.experience-view-control')).not.toBeNull()
  expect(container.querySelector('[data-control-mode="drag"]')?.getAttribute('aria-pressed')).toBe('true')
  expect(requestPermission).not.toHaveBeenCalled()

  // 1) Tap 「センサー」 when permission is denied -> falls back cleanly to Drag Mode with explicit Japanese reason.
  requestPermission.mockResolvedValueOnce('denied')
  await act(async () => container.querySelector<HTMLButtonElement>('[data-control-mode="sensor"]')!.click())
  await act(async () => Promise.resolve())
  expect(requestPermission).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[data-control-mode="drag"]')?.getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('.experience-sensor-fallback')?.textContent).toContain('ドラッグ操作で続けます')
  expect(container.querySelector('#lunar-hud')?.hasAttribute('hidden')).toBe(false)
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), true, false)

  // 2) Retry via 「もう一度試す」 when permission is granted -> enables uncalibrated Sensor Mode smoothly!
  requestPermission.mockResolvedValueOnce('granted')
  await act(async () => container.querySelector<HTMLButtonElement>('.experience-sensor-fallback button')!.click())
  await act(async () => Promise.resolve())
  await act(async () => {
    window.dispatchEvent(Object.assign(new Event('deviceorientation'), {
      alpha: 180, beta: 90, gamma: 0, absolute: false,
    }))
  })
  expect(requestPermission).toHaveBeenCalledTimes(2)
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({
    enabled: true, northCorrection: null,
  }))
  expect(container.querySelector('[data-control-mode="sensor"]')?.getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('.experience-sensor-fallback')).toBeNull()
  expect(localStorage.getItem(COLLECTION_KEY)).toBeNull()
})
