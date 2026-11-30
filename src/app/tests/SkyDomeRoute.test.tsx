// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { DEFAULT_PANORAMA_SETTINGS } from '../../pages/prototypes/sky-dome/skyPanorama'
import { ATMOSPHERE_PRESETS, DEFAULT_ATMOSPHERE_SETTINGS } from '../../pages/prototypes/sky-dome/skyAtmosphere'
import { DEFAULT_LANDSCAPE } from '../../pages/prototypes/sky-dome/skyLandscape'
import { DEFAULT_MOON_APPEARANCE } from '../../pages/prototypes/sky-dome/moonObservation'
import { DEFAULT_MOON_LIGHTING, ENHANCED_MOON_LIGHTING, MOON_LIGHTING_PRESETS } from '../../pages/prototypes/sky-dome/moonLighting'
import { INITIAL_MOON_DISCOVERY, updateMoonDiscovery } from '../../pages/prototypes/sky-dome/moonDiscovery'
import { DISCOVERY_APPROACH_START_MS, DISCOVERY_FADE_MS, DISCOVERY_TOTAL_MS } from '../../pages/prototypes/sky-dome/moonPresentation'
import {
  COLLECTION_KEY, earnedPoints, EMPTY_COLLECTION, getCollectionWriteMode, localDate, localObservationTime,
  OBSERVATION_POINTS, readCollection, restoreCollection,
} from '../../pages/prototypes/sky-dome/lunarCollectionStore'
import { CONSTELLATION_IDS } from '../../pages/prototypes/sky-dome/constellationCatalog'
import { getMagneticDeclination } from '../../shared/geo/magneticDeclination'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), dispose: vi.fn(), setFov: vi.fn(), reset: vi.fn(), geolocation: vi.fn(), setAppearance: vi.fn(),
  setPanorama: vi.fn(), retryPanorama: vi.fn(), setAtmosphere: vi.fn(), setLandscape: vi.fn(), setCatalog: vi.fn(),
  setMoon: vi.fn(), setHudGuidance: vi.fn(), setDiscoveryContext: vi.fn(), aimMoon: vi.fn(), retryMoon: vi.fn(),
  setMoonMagnification: vi.fn(),
  setSensorSettings: vi.fn(), setSensorSample: vi.fn(),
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
  window.history.replaceState(null, '', '/prototypes/sky-dome')
  mocks.create.mockReset().mockReturnValue({
    dispose: mocks.dispose, setFov: mocks.setFov, reset: mocks.reset, setAppearance: mocks.setAppearance,
    maxTextureSize: 2048, setPanorama: mocks.setPanorama, retryPanorama: mocks.retryPanorama,
    setAtmosphere: mocks.setAtmosphere,
    setLandscape: mocks.setLandscape,
    setCatalog: mocks.setCatalog,
    setMoon: mocks.setMoon, setHudGuidance: mocks.setHudGuidance, aimMoon: mocks.aimMoon, retryMoon: mocks.retryMoon,
    setDiscoveryContext: mocks.setDiscoveryContext,
    setMoonMagnification: mocks.setMoonMagnification,
    setSensorSettings: mocks.setSensorSettings, setSensorSample: mocks.setSensorSample,
    setConstellationLines: mocks.setConstellationLines,
    retryConstellations: mocks.retryConstellations,
  })
  mocks.geolocation.mockClear().mockReturnValue({ state: { status: 'idle' }, requestLocation: vi.fn() })
  mocks.dispose.mockClear()
  mocks.setMoon.mockClear()
  mocks.setDiscoveryContext.mockClear()
  mocks.setMoonMagnification.mockClear()
  mocks.setAppearance.mockClear()
  mocks.setConstellationLines.mockClear()
  mocks.retryConstellations.mockClear()
  mocks.setSensorSettings.mockClear()
  mocks.reset.mockClear()
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function showPrototype() {
  await act(async () => root.render(<App />))
  await act(async () => vi.dynamicImportSettled())
}

async function selectObservationMode(mode: 'live' | 'manual') {
  const select = container.querySelector<HTMLSelectElement>('#sky-dome-observation-mode')!
  await act(async () => {
    select.value = mode
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('hands a completed production calibration to the shared sky and waits for a new matching pose', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T14:40:00Z'))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})
  const addListener = vi.spyOn(window, 'addEventListener')
  const removeListener = vi.spyOn(window, 'removeEventListener')
  const location = { latitude: 35.68, longitude: 139.76, accuracy: 5, timestamp: Date.now() }
  const requestLocation = vi.fn()
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation })
  mocks.setSensorSettings.mockClear()
  mocks.setSensorSample.mockClear()
  window.history.replaceState(null, '', '/calibration')
  await showPrototype()

  const initialListener = addListener.mock.calls.find(([type]) => type === 'deviceorientationabsolute')![1]
  const declination = getMagneticDeclination(location, new Date()).magneticDeclination!
  const sendOrientation = (absolute: boolean) => window.dispatchEvent(Object.assign(new Event(
    absolute ? 'deviceorientationabsolute' : 'deviceorientation',
  ), { alpha: 270, beta: 90, gamma: 0, absolute }))

  await act(async () => sendOrientation(true))
  const calibrationHistoryLength = window.history.length
  const modeChoices = [...container.querySelectorAll<HTMLButtonElement>('.mw-calibration-mode-choices button')]
  expect(modeChoices).toHaveLength(2)
  expect(modeChoices[0].textContent).toContain('観測モード')
  expect(modeChoices[1].textContent).toContain('体験モード')
  await act(async () => modeChoices[0].click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/ar')
  expect(window.history.length).toBe(calibrationHistoryLength + 1)
  expect(mocks.create).toHaveBeenCalledTimes(1)
  expect(removeListener).toHaveBeenCalledWith('deviceorientationabsolute', initialListener)
  expect(requestLocation).not.toHaveBeenCalled()
  expect(container.querySelector('#sky-dome-preview-viewing')).toBeNull()
  expect(mocks.setMoon).toHaveBeenLastCalledWith(expect.objectContaining({ altitude: expect.any(Number) }),
    expect.objectContaining({ size: 'enhanced', magnification: 4, lighting: ENHANCED_MOON_LIGHTING }))
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), false, false)
  expect(container.querySelector('#lunar-hud')?.hasAttribute('hidden')).toBe(true)

  await act(async () => sendOrientation(false))
  expect(mocks.setSensorSample).not.toHaveBeenCalled()
  await act(async () => sendOrientation(true))
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({
    enabled: true, northCorrection: -declination, absoluteCalibration: true,
  }))
  expect(mocks.setSensorSample).toHaveBeenLastCalledWith(expect.objectContaining({ absolute: true }))
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), true, false)
  expect(container.querySelector('#lunar-hud')?.hasAttribute('hidden')).toBe(false)
  expect(container.querySelector('.lunar-hud-status [role="status"]')?.textContent).toBe('探索中')
  expect(container.querySelector('.lunar-hud-source')).toBeNull()
  expect(container.querySelector('.sky-dome-readout')).toBeNull()
  expect(container.querySelector('#sky-dome-constellations')).toBeNull()
  expect(container.querySelector('#sky-dome-constellation-debug-override')).toBeNull()
  expect(container.querySelector('button[aria-label="星座コレクション"]')).not.toBeNull()
  expect(mocks.create).toHaveBeenLastCalledWith(
    expect.anything(), expect.any(Function), expect.any(Function), expect.any(Function),
    expect.any(Function), expect.any(Function), true,
  )
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false, selected: [], artEnabled: false, artSelected: [], artUnlocked: [],
    }),
    expect.any(Function),
  )

  const settings = container.querySelector<HTMLDetailsElement>('.observation-panel')!
  expect(settings.open).toBe(false)
  expect(settings.textContent).toContain('カメラ映像は使用していません')
  expect(settings.textContent).toContain('HYG v4.1')
  expect(settings.textContent).toContain('Stellarium team（Modern）')
  expect(settings.textContent).toContain('CC BY-SA 4.0')
  expect(settings.textContent).toContain('moon-walkerオリジナル線画シルエット')
  await act(async () => settings.querySelector('summary')!.click())
  expect(settings.open).toBe(true)
  const [operation, sky] = settings.querySelectorAll('select')
  expect(operation.value).toBe('sensor')
  expect(sky.value).toBe('enhanced')
  await act(async () => {
    sky.value = 'natural'
    sky.dispatchEvent(new Event('change', { bubbles: true }))
    operation.value = 'drag'
    operation.dispatchEvent(new Event('change', { bubbles: true }))
    settings.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[2].click()
  })
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ distribution: 0.39, minimumSize: 0 }))
  expect(mocks.setMoon).toHaveBeenLastCalledWith(expect.objectContaining({ altitude: expect.any(Number) }),
    expect.objectContaining({ size: 'actual', lighting: DEFAULT_MOON_LIGHTING }))
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }))
  await act(async () => settings.querySelector('summary')!.click())
  expect(settings.open).toBe(false)

  const publishDiscovery = mocks.create.mock.calls[0][5]
  await act(async () => {
    publishDiscovery({ ...INITIAL_MOON_DISCOVERY, phase: 'ACQUIRING', reason: null })
    publishDiscovery({ ...INITIAL_MOON_DISCOVERY, phase: 'FOUND', reason: null, finds: 1 })
  })
  expect(container.querySelector('.observation-viewing-status')?.textContent).toBe('観賞中 · ドラッグ')
  const register = container.querySelector<HTMLButtonElement>('.lunar-registration button')!
  expect(register.disabled).toBe(true)
  expect(container.querySelector('.observation-actions a[href="/"]')).not.toBeNull()
  expect(container.querySelector('#sky-dome-return-search')).not.toBeNull()

  const publishMoonStatus = mocks.create.mock.calls[0][4]
  mocks.retryMoon.mockClear()
  await act(async () => publishMoonStatus('failed'))
  const moonStatus = container.querySelector('[aria-label="月の表示"]')!
  expect(moonStatus.textContent).toContain('月の画像を読み込めませんでした')
  await act(async () => moonStatus.querySelector('button')!.click())
  expect(mocks.retryMoon).toHaveBeenCalledOnce()
  await act(async () => publishMoonStatus('ready'))
  expect(container.querySelector('[aria-label="月の表示"]')).toBeNull()

  await act(async () => window.dispatchEvent(new Event('pagehide')))
  expect(mocks.dispose).toHaveBeenCalledOnce()
  expect(container.textContent).toContain('スマホの向きを合わせ直す')
})

