// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), dispose: vi.fn(), setFov: vi.fn(), reset: vi.fn(), geolocation: vi.fn(), setAppearance: vi.fn(),
}))
vi.mock('../../pages/prototypes/sky-dome/createSkyDome', () => ({
  createSkyDome: mocks.create, INITIAL_FOV: 60, MIN_FOV: 35, MAX_FOV: 90,
}))
vi.mock('../../features/geolocation/useGeolocation', () => ({
  useGeolocation: mocks.geolocation,
}))

let root: ReturnType<typeof createRoot>
let container: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.history.replaceState(null, '', '/prototypes/sky-dome')
  mocks.create.mockReset().mockReturnValue({
    dispose: mocks.dispose, setFov: mocks.setFov, reset: mocks.reset, setAppearance: mocks.setAppearance,
  })
  mocks.geolocation.mockClear().mockReturnValue({ state: { status: 'idle' }, requestLocation: vi.fn() })
  mocks.dispose.mockClear()
  mocks.setAppearance.mockClear()
  mocks.reset.mockClear()
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function showPrototype() {
  await act(async () => root.render(<App />))
  await act(async () => vi.dynamicImportSettled())
}

it.each([false, true])('opens the isolated route and disposes on navigation (desktop: %s)', async desktop => {
  vi.stubGlobal('matchMedia', () => ({
    matches: desktop,
    addEventListener() {},
    removeEventListener() {},
  }))
  await showPrototype()
  expect(container.querySelector('h1')?.textContent).toBe('3D天球')
  expect(container.textContent).toContain('実際の天体位置は再現していません')
  expect(mocks.create).toHaveBeenCalledTimes(1)
  expect(mocks.geolocation).not.toHaveBeenCalled()

  const home = container.querySelector('a[href="/"]')!
  await act(async () => home.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
  expect(window.location.pathname).toBe('/')
  expect(container.querySelector('.sky-dome-page')).toBeNull()
  expect(mocks.dispose).toHaveBeenCalledTimes(1)
})

it('offers a WebGL 2 error and a way back when no renderer is available', async () => {
  mocks.create.mockReturnValue(null)
  window.history.replaceState(null, '', '/prototypes/sky-dome/')
  await showPrototype()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('WebGL 2')
  expect(container.querySelector('a[href="/"]')).not.toBeNull()
  expect(container.querySelector('#sky-dome-fov')).toBeNull()
})

it('applies all star controls and resets their defaults independently of the view', async () => {
  await showPrototype()
  const settings = { brightness: 1.8, maxSize: 5.5, glow: 1.2, distribution: 0.7, colorStrength: 0.8, haloStrength: 0.95, haloWidth: 1.25 }
  for (const [key, value] of Object.entries(settings)) {
    const input = container.querySelector<HTMLInputElement>(`#sky-dome-${key}`)!
    await act(async () => {
      input.value = String(value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const color = container.querySelector<HTMLInputElement>('#sky-dome-colorEnabled')!
  expect(color.checked).toBe(true)
  await act(async () => color.click())
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({ ...settings, colorEnabled: false })

  const reset = container.querySelector<HTMLButtonElement>('.sky-dome-appearance button')!
  await act(async () => reset.click())
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({
    brightness: 1.2, maxSize: 4.4, glow: 0.7, distribution: 0.39,
    colorStrength: 0.65, haloStrength: 0.45, haloWidth: 0.85, colorEnabled: true,
  })
  expect(container.querySelector<HTMLInputElement>('#sky-dome-maxSize')?.valueAsNumber).toBe(4.4)
  expect(color.checked).toBe(true)
  expect(mocks.reset).not.toHaveBeenCalled()
})
