// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { DEFAULT_PANORAMA_SETTINGS } from '../../pages/prototypes/sky-dome/skyPanorama'
import { ATMOSPHERE_PRESETS, DEFAULT_ATMOSPHERE_SETTINGS } from '../../pages/prototypes/sky-dome/skyAtmosphere'
import { DEFAULT_LANDSCAPE } from '../../pages/prototypes/sky-dome/skyLandscape'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), dispose: vi.fn(), setFov: vi.fn(), reset: vi.fn(), geolocation: vi.fn(), setAppearance: vi.fn(),
  setPanorama: vi.fn(), retryPanorama: vi.fn(), setAtmosphere: vi.fn(), setLandscape: vi.fn(), setCatalog: vi.fn(),
}))
vi.mock('../../pages/prototypes/sky-dome/createSkyDome', () => ({
  createSkyDome: mocks.create, INITIAL_FOV: 60, INITIAL_PITCH: 12, MIN_FOV: 35, MAX_FOV: 90,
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
    maxTextureSize: 2048, setPanorama: mocks.setPanorama, retryPanorama: mocks.retryPanorama,
    setAtmosphere: mocks.setAtmosphere,
    setLandscape: mocks.setLandscape,
    setCatalog: mocks.setCatalog,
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

it('updates the virtual landscape and restores it with the appearance reset', async () => {
  await showPrototype()
  const terrain = container.querySelector<HTMLInputElement>('#sky-dome-terrain')!
  const lights = container.querySelector<HTMLInputElement>('#sky-dome-city-lights')!
  await act(async () => terrain.click())
  expect(lights.disabled).toBe(true)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith({ ...DEFAULT_LANDSCAPE, terrain: false })
  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(lights.disabled).toBe(false)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith(DEFAULT_LANDSCAPE)
})

it.each([false, true])('opens the isolated route and disposes on navigation (desktop: %s)', async desktop => {
  vi.stubGlobal('matchMedia', () => ({
    matches: desktop,
    addEventListener() {},
    removeEventListener() {},
  }))
  await showPrototype()
  expect(container.querySelector('h1')?.textContent).toBe('3D天球')
  expect(container.textContent).toContain('現在地と現在時刻は反映していません')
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
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({ ...settings, minimumSize: 1.85, colorEnabled: false })

  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({
    brightness: 1.2, maxSize: 4.4, minimumSize: 1.85, glow: 0.7, distribution: 0.32,
    colorStrength: 0.65, haloStrength: 0.45, haloWidth: 0.85, colorEnabled: true,
  })
  expect(container.querySelector<HTMLInputElement>('#sky-dome-maxSize')?.valueAsNumber).toBe(4.4)
  expect(color.checked).toBe(true)
  expect(mocks.reset).not.toHaveBeenCalled()
})

it('controls panorama mode, device limits, brightness and reset on the prototype', async () => {
  await showPrototype()
  const mode = container.querySelector<HTMLSelectElement>('#sky-dome-comparison')!
  const resolution = container.querySelector<HTMLSelectElement>('#sky-dome-resolution')!
  expect(mode.value).toBe('D')
  expect(resolution.value).toBe('1024')
  expect(resolution.options[1].disabled).toBe(false)
  expect(resolution.options[2].disabled).toBe(true)

  await act(async () => {
    mode.value = 'C'
    mode.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const brightness = container.querySelector<HTMLInputElement>('#sky-dome-panorama-brightness')!
  await act(async () => {
    brightness.value = '0.5'
    brightness.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(mocks.setPanorama).toHaveBeenLastCalledWith({ ...DEFAULT_PANORAMA_SETTINGS, source: 'equatorial', mode: 'texture', brightness: 0.5 })
  expect(mocks.setCatalog).toHaveBeenLastCalledWith(null, expect.any(Function))
  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(mocks.setPanorama).toHaveBeenLastCalledWith({ ...DEFAULT_PANORAMA_SETTINGS, source: 'equatorial' })
  const limit = container.querySelector<HTMLSelectElement>('#sky-dome-magnitude')!
  await act(async () => {
    limit.value = '7'
    limit.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(mocks.setCatalog).toHaveBeenLastCalledWith(7, expect.any(Function))

  const onStatus = mocks.create.mock.calls[0][3]
  await act(async () => onStatus('failed'))
  expect(container.querySelector('[role="status"]')?.textContent).toContain('天の川の画像を読み込めませんでした')
  const retry = [...container.querySelectorAll('button')].find(button => button.textContent === '画像を再読み込み')!
  await act(async () => retry.click())
  expect(mocks.retryPanorama).toHaveBeenCalled()
})

it('keeps real-star presets and their custom adjustments separate from the legacy comparison', async () => {
  await showPrototype()
  const preset = container.querySelector<HTMLSelectElement>('#sky-dome-star-preset')!
  const limit = container.querySelector<HTMLSelectElement>('#sky-dome-magnitude')!
  const minimum = container.querySelector<HTMLInputElement>('#sky-dome-minimumSize')!
  const mode = container.querySelector<HTMLSelectElement>('#sky-dome-comparison')!
  expect([preset.value, limit.value, minimum.valueAsNumber]).toEqual(['enhanced', '8', 1.85])
  expect(container.textContent).toContain('肉眼で見える星空より微光星を強調')

  async function select(input: HTMLSelectElement, value: string) {
    await act(async () => {
      input.value = value
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  await select(preset, 'natural')
  expect(limit.value).toBe('6')
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ distribution: 0.39, minimumSize: 0 }))
  expect(mocks.setCatalog).toHaveBeenLastCalledWith(6, expect.any(Function))

  const catalogCalls = mocks.setCatalog.mock.calls.length
  await act(async () => {
    minimum.value = '1.6'
    minimum.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(preset.value).toBe('')
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ minimumSize: 1.6 }))
  expect(mocks.setCatalog.mock.calls).toHaveLength(catalogCalls)
  await select(mode, 'A')
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ distribution: 0.39, minimumSize: 0 }))
  await select(mode, 'D')
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ minimumSize: 1.6 }))

  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(container.querySelector<HTMLSelectElement>('#sky-dome-star-preset')?.value).toBe('enhanced')
  expect(mocks.setCatalog).toHaveBeenLastCalledWith(8, expect.any(Function))
})

it('applies presets, allows custom atmosphere settings, and resets the complete appearance', async () => {
  await showPrototype()
  const preset = container.querySelector<HTMLSelectElement>('#sky-dome-atmosphere-preset')!
  const enabled = container.querySelector<HTMLInputElement>('#sky-dome-atmosphere-enabled')!
  const blue = container.querySelector<HTMLInputElement>('#sky-dome-atmosphere-blue')!
  expect(preset.value).toBe('Deep Night')
  expect(mocks.setAtmosphere).toHaveBeenLastCalledWith(DEFAULT_ATMOSPHERE_SETTINGS)

  await act(async () => {
    preset.value = 'Urban Night'
    preset.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(mocks.setAtmosphere).toHaveBeenLastCalledWith(ATMOSPHERE_PRESETS[2].settings)
  await act(async () => {
    blue.value = '0.41'
    blue.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(preset.value).toBe('')
  await act(async () => enabled.click())
  expect(blue.disabled).toBe(true)
  expect(mocks.setAtmosphere).toHaveBeenLastCalledWith({ ...ATMOSPHERE_PRESETS[2].settings, blue: 0.41, enabled: false })

  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(preset.value).toBe('Deep Night')
  expect(blue.disabled).toBe(false)
  expect(mocks.setAtmosphere).toHaveBeenLastCalledWith(DEFAULT_ATMOSPHERE_SETTINGS)
})