it('integrates constellation unlocking, display toggles, non-blocking asset failure retry, and persistence on production /ar without exposing debug controls', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T14:40:00Z'))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false })
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})
  localStorage.removeItem(COLLECTION_KEY)
  const seeded = Array.from({ length: 4 }, (_, index) => {
    const d = new Date(2026, 0, index + 1, 12)
    return {
      date: localDate(d),
      observedAt: localObservationTime(d),
      fraction: 0.5,
      phaseDegrees: 90,
      points: OBSERVATION_POINTS as typeof OBSERVATION_POINTS,
    }
  })
  await restoreCollection({ ...EMPTY_COLLECTION, observations: seeded }, null)

  const location = { latitude: 35.68, longitude: 139.76, accuracy: 5, timestamp: Date.now() }
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation: vi.fn() })
  window.history.replaceState(null, '', '/calibration')
  await showPrototype()

  const sendOrientation = () => window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), {
    alpha: 270, beta: 90, gamma: 0, absolute: true,
  }))
  await act(async () => sendOrientation())
  await act(async () => container.querySelector<HTMLButtonElement>('.mw-calibration-mode-choices button')!.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/ar')
  await act(async () => sendOrientation())

  const originalRendererCount = mocks.create.mock.calls.length
  // Production must never expose prototype debug panels or preview buttons.
  expect(container.querySelector('#sky-dome-constellations')).toBeNull()
  expect(container.querySelector('#sky-dome-constellation-debug-override')).toBeNull()
  expect(container.querySelector('#sky-dome-discovery-debug')).toBeNull()
  expect(container.querySelector('#sky-dome-preview-viewing')).toBeNull()

  // Initially all constellations are locked -> zero rendered on production sky.
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false, selected: [], artEnabled: false, artSelected: [], artUnlocked: [],
    }),
    expect.any(Function),
  )

  // Open Constellation Collection from production dock and unlock Orion (20 LP).
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="星座コレクション"]')!.click())
  await act(async () => vi.dynamicImportSettled())
  await act(async () => vi.dynamicImportSettled())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('CONSTELLATION COLLECTION')
  await act(async () => container.querySelector<HTMLButtonElement>('#constellation-tab-冬')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="orion"] .constellation-unlock-btn')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('.constellation-confirm-submit')!.click())

  // Production sky immediately enables ONLY unlocked & visible Orion without recreating WebGL.
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true, selected: ['orion'], artEnabled: true, artSelected: ['orion'], artUnlocked: ['orion'],
    }),
    expect.any(Function),
  )
  expect(mocks.create).toHaveBeenCalledTimes(originalRendererCount)

  // Switch seamlessly between Constellation, Landscape, and Records tabs inside the same dialog.
  const sectionTabs = [...container.querySelectorAll<HTMLButtonElement>('.lunar-section-tabs button')]
  await act(async () => sectionTabs.find(button => button.textContent === '風景')!.click())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('LANDSCAPE COLLECTION')
  await act(async () => sectionTabs.find(button => button.textContent === '観測記録')!.click())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('LUNAR COLLECTION')
  await act(async () => sectionTabs.find(button => button.textContent === '星座')!.click())
  await act(async () => vi.dynamicImportSettled())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('CONSTELLATION COLLECTION')

  // Close collection dialog cleanly.
  const closeBtn = [...container.querySelectorAll<HTMLButtonElement>('.lunar-collection-header button')].find(b => b.textContent === '閉じる')!
  await act(async () => closeBtn.click())
  expect(container.querySelector('.lunar-collection')).toBeNull()

  // Simulate offline constellation asset failure: non-blocking notice appears, HUD/search stays intact, retry works.
  const onConstellationError = mocks.setConstellationLines.mock.lastCall![1] as () => void
  await act(async () => onConstellationError())
  const notice = container.querySelector('[aria-label="星座の表示"]')!
  expect(notice).not.toBeNull()
  expect(notice.textContent).toContain('月の観測はそのまま続けられます')
  expect(container.querySelector('#lunar-hud')?.hasAttribute('hidden')).toBe(false)
  await act(async () => notice.querySelector<HTMLButtonElement>('button')!.click())
  expect(mocks.retryConstellations).toHaveBeenCalledOnce()
  expect(container.querySelector('[aria-label="星座の表示"]')).toBeNull()
  expect(mocks.reset).not.toHaveBeenCalled()
  expect(mocks.create).toHaveBeenCalledTimes(originalRendererCount)
  localStorage.removeItem(COLLECTION_KEY)
})

it('converts a WebKit magnetic compass reading to true north once for production', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T14:40:00Z'))
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})
  const location = { latitude: 35.68, longitude: 139.76, accuracy: 5, timestamp: Date.now() }
  const declination = getMagneticDeclination(location, new Date()).magneticDeclination!
  expect(declination).toBeLessThan(-5)
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation: vi.fn() })
  mocks.setSensorSample.mockClear()
  window.history.replaceState(null, '', '/calibration')
  await showPrototype()

  const sendMagneticPose = () => window.dispatchEvent(Object.assign(new Event('deviceorientation'), {
    alpha: 315, beta: 90, gamma: 0, absolute: false,
    webkitCompassHeading: 90 - declination, webkitCompassAccuracy: 5,
  }))
  for (let i = 0; i < 30; i++) {
    await act(async () => {
      vi.advanceTimersByTime(90)
      sendMagneticPose()
    })
  }
  await act(async () => container.querySelector<HTMLButtonElement>('.mw-calibration-mode-choices button')!.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/ar')
  expect(container.querySelector('.observation-page')).not.toBeNull()
  expect(mocks.setSensorSample).not.toHaveBeenCalled()
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), false, false)
  await act(async () => sendMagneticPose())
  const lastSettings = mocks.setSensorSettings.mock.lastCall?.[0]
  expect(lastSettings).toMatchObject({ enabled: true, absoluteCalibration: false })
  expect(lastSettings.northCorrection).toBeCloseTo(-45, 4)
})

