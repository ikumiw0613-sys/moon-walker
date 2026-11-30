// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { useNorthCalibration } from '../../features/north-calibration/useNorthCalibration'
import { CALIBRATION_SAMPLING_LIMITS as limits } from '../../features/north-calibration/calibrationSampling'

const sensor = vi.hoisted(() => ({ alpha: 315, heading: 90 }))

vi.mock('../../features/geolocation/useGeolocation', () => ({
  useGeolocation: () => ({ state: { status: 'idle' }, requestLocation: vi.fn() }),
}))
vi.mock('../../features/device-orientation/useDeviceOrientation', () => ({
  useDeviceOrientation: () => {
    const event = { alpha: sensor.alpha, beta: 90, gamma: 0, absolute: false,
      webkitCompassHeading: sensor.heading, receivedAt: Date.now(), eventType: 'deviceorientation' }
    return {
      state: { ...event, status: 'active', compassHeading: sensor.heading, message: '' },
      requestPermission: vi.fn(), diagnostics: { lastAccepted: event, lastReceived: event },
    }
  },
}))
vi.mock('../../pages/home/HomePage', () => ({
  HomePage: () => {
    const { northCorrection, calibrated, calibratedAt } = useNorthCalibration()
    return <output>{JSON.stringify({ northCorrection, calibrated, calibratedAt })}</output>
  },
}))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('app-wide north calibration lifetime', () => {
  it.each([{ alpha: 315, heading: 90, expected: -45 }, { alpha: 0, heading: 0, expected: 0 }])(
    '補正角$expected°を画面遷移で保持し、再マウント時に初期化する', async ({ alpha, heading, expected }) => {
      sensor.alpha = alpha
      sensor.heading = heading
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      vi.stubEnv('DEV', true)
      const storageWrite = vi.spyOn(Storage.prototype, 'setItem')
      vi.useFakeTimers()
      vi.setSystemTime(123456789)
      window.history.replaceState(null, '', '/debug')
      const container = document.createElement('div')
      document.body.append(container)
      let root = createRoot(container)
      const navigate = async (path: string) => {
        await act(async () => {
          window.history.pushState(null, '', path)
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
      }
      try {
        await act(async () => root.render(<App />))
        expect(container.textContent).toContain('calibratedfalse')
        const button = [...container.querySelectorAll('button')].find((node) => node.textContent === '北基準を合わせる')!
        expect(button.disabled).toBe(false)
        await act(async () => button.click())
        expect(container.textContent).toContain('calibratedfalse')
        const calibrationDuration = limits.settlingMs + limits.durationMs
        for (let elapsed = 0; elapsed < calibrationDuration; elapsed += 100) {
          await act(async () => vi.advanceTimersByTime(100))
          await act(async () => root.render(<App />))
        }
        expect(container.textContent).toContain('calibratedtrue')

        await navigate('/')
        expect(JSON.parse(container.querySelector('output')!.textContent!)).toEqual({
          northCorrection: expected, calibrated: true, calibratedAt: 123456789 + calibrationDuration,
        })
        await navigate('/debug')
        expect(container.textContent).toContain(`saved northCorrection${expected.toFixed(1)}°`)
        expect(container.textContent).toContain('calibratedtrue')
        expect(container.textContent).toContain('headingError (°)0.00')

        // A new app tree models the in-memory lifetime ending on a page reload.
        await act(async () => root.unmount())
        root = createRoot(container)
        await act(async () => root.render(<App />))
        expect(container.textContent).toContain('calibratedfalse')
        expect(container.textContent).toContain('saved northCorrectionnull')
        await navigate('/')
        expect(JSON.parse(container.querySelector('output')!.textContent!)).toEqual({
          northCorrection: null, calibrated: false, calibratedAt: null,
        })
        expect(storageWrite).not.toHaveBeenCalled()
      } finally {
        await act(async () => root.unmount())
        container.remove()
      }
    },
  )
})