it('updates prototype constellation debug controls without affecting storage or recreating the sky dome', async () => {
  localStorage.removeItem(COLLECTION_KEY)
  await showPrototype()
  const panel = container.querySelector('#sky-dome-constellations')!
  const debugOverride = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-debug-override')!
  const enabled = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-enabled')!
  const highlight = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-star-highlight')!
  const groups = panel.querySelectorAll<HTMLInputElement>('.sky-dome-constellation-grid input[type="checkbox"]')
  const coreBrightness = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-core-brightness')!
  const haloStrength = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-halo-strength')!
  const haloRadius = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-halo-radius')!
  const opacity = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-opacity')!
  const originalRendererCount = mocks.create.mock.calls.length
  const buttons = [...panel.querySelectorAll('button')]
  // By default, normal mode renders zero locked constellations and gates debug display toggles.
  expect(debugOverride.checked).toBe(false)
  expect(enabled.disabled).toBe(true)
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false, selected: [], artEnabled: false, artSelected: [], artUnlocked: [],
    }), expect.any(Function))
  expect(enabled.checked).toBe(false)
  expect(highlight.checked).toBe(true)
  expect(opacity.valueAsNumber).toBe(0.55)
  expect(coreBrightness.valueAsNumber).toBe(1.9)
  expect(haloStrength.valueAsNumber).toBe(0.52)
  expect(haloRadius.valueAsNumber).toBe(0.62)
  expect(groups).toHaveLength(12)

  // Explicitly enable debug override to inspect all 12 constellations in memory only.
  await act(async () => debugOverride.click())
  expect(enabled.disabled).toBe(false)
  await act(async () => buttons.find(button => button.textContent === 'すべて表示')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true, opacity: 0.55, starHighlight: true, coreBrightness: 1.9, haloStrength: 0.52, haloRadius: 0.62,
      selected: expect.arrayContaining(['orion', 'cassiopeia']),
    }), expect.any(Function))
  // Debug display must never unlock constellations for free or write to localStorage.
  expect(localStorage.getItem(COLLECTION_KEY)).toBeNull()
  expect(readCollection().collection!.constellations.purchases).toEqual([])
  await act(async () => highlight.click())
  expect(coreBrightness.disabled).toBe(true)
  expect(haloStrength.disabled).toBe(true)
  expect(haloRadius.disabled).toBe(true)
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ starHighlight: false }), expect.any(Function))
  await act(async () => highlight.click())
  await act(async () => {
    const setRange = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setRange.call(coreBrightness, '2.1')
    coreBrightness.dispatchEvent(new Event('change', { bubbles: true }))
    setRange.call(haloStrength, '0.45')
    haloStrength.dispatchEvent(new Event('change', { bubbles: true }))
    setRange.call(haloRadius, '0.75')
    haloRadius.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ coreBrightness: 2.1, haloStrength: 0.45, haloRadius: 0.75 }), expect.any(Function))
  await act(async () => buttons.find(button => button.textContent === '星座設定をリセット')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: false, opacity: 0.55, starHighlight: true, coreBrightness: 1.9, haloStrength: 0.52, haloRadius: 0.62 }),
    expect.any(Function))
  await act(async () => buttons.find(button => button.textContent === 'すべて表示')!.click())
  await act(async () => buttons.find(button => button.textContent === 'すべて非表示')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(expect.objectContaining({ selected: [] }), expect.any(Function))
  await act(async () => [...groups].find(input => input.closest('label')?.textContent === 'オリオン座')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(expect.objectContaining({ selected: ['orion'] }), expect.any(Function))
  await act(async () => enabled.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }), expect.any(Function))

  // Constellation art controls (All 12 constellations — 3-layer outline/fill/glow).
  const artEnabled = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-enabled')!
  const artOutlineEnabled = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-outline-enabled')!
  const artOutlineOpacity = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-outline-opacity')!
  const artFillEnabled = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-fill-enabled')!
  const artFillOpacity = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-fill-opacity')!
  const artGlowEnabled = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-glow-enabled')!
  const artGlowStrength = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-glow-strength')!
  const artSearch = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-search-factor')!
  const artViewing = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-viewing-factor')!
  const artMoon = panel.querySelector<HTMLInputElement>('#sky-dome-constellation-art-moon-attenuation')!
  const artGroups = panel.querySelectorAll<HTMLInputElement>('.sky-dome-constellation-art-grid input[type="checkbox"]')
  expect(artEnabled.checked).toBe(false)
  expect(artOutlineEnabled.checked).toBe(true)
  expect(artFillEnabled.checked).toBe(true)
  expect(artGlowEnabled.checked).toBe(true)
  expect(artOutlineOpacity.valueAsNumber).toBe(0.22)
  expect(artFillOpacity.valueAsNumber).toBe(0.06)
  expect(artGlowStrength.valueAsNumber).toBe(0.04)
  expect(artSearch.valueAsNumber).toBe(0.6)
  expect(artViewing.valueAsNumber).toBe(1)
  expect(artMoon.checked).toBe(true)
  expect(artGroups).toHaveLength(12)

  await act(async () => artEnabled.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false, artEnabled: true,
      artSelected: expect.arrayContaining(['orion', 'cassiopeia', 'leo', 'ursa-major', 'cygnus', 'scorpius', 'gemini']),
    }),
    expect.any(Function))
  await act(async () => buttons.find(button => button.textContent === 'イラストをすべて非表示')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ artSelected: [] }), expect.any(Function))
  await act(async () => [...artGroups].find(input => input.closest('label')?.textContent === 'はくちょう座')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ artSelected: ['cygnus'] }), expect.any(Function))
  await act(async () => artMoon.click())
  await act(async () => artGlowEnabled.click())
  expect(artGlowStrength.disabled).toBe(true)
  await act(async () => {
    const setRange = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setRange.call(artOutlineOpacity, '0.26')
    artOutlineOpacity.dispatchEvent(new Event('change', { bubbles: true }))
    setRange.call(artFillOpacity, '0.08')
    artFillOpacity.dispatchEvent(new Event('change', { bubbles: true }))
    setRange.call(artSearch, '0.5')
    artSearch.dispatchEvent(new Event('change', { bubbles: true }))
    setRange.call(artViewing, '0.85')
    artViewing.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      artOutlineOpacity: 0.26, artFillOpacity: 0.08, artGlowEnabled: false,
      artSearchFactor: 0.5, artViewingFactor: 0.85, artMoonAttenuation: false,
    }),
    expect.any(Function))
  await act(async () => buttons.find(button => button.textContent === 'イラスト設定をリセット')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      artEnabled: false,
      artSelected: expect.arrayContaining(['orion', 'cassiopeia', 'leo', 'ursa-major', 'virgo', 'lyra', 'cygnus', 'scorpius', 'pegasus', 'andromeda', 'taurus', 'gemini']),
      artOutlineEnabled: true, artFillEnabled: true, artGlowEnabled: true,
      artOutlineOpacity: 0.22, artFillOpacity: 0.06, artGlowStrength: 0.04,
      artSearchFactor: 0.6, artViewingFactor: 1, artMoonAttenuation: true,
    }), expect.any(Function))

  // Disabling debug override immediately restores normal mode (zero unlocked constellations) with storage untouched.
  await act(async () => debugOverride.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: false, selected: [], artEnabled: false, artSelected: [], artUnlocked: [] }),
    expect.any(Function))
  expect(localStorage.getItem(COLLECTION_KEY)).toBeNull()
  expect(mocks.create).toHaveBeenCalledTimes(originalRendererCount)
})

it('unlocks constellations from the prototype collection dialog, renders only unlocked/visible ones, and preserves viewing state', async () => {
  localStorage.removeItem(COLLECTION_KEY)
  const seeded = Array.from({ length: 4 }, (_, index) => {
    const d = new Date(2024, 0, index + 1, 12)
    return {
      date: localDate(d),
      observedAt: localObservationTime(d),
      fraction: 0.5,
      phaseDegrees: 90,
      points: OBSERVATION_POINTS as typeof OBSERVATION_POINTS,
    }
  })
  await restoreCollection({ ...EMPTY_COLLECTION, observations: seeded }, null)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  // jsdom HTMLDialogElement polyfill for showModal/close
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false })
  await showPrototype()

  const originalRendererCount = mocks.create.mock.calls.length
  const page = container.querySelector<HTMLElement>('.sky-dome-page')!

  // Enter VIEWING mode and adjust moon magnification to verify observation state is preserved.
  await act(async () => container.querySelector<HTMLButtonElement>('#sky-dome-preview-viewing')!.click())
  expect(page.dataset.presentation).toBe('VIEWING')
  const scale = container.querySelector<HTMLInputElement>('#sky-dome-viewing-scale')!
  await act(async () => {
    scale.value = '3.2'
    scale.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(3.2)

  // Open Constellation Collection from the observation dock.
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="星座コレクション"]')!.click())
  await act(async () => vi.dynamicImportSettled())
  await act(async () => vi.dynamicImportSettled())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('CONSTELLATION COLLECTION')

  // Unlock Orion (Winter, 20 LP).
  await act(async () => container.querySelector<HTMLButtonElement>('#constellation-tab-冬')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="orion"] .constellation-unlock-btn')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('.constellation-confirm-submit')!.click())

  // Sky immediately renders ONLY Orion (lines, star highlight, art); locked constellations stay excluded.
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true,
      selected: ['orion'],
      artEnabled: true,
      artSelected: ['orion'],
      artUnlocked: ['orion'],
    }),
    expect.any(Function),
  )

  // Turn illustration-only OFF while keeping lines & star highlight ON.
  await act(async () => container.querySelector<HTMLInputElement>('#constellation-art-enabled')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true,
      selected: ['orion'],
      artEnabled: false,
      artSelected: ['orion'],
      artUnlocked: ['orion'],
    }),
    expect.any(Function),
  )

  // Turn individual Orion visibility OFF -> disappears from sky.
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="orion"] .constellation-toggle-btn')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false,
      selected: [],
      artEnabled: false,
      artSelected: [],
      artUnlocked: ['orion'],
    }),
    expect.any(Function),
  )

  // Turn Orion back ON and turn illustration back ON.
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="orion"] .constellation-toggle-btn')!.click())
  await act(async () => container.querySelector<HTMLInputElement>('#constellation-art-enabled')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: true, selected: ['orion'], artEnabled: true }),
    expect.any(Function),
  )

  // Turn global constellation display OFF.
  await act(async () => container.querySelector<HTMLInputElement>('#constellation-global-enabled')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: false, artEnabled: false }),
    expect.any(Function),
  )

  // Close dialog -> returns cleanly to the exact prior viewing state and moon magnification without recreating WebGL.
  const closeBtn = [...container.querySelectorAll<HTMLButtonElement>('.lunar-collection-header button')].find(b => b.textContent === '閉じる')!
  await act(async () => closeBtn.click())
  expect(container.querySelector('.lunar-collection')).toBeNull()
  expect(page.dataset.presentation).toBe('VIEWING')
  expect(container.querySelector<HTMLInputElement>('#sky-dome-viewing-scale')?.value).toBe('3.2')
  expect(mocks.reset).not.toHaveBeenCalled()
  expect(mocks.create).toHaveBeenCalledTimes(originalRendererCount)
  localStorage.removeItem(COLLECTION_KEY)
})

it('keeps auto capture active when hiding the HUD and keeps preview out of the event count', async () => {
  await showPrototype()
  const hud = container.querySelector<HTMLElement>('#lunar-hud')!
  const settings = container.querySelector<HTMLDetailsElement>('.sky-dome-controls')!
  const visibility = container.querySelector<HTMLButtonElement>('[aria-controls="lunar-hud"]')!
  const preview = container.querySelector<HTMLSelectElement>('#sky-dome-discovery-mode')!
  const telemetry = hud.querySelector<HTMLElement>('.lunar-hud-telemetry')!
  const created = mocks.create.mock.calls.length
  expect(hud.hidden).toBe(false)
  expect(settings.open).toBe(false)
  expect(telemetry.hidden).toBe(false)
  expect(telemetry.textContent).toContain('MANUAL')
  expect(mocks.setHudGuidance).toHaveBeenLastCalledWith(true)
  expect(preview.value).toBe('auto')
  const publish = mocks.create.mock.calls[0][5]
  let discovery = updateMoonDiscovery(INITIAL_MOON_DISCOVERY, 0, 3, null)
  await act(async () => publish(discovery))
  expect(hud.dataset.phase).toBe('ACQUIRING')
  const contextCalls = mocks.setDiscoveryContext.mock.calls.length
  await act(async () => visibility.click())
  expect(hud.hidden).toBe(true)
  expect(mocks.setDiscoveryContext).toHaveBeenCalledTimes(contextCalls)
  for (const at of [250, 500, 750, 1_000]) discovery = updateMoonDiscovery(discovery, at, 3, null)
  await act(async () => publish(discovery))
  await act(async () => visibility.click())
  expect(hud.hidden).toBe(false)
  expect(hud.querySelector<HTMLElement>('.lunar-hud-lock')?.hidden).toBe(false)
  expect(telemetry.hidden).toBe(true)
  expect(mocks.setHudGuidance).toHaveBeenLastCalledWith(false)
  expect(container.querySelector('.sky-dome-controls')).toBe(settings)
  expect(mocks.create).toHaveBeenCalledTimes(created)
  expect(hud.querySelector('.lunar-hud-lock')?.textContent).toContain('SIMULATION')
  const debugValues = container.querySelectorAll('#sky-dome-discovery-debug dd')
  expect(debugValues[5].textContent).toBe('1')
  await act(async () => {
    preview.value = 'FOUND'
    preview.dispatchEvent(new Event('change', { bubbles: true }))
    publish({ ...INITIAL_MOON_DISCOVERY, reason: 'preview', finds: 1 })
  })
  expect(hud.querySelector('.lunar-hud-lock')?.textContent).toContain('PREVIEW')
  expect(debugValues[5].textContent).toBe('1')
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), false, false)
  await act(async () => {
    preview.value = 'auto'
    preview.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(mocks.setHudGuidance).toHaveBeenLastCalledWith(true)
})

it('enlarges the moon for persistent viewing, toggles the HUD, and restores the exploration scale on exit', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  await showPrototype()
  vi.useFakeTimers()
  const publish = mocks.create.mock.calls[0][5]
  const page = container.querySelector<HTMLElement>('.sky-dome-page')!
  const hud = container.querySelector<HTMLElement>('#lunar-hud')!
  const acquiring = { ...INITIAL_MOON_DISCOVERY, phase: 'ACQUIRING' as const, reason: null }
  const found = { ...acquiring, phase: 'FOUND' as const, finds: 1, elapsedMs: 1_000 }
  await act(async () => {
    publish(acquiring)
    publish(found)
    publish(found)
  })
  expect(page.dataset.presentation).toBe('DISCOVERY_ANIMATION')
  expect(hud.querySelector('.lunar-hud-confirm')?.textContent).toBe('月を捕捉しました')
  await act(async () => vi.advanceTimersByTime(DISCOVERY_APPROACH_START_MS - 1))
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(null)
  await act(async () => vi.advanceTimersByTime(1))
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(6, DISCOVERY_FADE_MS)
  await act(async () => vi.advanceTimersByTime(DISCOVERY_FADE_MS - 1))
  expect(page.dataset.presentation).toBe('DISCOVERY_ANIMATION')
  await act(async () => vi.advanceTimersByTime(1))
  expect(page.dataset.presentation).toBe('VIEWING')
  expect(hud.hidden).toBe(true)
  expect(container.querySelector('.sky-dome-header')).toBeNull()
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), true, true)
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(6)

  await act(async () => container.querySelector<HTMLButtonElement>('[aria-controls="lunar-hud"]')!.click())
  expect(hud.hidden).toBe(false)
  expect(hud.dataset.viewing).toBe('true')
  const scale = container.querySelector<HTMLInputElement>('#sky-dome-viewing-scale')!
  expect(scale.max).toBe('6')
  expect(scale.value).toBe('6')
  await act(async () => {
    scale.value = '2.4'
    scale.dispatchEvent(new Event('input', { bubbles: true }))
    publish({ ...INITIAL_MOON_DISCOVERY, finds: 1, reason: 'viewing' })
    window.dispatchEvent(new Event('pagehide'))
  })
  expect(page.dataset.presentation).toBe('VIEWING')
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(2.4)
  await act(async () => container.querySelector<HTMLButtonElement>('#sky-dome-return-search')!.click())
  expect(page.dataset.presentation).toBe('IDLE')
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), true, false)
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(null)

  await act(async () => {
    publish({ ...INITIAL_MOON_DISCOVERY, finds: 1 })
    publish({ ...acquiring, finds: 1 })
    publish({ ...found, finds: 2 })
  })
  expect(page.dataset.presentation).toBe('DISCOVERY_ANIMATION')
  await act(async () => vi.advanceTimersByTime(DISCOVERY_APPROACH_START_MS))
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(6, DISCOVERY_FADE_MS)
  await act(async () => publish({ ...INITIAL_MOON_DISCOVERY, finds: 2 }))
  expect(mocks.setMoonMagnification).toHaveBeenLastCalledWith(null)
  await act(async () => vi.advanceTimersByTime(DISCOVERY_TOTAL_MS))
  expect(page.dataset.presentation).toBe('IDLE')
  expect(hud.dataset.phase).toBe('SEARCHING')
  expect(mocks.create).toHaveBeenCalledTimes(1)
})

it('records only confirmed live sensor captures and expires the capture at local midnight', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})
  vi.stubGlobal('isSecureContext', true)
  localStorage.removeItem(COLLECTION_KEY)
  mocks.geolocation.mockReturnValue({
    state: { status: 'success', location: { latitude: 35.68, longitude: 139.76, altitude: 0, accuracy: 5 } },
    requestLocation: vi.fn(),
  })
  await showPrototype()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-24T14:53:00Z'))
  await act(async () => window.dispatchEvent(new Event('pageshow')))
  const publish = mocks.create.mock.calls[0][5]
  const button = (selector: string) => container.querySelector<HTMLButtonElement>(selector)!
  const register = () => button('.lunar-registration > button')
  const search = () => button('#sky-dome-return-search').click()
  async function found(serial: number, sensor: boolean) {
    const capture = sensor ? { moon: mocks.setMoon.mock.lastCall![0], context: mocks.setDiscoveryContext.mock.lastCall![0] } : undefined
    await act(async () => {
      publish({ ...INITIAL_MOON_DISCOVERY, phase: 'ACQUIRING', finds: serial - 1 })
      publish({ ...INITIAL_MOON_DISCOVERY, phase: 'FOUND', finds: serial }, capture)
    })
  }
  await act(async () => container.querySelector<HTMLInputElement>('#sky-dome-discovery-animation')!.click())
  await found(1, true)
  expect(register().disabled).toBe(true)
  await act(async () => search())
  await selectObservationMode('live')
  await found(2, false)
  expect(register().disabled).toBe(true)
  await act(async () => search())
  await act(async () => button('#sky-dome-preview-viewing').click())
  expect(register().disabled).toBe(true)
  await act(async () => search())

  await act(async () => button('#sky-dome-sensor-mode').click())
  await found(3, true)
  expect(register().disabled).toBe(false)
  expect(readCollection().collection!.observations).toHaveLength(0)
  await act(async () => {
    register().click()
    publish({ ...INITIAL_MOON_DISCOVERY, finds: 3, reason: 'offscreen' })
  })
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await act(async () => button('.lunar-registration .lunar-buttons button').click())
  expect(container.querySelector('.lunar-registration [role="alert"]')?.textContent).toContain('保存できません')
  expect(container.querySelector('.lunar-recorded')).toBeNull()
  write.mockRestore()

  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  vi.setSystemTime(midnight)
  await act(async () => vi.advanceTimersByTime(1000))
  expect(register().disabled).toBe(true)
  expect(readCollection().collection!.observations).toHaveLength(0)

  // Return to the original above-horizon time and acquire a fresh capture.
  vi.setSystemTime(now)
  await act(async () => {
    search()
    window.dispatchEvent(new Event('pageshow'))
  })
  await found(4, true)
  await act(async () => register().click())
  await act(async () => button('.lunar-registration .lunar-buttons button').click())
  expect(container.querySelector('.lunar-recorded')?.textContent).toContain('+10 LP')
  expect(earnedPoints(readCollection().collection!)).toBe(10)
  expect(mocks.create).toHaveBeenCalledTimes(1)
  localStorage.removeItem(COLLECTION_KEY)
})

it('cancels preview on page hide without affecting the automatic find count', async () => {
  await showPrototype()
  vi.useFakeTimers()
  const page = container.querySelector<HTMLElement>('.sky-dome-page')!
  const debug = container.querySelector('#sky-dome-discovery-debug')!
  await act(async () => debug.querySelector<HTMLButtonElement>('#sky-dome-preview-animation')!.click())
  expect(page.dataset.presentation).toBe('DISCOVERY_ANIMATION')
  expect(debug.querySelectorAll('dd')[5].textContent).toBe('0')
  expect(debug.querySelectorAll('dd')[7].textContent).toBe('1')
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), false, false)
  await act(async () => window.dispatchEvent(new Event('pagehide')))
  await act(async () => {
    window.dispatchEvent(new Event('pageshow'))
    vi.advanceTimersByTime(DISCOVERY_TOTAL_MS)
  })
  expect(page.dataset.presentation).toBe('IDLE')
  expect(debug.querySelectorAll('dd')[5].textContent).toBe('0')
  await act(async () => debug.querySelector<HTMLButtonElement>('#sky-dome-preview-viewing')!.click())
  expect(page.dataset.presentation).toBe('VIEWING')
  await selectObservationMode('live')
  expect(page.dataset.presentation).toBe('IDLE')
})

it('samples the live sky every ten seconds, updates the clock separately, and resyncs on return', async () => {
  await showPrototype()
  const manual = mocks.setMoon.mock.lastCall![0]
  const requestLocation = vi.fn()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const utc = () => container.querySelector('[data-testid="sky-dome-utc-time"]')?.textContent
  const computedAt = () => container.querySelector('[data-testid="sky-dome-calculated-at"]')?.textContent
  vi.useFakeTimers()
  const initial = new Date('2026-11-24T14:53:00Z')
  vi.setSystemTime(initial)
  mocks.geolocation.mockReturnValue({ state: { status: 'idle' }, requestLocation })
  await showPrototype()
  await selectObservationMode('live')
  expect(requestLocation).not.toHaveBeenCalled()
  expect(mocks.setMoon.mock.lastCall![0]).toBeNull()
  const refresh = container.querySelector<HTMLButtonElement>('#sky-dome-refresh-location')!
  await act(async () => refresh.click())
  expect(requestLocation).toHaveBeenCalledWith('button')

  mocks.geolocation.mockReturnValue({ state: { status: 'loading' }, requestLocation })
  await showPrototype()
  expect(refresh.disabled).toBe(true)
  const location = { latitude: 35.68, longitude: 139.76, accuracy: 24, altitude: null, timestamp: initial.getTime() }
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation })
  await showPrototype()
  expect(container.textContent).toContain('±24 m')
  expect(container.textContent).toContain('標高未取得のため近似')
  expect(mocks.setMoon.mock.lastCall![0]).toEqual(manual)
  const count = mocks.setMoon.mock.calls.length
  const contextChanges = mocks.setDiscoveryContext.mock.calls.length
  await act(async () => vi.advanceTimersByTime(1000))
  expect(utc()).toBe('2026-11-24 14:53:01 UTC')
  expect(computedAt()).toBe('2026-11-24 14:53:00 UTC')
  expect(mocks.setMoon.mock.calls.length).toBe(count)
  await act(async () => vi.advanceTimersByTime(9000))
  expect(computedAt()).toBe('2026-11-24 14:53:10 UTC')
  expect(mocks.setMoon.mock.calls.length).toBe(count + 1)
  expect(mocks.setDiscoveryContext).toHaveBeenCalledTimes(contextChanges)
  expect(mocks.setMoon.mock.lastCall![0].direction.distanceTo(manual.direction)).toBeGreaterThan(0)

  hidden.mockReturnValue(true)
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  await act(async () => vi.advanceTimersByTime(25_000))
  expect(computedAt()).toBe('2026-11-24 14:53:10 UTC')
  hidden.mockReturnValue(false)
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(utc()).toBe('2026-11-24 14:53:35 UTC')
  expect(computedAt()).toBe('2026-11-24 14:53:35 UTC')
  vi.setSystemTime(new Date('2026-11-25T00:00:01Z'))
  await act(async () => window.dispatchEvent(new Event('pageshow')))
  expect(utc()).toBe('2026-11-25 00:00:01 UTC')
  expect(computedAt()).toBe(utc())
  await selectObservationMode('manual')
  expect(mocks.setMoon.mock.lastCall![0]).toEqual(manual)
  const manualCount = mocks.setMoon.mock.calls.length
  await act(async () => vi.advanceTimersByTime(20_000))
  expect(mocks.setMoon.mock.calls.length).toBe(manualCount)
})

it.each([
  [1, '位置情報の利用が拒否されました'],
  [2, '現在地を取得できませんでした'],
])('offers manual observation after geolocation error %s', async (code, message) => {
  await showPrototype()
  const manual = mocks.setMoon.mock.lastCall![0]
  mocks.geolocation.mockReturnValue({
    state: { status: 'error', message: 'device error' },
    diagnostics: { lastError: { code, message: 'device error' } },
    requestLocation: vi.fn(),
  })
  await showPrototype()
  await selectObservationMode('live')
  expect(container.querySelector('.sky-dome-observation [role="status"]')?.textContent).toContain(message)
  expect(container.textContent).toContain('参照用の固定天球')
  expect(mocks.setMoon.mock.lastCall![0]).toBeNull()
  await selectObservationMode('manual')
  expect(mocks.setMoon.mock.lastCall![0]).toEqual(manual)
})

it('keeps the observation fixed when applying debug light or changing the displayed size', async () => {
  await showPrototype()
  const scope = container.querySelector('#sky-dome-moon-controls')!
  const initial = mocks.setMoon.mock.lastCall![0]
  expect(initial.altitude).toBeGreaterThan(0)
  const aim = [...container.querySelectorAll('button')].find(button => button.textContent === '月を正面から見る')!
  await act(async () => aim.click())
  expect(mocks.aimMoon).toHaveBeenCalled()

  const size = scope.querySelector<HTMLSelectElement>('#sky-dome-moon-size')!
  await act(async () => {
    size.value = 'actual'
    size.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(scope.querySelector<HTMLInputElement>('#sky-dome-moon-scale')?.disabled).toBe(true)
  const debug = scope.querySelector<HTMLInputElement>('#sky-dome-moon-debug')!
  await act(async () => debug.click())
  expect(scope.textContent).toContain('輝面率（手動）')
  expect(mocks.setMoon).toHaveBeenLastCalledWith(initial, { ...DEFAULT_MOON_APPEARANCE, size: 'actual', debug: true })

  const utc = scope.querySelector<HTMLInputElement>('#sky-dome-moon-utc')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(utc, '2026-11-24T02:53')
    utc.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.stringContaining('2026-11-24T02:53'), true, false)
  expect(scope.textContent).toContain('月は地平線より下にあります')
  expect(aim.disabled).toBe(true)
})

it('falls back to drag when the sensor permission is denied', async () => {
  const request = vi.fn().mockResolvedValue('denied')
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission: request })
  vi.stubGlobal('isSecureContext', true)
  await showPrototype()
  const start = container.querySelector<HTMLButtonElement>('#sky-dome-sensor-mode')!
  expect(request).not.toHaveBeenCalled()
  await act(async () => start.click())
  expect(request).toHaveBeenCalledWith(true)
  expect(container.querySelector('#sky-dome-drag-mode')?.getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('.sky-dome-sensor [role="status"]')?.textContent).toContain('許可されませんでした')
})

it('streams complete raw samples, stops the listener when returning to drag, and links to calibration', async () => {
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission: vi.fn().mockResolvedValue('granted') })
  vi.stubGlobal('isSecureContext', true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  mocks.setSensorSample.mockClear()
  await showPrototype()
  const start = container.querySelector<HTMLButtonElement>('#sky-dome-sensor-mode')!
  const drag = container.querySelector<HTMLButtonElement>('#sky-dome-drag-mode')!
  await act(async () => start.click())
  expect(start.getAttribute('aria-pressed')).toBe('true')
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true, smoothingMs: 55 }))
  function event(alpha: number, gamma: number | null) {
    return Object.assign(new Event('deviceorientation'), { alpha, beta: 90, gamma, absolute: false })
  }
  await act(async () => window.dispatchEvent(event(0, 0)))
  await act(async () => window.dispatchEvent(event(15, null)))
  await act(async () => window.dispatchEvent(event(25, 6)))
  expect(mocks.setSensorSample.mock.calls.map(([sample]) => sample.alpha)).toEqual([0, 25])
  const aim = [...container.querySelectorAll('button')].find(button => button.textContent === '月を正面から見る')
  expect(aim?.disabled).toBe(true)
  await act(async () => drag.click())
  await act(async () => window.dispatchEvent(event(50, 6)))
  expect(mocks.setSensorSample).toHaveBeenCalledTimes(2)
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }))
  expect(aim?.disabled).toBe(false)
  const link = container.querySelector('a[href="/prototypes/sky-dome/calibration"]')!
  await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
  expect(window.location.pathname).toBe('/prototypes/sky-dome/calibration')
  expect(container.querySelector('a[href="/prototypes/sky-dome"]')?.textContent).toBe('3D天球に戻る')
})

it('compares and resets lunar lighting without changing observation or size', async () => {
  await showPrototype()
  const initial = mocks.setMoon.mock.lastCall![0]
  const scope = container.querySelector('#sky-dome-moon-controls')!
  const preset = scope.querySelector<HTMLSelectElement>('#sky-dome-moon-preset')!
  const size = scope.querySelector<HTMLSelectElement>('#sky-dome-moon-size')!
  async function select(control: HTMLSelectElement, value: string) {
    await act(async () => {
      control.value = value
      control.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  expect(preset.value).toBe('D')
  await select(size, 'actual')
  for (const mode of ['A', 'B', 'C'] as const) {
    await select(preset, mode)
    expect(mocks.setMoon).toHaveBeenLastCalledWith(initial, {
      ...DEFAULT_MOON_APPEARANCE, size: 'actual', lighting: MOON_LIGHTING_PRESETS[mode].lighting,
    })
  }
  const earthshine = scope.querySelector<HTMLInputElement>('#sky-dome-moon-earthshine')!
  await act(async () => {
    earthshine.value = '0'
    earthshine.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(mocks.setMoon.mock.lastCall![1].lighting.earthshine).toBe(0)
  expect(preset.value).toBe('')
  expect(scope.querySelector<HTMLInputElement>('#sky-dome-moon-glow-width')?.disabled).toBe(true)
  const reset = [...scope.querySelectorAll('button')].find(button => button.textContent === '月面の照明設定をリセット')!
  await act(async () => reset.click())
  expect(preset.value).toBe('D')
  expect(mocks.setMoon).toHaveBeenLastCalledWith(initial, {
    ...DEFAULT_MOON_APPEARANCE, size: 'actual', lighting: DEFAULT_MOON_LIGHTING,
  })
})

it('updates the virtual landscape and restores it with the appearance reset', async () => {
  await showPrototype()
  const terrain = container.querySelector<HTMLInputElement>('#sky-dome-terrain')!
  const lights = container.querySelector<HTMLInputElement>('#sky-dome-city-lights')!
  const clouds = container.querySelector<HTMLInputElement>('#sky-dome-clouds-visible')!
  const density = container.querySelector<HTMLInputElement>('#sky-dome-clouds-density')!
  await act(async () => terrain.click())
  expect(lights.disabled).toBe(true)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith({ ...DEFAULT_LANDSCAPE, terrain: false }, 'mountain')
  await act(async () => {
    density.value = '0.35'
    density.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(mocks.setLandscape).toHaveBeenLastCalledWith({ ...DEFAULT_LANDSCAPE, terrain: false, cloudDensity: 0.35 }, 'mountain')
  await act(async () => clouds.click())
  expect(density.disabled).toBe(true)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith({
    ...DEFAULT_LANDSCAPE, terrain: false, clouds: false, cloudDensity: 0.35,
  }, 'mountain')
  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(lights.disabled).toBe(false)
  expect(clouds.checked).toBe(true)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith(DEFAULT_LANDSCAPE, 'mountain')
})

it.each([false, true])('opens the isolated route and disposes on navigation (desktop: %s)', async desktop => {
  vi.stubGlobal('matchMedia', () => ({
    matches: desktop,
    addEventListener() {},
    removeEventListener() {},
  }))
  await showPrototype()
  expect(container.querySelector('h1')?.textContent).toBe('MOON WALKER')
  expect(container.textContent).toContain('手動で指定した日時・地点の検証用の空です')
  expect(mocks.create).toHaveBeenCalledTimes(1)
  expect(mocks.geolocation.mock.results[0].value.requestLocation).not.toHaveBeenCalled()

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
  const enhanced = {
    brightness: 2.5, maxSize: 6, minimumSize: 1.80, glow: 1.3, distribution: 0.30,
    colorStrength: 0.69, haloStrength: 0.30, haloWidth: 0.85, colorEnabled: true,
  }
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(enhanced)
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
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({ ...settings, minimumSize: 1.8, colorEnabled: false })

  const reset = [...container.querySelectorAll('button')].find(button => button.textContent === '描画設定をリセット')!
  await act(async () => reset.click())
  expect(mocks.setAppearance).toHaveBeenLastCalledWith(enhanced)
  expect(container.querySelector<HTMLInputElement>('#sky-dome-maxSize')?.valueAsNumber).toBe(6)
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
  expect(container.querySelector('.sky-dome-panorama-status[role="status"]')?.textContent).toContain('天の川の画像を読み込めませんでした')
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
  expect([preset.value, limit.value, minimum.valueAsNumber]).toEqual(['enhanced', '8', 1.8])
  expect(container.textContent).toContain('肉眼で見える星空より微光星を強調')

  async function select(input: HTMLSelectElement, value: string) {
    await act(async () => {
      input.value = value
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  await select(preset, 'natural')
  expect(limit.value).toBe('6')
  expect(mocks.setAppearance).toHaveBeenLastCalledWith({
    brightness: 1.2, maxSize: 4.4, minimumSize: 0, glow: 0.7, distribution: 0.39,
    colorStrength: 0.65, haloStrength: 0.45, haloWidth: 0.85, colorEnabled: true,
  })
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

it('runs full smartphone calibration -> experience mode flow with date/time controls, trial constellations & ocean, viewing notice, mode switch, and byte-for-byte localStorage isolation', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-30T03:00:00Z')) // daytime JST
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false })
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})

  // Seed normal v3 observation data: 30 LP earned, 0 unlocked constellations, mountain landscape selected.
  localStorage.removeItem(COLLECTION_KEY)
  const seeded = Array.from({ length: 3 }, (_, index) => {
    const d = new Date(2026, 0, index + 1, 12)
    return {
      date: localDate(d),
      observedAt: localObservationTime(d),
      fraction: 0.5,
      phaseDegrees: 90,
      points: OBSERVATION_POINTS as typeof OBSERVATION_POINTS,
    }
  })
  await restoreCollection({ ...EMPTY_COLLECTION, observations: seeded }, null)
  const beforeRaw = localStorage.getItem(COLLECTION_KEY)!
  expect(beforeRaw).not.toBeNull()

  const location = { latitude: 35.68, longitude: 139.76, accuracy: 5, timestamp: Date.now() }
  const requestLocation = vi.fn()
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation })
  window.history.replaceState(null, '', '/calibration')
  await showPrototype()

  const sendOrientation = () => window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), {
    alpha: 270, beta: 90, gamma: 0, absolute: true,
  }))
  await act(async () => sendOrientation())

  // Choose Experience Mode after calibration completes.
  const modeChoices = [...container.querySelectorAll<HTMLButtonElement>('.mw-calibration-mode-choices button')]
  expect(modeChoices).toHaveLength(2)
  expect(modeChoices[1].textContent).toContain('体験モード')
  await act(async () => modeChoices[1].click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/experience')
  expect(requestLocation).not.toHaveBeenCalled()
  expect(getCollectionWriteMode()).toBe('experience')

  // Calibrated smartphone stays in Sensor Mode once orientation arrives.
  await act(async () => sendOrientation())
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }))
  expect(container.querySelector('.lunar-hud-label')?.textContent).toBe('EXPERIENCE MODE')
  expect(container.querySelector('.lunar-hud-clock .lunar-hud-label')?.textContent).toBe('体験モード')
  expect(container.querySelector('.lunar-hud-sample-site')).toBeNull() // Reused real location!
  expect(container.querySelector('main')?.getAttribute('data-sky-mode')).toBe('experience')

  // All 12 constellations ON by default, initial landscape is mountain, no prototype debug tools.
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true,
      selected: CONSTELLATION_IDS,
      artEnabled: true,
      artSelected: CONSTELLATION_IDS,
      artUnlocked: CONSTELLATION_IDS,
    }),
    expect.any(Function),
  )
  expect(mocks.setLandscape).toHaveBeenLastCalledWith(DEFAULT_LANDSCAPE, 'mountain')
  expect(container.querySelector('#sky-dome-constellations')).toBeNull()
  expect(container.querySelector('#sky-dome-discovery-debug')).toBeNull()
  expect(container.querySelector('#sky-dome-preview-viewing')).toBeNull()

  const createCount = mocks.create.mock.calls.length

  // Open Date/Time controls and adjust date, time, ±12h slider crossing midnight, Now, Recommended.
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="体験日時を設定"]')!.click())
  const dateInput = container.querySelector<HTMLInputElement>('#experience-date')!
  const timeInput = container.querySelector<HTMLInputElement>('#experience-time')!
  const slider = container.querySelector<HTMLInputElement>('#experience-time-slider')!
  const initialDateText = container.querySelector('[data-testid="experience-current-datetime"]')?.textContent

  const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setInput.call(dateInput, '2026-12-20')
    dateInput.dispatchEvent(new Event('change', { bubbles: true }))
    setInput.call(timeInput, '22:30')
    timeInput.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(container.querySelector('[data-testid="experience-current-datetime"]')?.textContent).toContain('2026/12/20 22:30')

  // Scrub +180 min across midnight -> 2026/12/21 01:30 without recreating WebGL or losing Sensor Mode.
  await act(async () => {
    setInput.call(slider, '180')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(container.querySelector('[data-testid="experience-current-datetime"]')?.textContent).toContain('2026/12/21 01:30')
  expect(mocks.create).toHaveBeenCalledTimes(createCount)
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }))

  // Reset to Now and back to Recommended sky.
  const timeButtons = [...container.querySelectorAll<HTMLButtonElement>('.experience-time-actions button')]
  await act(async () => timeButtons.find(b => b.textContent === '現在日時に戻す')!.click())
  await act(async () => timeButtons.find(b => b.textContent === 'おすすめの星空に戻す')!.click())
  expect(container.querySelector('[data-testid="experience-current-datetime"]')?.textContent).toBe(initialDateText)
  expect(mocks.create).toHaveBeenCalledTimes(createCount)

  // Capture Moon -> Viewing Mode -> shows LP notice instead of observation registration button.
  const publishDiscovery = mocks.create.mock.lastCall![5]
  await act(async () => {
    publishDiscovery({ ...INITIAL_MOON_DISCOVERY, phase: 'ACQUIRING', reason: null })
    publishDiscovery({ ...INITIAL_MOON_DISCOVERY, phase: 'FOUND', reason: null, finds: 1 })
  })
  await act(async () => vi.advanceTimersByTime(DISCOVERY_TOTAL_MS))
  expect(container.querySelector('main')?.getAttribute('data-presentation')).toBe('VIEWING')
  expect(container.querySelector('.experience-viewing-notice')?.textContent).toBe('通常の観測モードでは、月を観測してLunar Pointsを獲得できます。')
  expect(container.querySelector('.lunar-registration')).toBeNull()

  // Changing date/time while in Viewing Mode safely cancels capture so user can re-find the Moon.
  await act(async () => {
    setInput.call(slider, '120')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(container.querySelector('main')?.getAttribute('data-presentation')).toBe('IDLE')
  expect(mocks.create).toHaveBeenCalledTimes(createCount)

  // Open Constellation trial dialog -> no 観測記録 tab, no unlock button, toggle Orion off in memory.
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="星座コレクション"]')!.click())
  await act(async () => vi.dynamicImportSettled())
  await act(async () => vi.dynamicImportSettled())
  const dialogTabs = [...container.querySelectorAll<HTMLButtonElement>('.lunar-section-tabs button')].map(b => b.textContent)
  expect(dialogTabs).toEqual(['風景', '星座'])
  expect(container.querySelector('.constellation-unlock-btn')).toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('#constellation-tab-冬')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="orion"] .constellation-toggle-btn')!.click())
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: true,
      selected: expect.not.arrayContaining(['orion']),
    }),
    expect.any(Function),
  )

  // Switch to Landscape tab and select Ocean strictly in memory (no LP cost / confirmation).
  await act(async () => container.querySelector<HTMLButtonElement>('.lunar-section-tabs button')!.click())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('LANDSCAPE COLLECTION')
  expect(container.querySelector('.lunar-confirm')).toBeNull()
  const oceanSelect = container.querySelector<HTMLButtonElement>('[data-landscape="ocean"] button')!
  await act(async () => oceanSelect.click())
  expect(mocks.setLandscape).toHaveBeenLastCalledWith(DEFAULT_LANDSCAPE, 'ocean')
  await act(async () => container.querySelector<HTMLButtonElement>('.lunar-collection-header button')!.click())

  // Return to Normal Observation Mode -> discards all experience state, restores mountain & 0 unlocked constellations,
  // and leaves localStorage byte-for-byte identical!
  const returnToObs = [...container.querySelectorAll<HTMLButtonElement>('.observation-actions button')]
    .find(b => b.textContent === '通常観測')!
  await act(async () => returnToObs.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/ar')
  expect(getCollectionWriteMode()).toBe('observation')
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(beforeRaw)
  expect(mocks.setLandscape).toHaveBeenLastCalledWith(DEFAULT_LANDSCAPE, 'mountain')
  expect(mocks.setConstellationLines).toHaveBeenLastCalledWith(
    expect.objectContaining({
      enabled: false, selected: [], artEnabled: false, artSelected: [], artUnlocked: [],
    }),
    expect.any(Function),
  )
  localStorage.removeItem(COLLECTION_KEY)
})

it('lets PC users launch Experience Mode in Drag Mode from DesktopGuide with Tokyo sample location fallback and return to DesktopGuide', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  // Emulate PC viewport (>= 768px) and geolocation denied.
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    media: '(min-width: 768px)',
    matches: true,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })))
  const requestLocation = vi.fn()
  mocks.geolocation.mockReturnValue({
    state: { status: 'error', message: '位置情報が拒否されました。' },
    requestLocation,
  })
  window.history.replaceState(null, '', '/')
  await showPrototype()

  // DesktopGuide shows QR guide for the current URL, smartphone link first, AND 「PCで体験する」 button.
  expect(container.textContent).toContain('月を探しにいこう')
  expect(container.querySelector('svg.desktop-guide-qr')?.getAttribute('data-qr-url')).toBe(window.location.href)
  expect(container.querySelector('a')?.getAttribute('href')).toBe(window.location.href)
  const pcButton = container.querySelector<HTMLButtonElement>('.desktop-guide-experience-btn')!
  expect(pcButton.textContent).toBe('PCで体験する')

  await act(async () => pcButton.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/experience')
  expect(requestLocation).not.toHaveBeenCalled()
  // Starts immediately in Drag Mode with discovery enabled, Tokyo sample site shown on HUD,
  // and MUST NOT render the smartphone sensor/drag switcher on PC.
  expect(mocks.create).toHaveBeenCalledTimes(1)
  expect(mocks.setSensorSettings).not.toHaveBeenCalledWith(expect.objectContaining({ enabled: true }))
  expect(mocks.setDiscoveryContext).toHaveBeenLastCalledWith(expect.any(String), true, false)
  expect(container.querySelector('.experience-view-control')).toBeNull()
  expect(container.querySelector('#lunar-hud')?.hasAttribute('hidden')).toBe(false)
  expect(container.textContent).toContain('EXPERIENCE MODE')
  expect(container.textContent).toContain('DRAG MODE')
  expect(container.textContent).toContain('東京（サンプル地点）')
  expect(container.textContent).toContain('ドラッグで見渡す')

  // Simulate non-blocking constellation asset failure in Experience Mode.
  const onConstellationError = mocks.setConstellationLines.mock.lastCall![1] as () => void
  await act(async () => onConstellationError())
  expect(container.querySelector('[aria-label="星座の表示"]')?.textContent).toContain('月の観測はそのまま続けられます')
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="星座の表示"] button')!.click())
  expect(mocks.retryConstellations).toHaveBeenCalledOnce()

  // Returning to Observation Mode on PC navigates to /ar which displays DesktopGuide QR screen.
  const returnToObs = [...container.querySelectorAll<HTMLButtonElement>('.observation-actions button')]
    .find(b => b.textContent === '通常観測')!
  await act(async () => returnToObs.click())
  expect(window.location.pathname).toBe('/ar')
  expect(container.textContent).toContain('月を探しにいこう')
  expect(container.querySelector('svg.desktop-guide-qr')?.getAttribute('data-qr-url')).toBe(window.location.href)
  expect(container.querySelector('.desktop-guide-experience-btn')).not.toBeNull()
  expect(getCollectionWriteMode()).toBe('observation')
})

it('shows below-horizon guidance in observation mode, preserves sensor or drag mode on transition to experience, supports direct switching, and keeps data isolated', async () => {
  vi.useFakeTimers()
  // 2026-01-28 08:30 JST: Moon is below the horizon in Tokyo (altitude < 0).
  vi.setSystemTime(new Date('2026-01-27T23:30:00Z'))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('DeviceOrientationEvent', class extends Event {})

  localStorage.removeItem(COLLECTION_KEY)
  await restoreCollection({
    ...EMPTY_COLLECTION,
    observations: [{
      date: '2026-01-01',
      observedAt: '2026-01-01T21:00:00.000+09:00',
      fraction: 0.6,
      phaseDegrees: 100,
      points: OBSERVATION_POINTS,
    }],
  }, null)
  const beforeRaw = localStorage.getItem(COLLECTION_KEY)!

  const location = { latitude: 35.68, longitude: 139.76, accuracy: 5, timestamp: Date.now() }
  const declination = getMagneticDeclination(location, new Date()).magneticDeclination!
  const requestLocation = vi.fn()
  mocks.geolocation.mockReturnValue({ state: { status: 'success', location }, requestLocation })
  window.history.replaceState(null, '', '/calibration')
  await showPrototype()

  const sendOrientation = () => window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), {
    alpha: 270, beta: 90, gamma: 0, absolute: true,
  }))
  await act(async () => sendOrientation())
  await act(async () => container.querySelector<HTMLButtonElement>('.mw-calibration-mode-choices button')!.click())
  await act(async () => vi.dynamicImportSettled())
  await act(async () => sendOrientation())
  expect(window.location.pathname).toBe('/ar')

  // Below-horizon card appears with exact copy and 2 action buttons.
  const belowCard = container.querySelector('.observation-below-horizon')!
  expect(belowCard).not.toBeNull()
  expect(belowCard.textContent).toContain('現在、月は地平線の下にあります')
  expect(belowCard.textContent).toContain('月が見える日時の星空を体験できます。')
  const belowButtons = [...belowCard.querySelectorAll<HTMLButtonElement>('button')]
  expect(belowButtons.map(b => b.textContent?.trim())).toEqual(['体験モードで月を探す', '現在の星空を観賞する'])

  // 1) Choosing 「現在の星空を観賞する」 dismisses the card and keeps normal observation time on /ar.
  const obsMoonBefore = mocks.setMoon.mock.lastCall![0]
  expect(obsMoonBefore.altitude).toBeLessThan(0)
  await act(async () => belowButtons[1].click())
  expect(window.location.pathname).toBe('/ar')
  expect(container.querySelector('.observation-below-horizon')).toBeNull()
  expect(mocks.setMoon.mock.lastCall![0].altitude).toBeLessThan(0)

  // 2) Re-enter /ar via mode round-trip or Settings -> Experience preserves Sensor Mode & calibration!
  const settings = container.querySelector<HTMLDetailsElement>('.observation-panel')!
  await act(async () => settings.querySelector('summary')!.click())
  await act(async () => settings.querySelector<HTMLButtonElement>('.observation-mode-switch')!.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/experience')
  expect(requestLocation).not.toHaveBeenCalled()
  await act(async () => sendOrientation())

  // Sensor Mode & exact declination-corrected northCorrection are preserved!
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({
    enabled: true, northCorrection: -declination, absoluteCalibration: true,
  }))
  expect(mocks.setMoon.mock.lastCall![0].altitude).toBeGreaterThanOrEqual(15)

  // Direct smartphone switcher is visible and shows Sensor active + short Japanese difference.
  const switcher = container.querySelector('.experience-view-control')!
  expect(switcher).not.toBeNull()
  expect(switcher.textContent).toContain('センサー：空に向けて見渡す')
  expect(switcher.textContent).toContain('ドラッグ：なぞって見渡す')
  const sensorBtn = switcher.querySelector<HTMLButtonElement>('[data-control-mode="sensor"]')!
  const dragBtn = switcher.querySelector<HTMLButtonElement>('[data-control-mode="drag"]')!
  expect(sensorBtn.getAttribute('aria-pressed')).toBe('true')
  expect(dragBtn.getAttribute('aria-pressed')).toBe('false')

  // Changing date/time maintains Sensor Mode.
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="体験日時を設定"]')!.click())
  const slider = container.querySelector<HTMLInputElement>('#experience-time-slider')!
  const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setInput.call(slider, '120')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => container.querySelector<HTMLButtonElement>('.experience-time-header button')!.click())
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }))

  // Direct toggle to Drag Mode and back to Sensor Mode without opening Settings.
  await act(async () => container.querySelector<HTMLButtonElement>('[data-control-mode="drag"]')!.click())
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }))
  expect(container.querySelector('[data-control-mode="drag"]')?.getAttribute('aria-pressed')).toBe('true')

  await act(async () => container.querySelector<HTMLButtonElement>('[data-control-mode="sensor"]')!.click())
  await act(async () => sendOrientation())
  expect(mocks.setSensorSettings).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }))

  // 3) Return to /ar, switch to Drag Mode in Observation, then tap 「体験モードで月を探す」 -> preserves Drag Mode!
  const returnToObs = [...container.querySelectorAll<HTMLButtonElement>('.observation-actions button')]
    .find(b => b.textContent === '通常観測')!
  await act(async () => returnToObs.click())
  await act(async () => vi.dynamicImportSettled())
  await act(async () => sendOrientation())
  expect(window.location.pathname).toBe('/ar')

  const obsSettings = container.querySelector<HTMLDetailsElement>('.observation-panel')!
  await act(async () => obsSettings.querySelector('summary')!.click())
  const opSelect = obsSettings.querySelectorAll('select')[0]
  await act(async () => {
    opSelect.value = 'drag'
    opSelect.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => obsSettings.querySelector('summary')!.click())
  expect(container.querySelector('.observation-below-horizon')).not.toBeNull()

  mocks.setSensorSettings.mockClear()
  await act(async () => container.querySelector<HTMLButtonElement>('.observation-below-horizon-primary')!.click())
  await act(async () => vi.dynamicImportSettled())
  expect(window.location.pathname).toBe('/experience')
  expect(mocks.setSensorSettings).not.toHaveBeenCalledWith(expect.objectContaining({ enabled: true }))
  expect(container.querySelector('[data-control-mode="drag"]')?.getAttribute('aria-pressed')).toBe('true')

  // Observation data remains byte-for-byte untouched throughout.
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(beforeRaw)
  localStorage.removeItem(COLLECTION_KEY)
})
