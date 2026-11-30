import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { MoonPhase } from 'astronomy-engine'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import type { GeolocationAccess } from '../../../features/geolocation/types'
import { isObservationLocation } from '../../../features/geolocation/geolocation'
import { holdOrientationDuringTransition } from '../../../features/device-orientation/orientationTransitionBridge'
import { createSkyDome, INITIAL_FOV, INITIAL_PITCH, MAX_FOV, MIN_FOV, MIN_MOON_FOV } from './createSkyDome'
import type { SkyDomeReadout } from './createSkyDome'
import { DEFAULT_LANDSCAPE } from './skyLandscape'
import { SkyLandscapeControls } from './SkyLandscapeControls'
import { DEFAULT_ATMOSPHERE_SETTINGS } from './skyAtmosphere'
import { SkyAtmosphereControls } from './SkyAtmosphereControls'
import { DEFAULT_PANORAMA_SETTINGS } from './skyPanorama'
import type { PanoramaResolution, PanoramaStatus } from './skyPanorama'
import type { CatalogStatus, MagnitudeLimit } from './starCatalog'
import { CONSTELLATION_IDS } from './constellationCatalog'
import { ConstellationControls } from './ConstellationControls'
import type { ExperienceConstellationState } from './ConstellationCollection'
import { DEFAULT_CONSTELLATION_SETTINGS } from './constellationSettings'
import type { ConstellationSettings } from './constellationSettings'
import { CATALOG_SKY_PRESETS, DEFAULT_STAR_APPEARANCE, ENHANCED_STAR_APPEARANCE } from './starMaterial'
import type { CatalogSkyStyle, StarAppearance } from './starMaterial'
import { SkyMoonControls } from './SkyMoonControls'
import { DEFAULT_MOON_LIGHTING, ENHANCED_MOON_LIGHTING } from './moonLighting'
import { DEFAULT_MOON_APPEARANCE, observeMoon } from './moonObservation'
import { SkyObservationControls } from './SkyObservationControls'
import { subscribeVisibleTicks, useSkyObservation } from './useSkyObservation'
import { useSkySensor } from './useSkySensor'
import type { MoonTextureStatus } from './skyMoon'
import { ACTUAL_MOON_RENDER_SCALE, moonSizeFactor } from './skyMoon'
import { LunarHud } from './LunarHud'
import { ObservationSettings } from './ObservationUi'
import { ExperienceTimeControls } from './ExperienceTimeControls'
import { formatExperienceDateTime } from './experienceTime'
import { findRecommendedExperienceDate } from './experienceRecommendations'
import { EXPERIENCE_SAMPLE_LOCATION } from './skyMode'
import type { SkyMode, ViewControlMode } from './skyMode'
import { discoveryReasons, INITIAL_MOON_DISCOVERY, moonDiscoveryProgress } from './moonDiscovery'
import type { DiscoveryPhase, MoonDiscovery } from './moonDiscovery'
import { DISCOVERY_APPROACH_START_MS, DISCOVERY_FADE_MS, DISCOVERY_TOTAL_MS, INITIAL_MOON_PRESENTATION,
  updateMoonPresentation, viewingMoonMagnification } from './moonPresentation'
import { ObservationStampControl } from './ObservationStampControl'
import { LazyLunarCollectionDialog } from './CollectionDialogLoader'
import type { CollectionSection } from './LunarCollection'
import { addObservation, EMPTY_CONSTELLATIONS, localDate, localObservationTime, OBSERVATION_POINTS, readCollection,
  setCollectionWriteMode, subscribeCollection } from './lunarCollectionStore'
import type { LunarRecord } from './lunarCollectionStore'
import { DEFAULT_LANDSCAPE_ID } from './landscapeDefinitions'
import type { LandscapeId } from './landscapeDefinitions'
import type { MoonAppearance, MoonObservation } from './moonObservation'
import './SkyDomePage.css'

const appearanceControls = [
  { key: 'brightness', label: '恒星点群の明るさ', min: 0.4, max: 2.6, step: 0.1, digits: 1, unit: '倍' },
  { key: 'maxSize', label: '星の最大サイズ', min: 2.8, max: 6, step: 0.1, digits: 1, unit: ' px' },
  { key: 'glow', label: '発光の強さ', min: 0, max: 1.8, step: 0.1, digits: 1, unit: '' },
  { key: 'distribution', label: '描画輝度の指数', min: 0.25, max: 0.75, step: 0.01, digits: 2, unit: '' },
  { key: 'colorStrength', label: '恒星色の強さ', min: 0, max: 1, step: 0.01, digits: 2, unit: '' },
  { key: 'haloStrength', label: 'ハローの強さ', min: 0, max: 1.25, step: 0.05, digits: 2, unit: '' },
  { key: 'haloWidth', label: 'ハローの広がり', min: 0, max: 1.5, step: 0.05, digits: 2, unit: '' },
] as const

const panoramaControls = [
  { key: 'brightness', label: 'テクスチャの明るさ', min: 0.15, max: 2 },
  { key: 'contrast', label: 'テクスチャのコントラスト', min: 0.7, max: 1.5 },
] as const

const panoramaResolutions = [
  { width: 1024, label: '1024 × 512（軽量）' },
  { width: 2048, label: '2048 × 1024（標準候補）' },
  { width: 4096, label: '4096 × 2048（高画質候補）' },
] as const

const panoramaMessages = {
  hidden: '',
  loading: '天の川の画像を読み込み中です。',
  ready: '',
  failed: '画像を読み込めなかったため、恒星点群を表示しています。',
  unsupported: 'この解像度に対応していないため、恒星点群を表示しています。',
} satisfies Record<PanoramaStatus, string>

const comparisons = {
  A: 'A · 従来のESO写真と仮恒星',
  B: 'B · 実恒星Pointsのみ',
  C: 'C · 赤道座標の天の川背景のみ',
  D: 'D · 実恒星Pointsと天の川背景',
} as const
type Comparison = keyof typeof comparisons
const INITIAL_COMPARISON: Comparison = 'D'
const INITIAL_CATALOG_STYLE = CATALOG_SKY_PRESETS.enhanced.style
const INITIAL_STAR_APPEARANCE: StarAppearance = {
  ...ENHANCED_STAR_APPEARANCE,
  distribution: DEFAULT_STAR_APPEARANCE.distribution,
  minimumSize: DEFAULT_STAR_APPEARANCE.minimumSize,
}

function writeText(element: HTMLElement | null, value: string) {
  if (element && element.textContent !== value) element.textContent = value
}

function degrees(value: number) {
  return `${Math.round(value)}°`
}

function angleText(value: number | null) {
  return value == null ? '—' : `${value.toFixed(1)}°`
}

function productionMoonSizing(moonScale: number): Pick<MoonAppearance, 'size' | 'magnification'> {
  return moonScale > 1
    ? { size: 'enhanced', magnification: ACTUAL_MOON_RENDER_SCALE * moonScale }
    : { size: 'actual', magnification: DEFAULT_MOON_APPEARANCE.magnification }
}

export default function SkyDomePage({
  navigate,
  location,
  production = false,
  skyMode = 'observation',
  isDesktop = false,
  initialControlMode = null,
  onControlModeChange,
}: {
  navigate: Navigate
  location: GeolocationAccess
  production?: boolean
  skyMode?: SkyMode
  isDesktop?: boolean
  initialControlMode?: ViewControlMode | null
  onControlModeChange?: (mode: ViewControlMode) => void
}) {
  const experience = production && skyMode === 'experience'
  const effectiveSkyMode: SkyMode = experience ? 'experience' : 'observation'
  const surface = useRef<HTMLDivElement>(null)
  const settingsPanel = useRef<HTMLDetailsElement>(null)
  const view = useRef<ReturnType<typeof createSkyDome>>(null)
  const fps = useRef<HTMLElement>(null)
  const p95 = useRef<HTMLElement>(null)
  const points = useRef<HTMLElement>(null)
  const rotation = useRef<HTMLElement>(null)
  const sensorAngles = useRef<HTMLElement>(null)
  const appliedNorth = useRef<HTMLElement>(null)
  const sensorAccuracy = useRef<HTMLElement>(null)
  const moonOffset = useRef<HTMLElement>(null)
  const discoveryOffset = useRef<HTMLElement>(null)
  const discoveryElapsed = useRef<HTMLElement>(null)
  const discoveryPercent = useRef<HTMLElement>(null)
  const discoveryEligibility = useRef<HTMLElement>(null)
  const discoveryCount = useRef<HTMLElement>(null)
  const progressArc = useRef<SVGCircleElement>(null)
  const discoveryState = useRef<MoonDiscovery>(INITIAL_MOON_DISCOVERY)
  const limbAngle = useRef<HTMLElement>(null)
  const hudFrame = useRef<SkyDomeReadout | null>(null)
  const updateHud = useRef<((readout: SkyDomeReadout) => void) | null>(null)
  const subscribeHud = useCallback((listener: (readout: SkyDomeReadout) => void) => {
    updateHud.current = listener
    if (hudFrame.current) listener(hudFrame.current)
    return () => { updateHud.current = null }
  }, [])
  const fovLabel = useRef<HTMLOutputElement>(null)
  const fovInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<'unsupported' | 'lost' | null>(null)
  const [hudVisible, setHudVisible] = useState(true)
  const [phase, setPhase] = useState<DiscoveryPhase>('SEARCHING')
  const [preview, setPreview] = useState<'auto' | 'SEARCHING' | 'FOUND'>('auto')
  const [presentation, dispatchPresentation] = useReducer(updateMoonPresentation, INITIAL_MOON_PRESENTATION)
  const [appearance, setAppearance] = useState(INITIAL_STAR_APPEARANCE)
  const [panorama, setPanorama] = useState(DEFAULT_PANORAMA_SETTINGS)
  const [comparison, setComparison] = useState<Comparison>(INITIAL_COMPARISON)
  const [catalogStyle, setCatalogStyle] = useState<CatalogSkyStyle>(INITIAL_CATALOG_STYLE)
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>('idle')
  const [constellations, setConstellations] = useState(DEFAULT_CONSTELLATION_SETTINGS)
  const [constellationDebugOverride, setConstellationDebugOverride] = useState(false)
  const [constellationsFailed, setConstellationsFailed] = useState(false)
  const [atmosphere, setAtmosphere] = useState(DEFAULT_ATMOSPHERE_SETTINGS)
  const [landscape, setLandscape] = useState(DEFAULT_LANDSCAPE)
  const [panoramaStatus, setPanoramaStatus] = useState<PanoramaStatus>('hidden')
  const [maxTextureSize, setMaxTextureSize] = useState<number | null>(null)
  const observationState = useSkyObservation(location, production ? 'live' : 'manual')
  const [moonAppearance, setMoonAppearance] = useState(() => production
    ? {
      ...DEFAULT_MOON_APPEARANCE,
      ...productionMoonSizing(CATALOG_SKY_PRESETS.enhanced.moonScale),
      lighting: ENHANCED_MOON_LIGHTING,
    }
    : DEFAULT_MOON_APPEARANCE)
  const [moonStatus, setMoonStatus] = useState<MoonTextureStatus>('hidden')
  const [collection, setCollection] = useState(readCollection)
  const [experienceConstellations, setExperienceConstellations] = useState<ExperienceConstellationState>(() => ({
    enabled: true,
    artEnabled: true,
    visible: [...CONSTELLATION_IDS],
  }))
  const [experienceLandscapeId, setExperienceLandscapeId] = useState<LandscapeId>(DEFAULT_LANDSCAPE_ID)
  const [timePanelOpen, setTimePanelOpen] = useState(false)
  const [belowHorizonDismissed, setBelowHorizonDismissed] = useState(false)
  const [sensorFallbackDismissed, setSensorFallbackDismissed] = useState(false)
  const [experienceReferenceTime] = useState(() => new Date())
  const validRealLocation = location.state.status === 'success' && isObservationLocation(location.state.location)
    ? location.state.location : null
  const experienceSite = useMemo(() => validRealLocation
    ? {
      latitude: validRealLocation.latitude,
      longitude: validRealLocation.longitude,
      altitudeMeters: validRealLocation.altitude ?? 0,
    }
    : {
      latitude: EXPERIENCE_SAMPLE_LOCATION.latitude,
      longitude: EXPERIENCE_SAMPLE_LOCATION.longitude,
      altitudeMeters: EXPERIENCE_SAMPLE_LOCATION.altitude,
    }, [validRealLocation])
  const sampleLocationLabel = experience && !validRealLocation ? EXPERIENCE_SAMPLE_LOCATION.label : null
  const recommendedSky = useMemo(
    () => experience ? findRecommendedExperienceDate(experienceSite, experienceReferenceTime) : null,
    [experience, experienceSite, experienceReferenceTime],
  )
  const [experienceAnchorDate, setExperienceAnchorDate] = useState<Date | null>(null)
  const [experienceSliderOffset, setExperienceSliderOffset] = useState(0)
  const baseExperienceDate = experienceAnchorDate ?? recommendedSky?.date ?? experienceReferenceTime
  const experienceDate = useMemo(
    () => new Date(baseExperienceDate.getTime() + experienceSliderOffset * 60_000),
    [baseExperienceDate, experienceSliderOffset],
  )
  const experienceMoonObservation = useMemo(() => experience ? observeMoon({
    date: experienceDate,
    latitude: experienceSite.latitude,
    longitude: experienceSite.longitude,
    altitudeMeters: experienceSite.altitudeMeters,
  }) : null, [experience, experienceDate, experienceSite])

  useLayoutEffect(() => {
    setCollectionWriteMode(effectiveSkyMode)
    return () => setCollectionWriteMode('observation')
  }, [effectiveSkyMode])

  const landscapeId = experience
    ? experienceLandscapeId
    : (collection.collection?.landscapes.selected ?? DEFAULT_LANDSCAPE_ID)
  const constellationProgress = collection.collection?.constellations ?? EMPTY_CONSTELLATIONS
  const [collectionSection, setCollectionSection] = useState<CollectionSection | null>(null)
  const [today, setToday] = useState(() => localDate(new Date()))
  const [capture, setCapture] = useState<{ scope: string; record: LunarRecord } | null>(null)
  const activeRecord = useRef<LunarRecord | null>(null)
  const refreshCollection = useCallback(() => setCollection(readCollection()), [])
  const moonObservation = experience ? experienceMoonObservation : (observationState.sample?.observation ?? null)
  const viewing = presentation.phase === 'VIEWING'
  const animating = presentation.phase === 'DISCOVERY_ANIMATION'
  const viewingTarget = viewingMoonMagnification(moonSizeFactor(moonAppearance))
  const viewingMagnification = presentation.magnification ?? viewingTarget
  const usesCatalog = comparison === 'B' || comparison === 'D'
  const { magnitude, distribution, minimumSize } = catalogStyle
  const starAppearance = useMemo(
    () => usesCatalog ? { ...appearance, distribution, minimumSize } : appearance,
    [appearance, usesCatalog, distribution, minimumSize],
  )
  const selectedPreset = Object.entries(CATALOG_SKY_PRESETS).find(([, preset]) =>
    preset.style.magnitude === magnitude && Object.entries(preset.appearance)
      .every(([key, value]) => starAppearance[key as keyof StarAppearance] === value))?.[0] ?? ''
  const enhancedAppearance = distribution < DEFAULT_STAR_APPEARANCE.distribution || minimumSize > 0
  const sensor = useSkySensor(view, production, experience, initialControlMode, isDesktop)
  const { mode, manualSite, location: observerLocation } = observationState
  // The live celestial clock changes every ten seconds. Only the selected site
  // (or an explicit manual/experience date) identifies a new observation.
  const discoveryContext = JSON.stringify(experience
    ? ['experience', experienceSite.latitude, experienceSite.longitude, experienceDate.getTime()]
    : mode === 'manual'
      ? [mode, manualSite.latitude, manualSite.longitude, manualSite.utc]
      : [mode, observerLocation?.latitude, observerLocation?.longitude, observerLocation?.altitude ?? 0])
  const sensorBlocked = ['unsupported', 'denied', 'unavailable', 'error'].includes(sensor.status)
  const experienceSensorFallback = experience && sensor.requested && sensorBlocked
  const effectiveSensorRequested = sensor.requested && !experienceSensorFallback
  const automatic = preview === 'auto'
  const discoveryEnabled = automatic && (!production || sensor.enabled || !effectiveSensorRequested)
  const captureScope = !experience && mode === 'live' && sensor.enabled && discoveryEnabled && !error && moonAppearance.visible
    && !moonAppearance.debug && moonObservation && moonObservation.altitude >= 0
    ? JSON.stringify([discoveryContext, sensor.correction, sensor.calibration.absoluteOrientation]) : null
  const startCapturePresentation = useEffectEvent((sensorCapture?: { context: string; moon: MoonObservation }) => {
    if ((!production && !hudVisible) || error || !discoveryEnabled || document.hidden) return
    if (presentation.phase === 'IDLE') {
      const now = new Date()
      const date = localDate(now)
      const sample = observationState.sample
      setToday(date)
      setCapture(captureScope && sample && localDate(sample.computedAt) === date
        && sensorCapture?.context === discoveryContext && sensorCapture.moon === sample.observation
        ? { scope: captureScope, record: { date, observedAt: localObservationTime(now),
          fraction: sample.observation.fraction, phaseDegrees: MoonPhase(sample.conditions.date), points: OBSERVATION_POINTS } }
        : null)
    }
    dispatchPresentation({ type: 'capture' })
  })
  const stopProductionSensor = useEffectEvent(() => {
    if (production) sensor.drag()
  })
  useEffect(() => {
    if (!surface.current) return
    view.current = createSkyDome(surface.current, readout => {
      writeText(fps.current, readout.fps?.toString() ?? '—')
      writeText(p95.current, readout.p95 == null ? '—' : `${readout.p95.toFixed(1)} ms`)
      writeText(points.current, readout.points.toLocaleString('ja-JP'))
      writeText(rotation.current, `${degrees(readout.yaw)} / ${degrees(readout.pitch)}`)
      writeText(sensorAngles.current, `${angleText(readout.azimuth)} / ${angleText(readout.altitude)} / ${angleText(readout.roll)}`)
      writeText(appliedNorth.current, angleText(readout.northCorrection))
      const accuracy = readout.compassAccuracy
      writeText(sensorAccuracy.current, accuracy == null || !Number.isFinite(accuracy) ? '端末報告なし'
        : accuracy < 0 ? '測定不可' : `±${accuracy.toFixed(0)}°${accuracy >= 20 ? '（精度低下）' : ''}`)
      writeText(moonOffset.current, angleText(readout.angleToMoon))
      writeText(discoveryOffset.current, angleText(readout.angleToMoon))
      hudFrame.current = readout
      updateHud.current?.(readout)
      writeText(limbAngle.current, readout.moonLimbAngle == null ? '—' : degrees(Math.round(readout.moonLimbAngle) % 360))
      const fov = String(readout.fov)
      if (fovInput.current && fovInput.current.value !== fov) fovInput.current.value = fov
      if (fovLabel.current && fovLabel.current.value !== degrees(readout.fov)) fovLabel.current.value = degrees(readout.fov)
    }, lost => {
      setError(lost ? 'lost' : null)
      if (lost) stopProductionSensor()
    }, setPanoramaStatus, setMoonStatus, (next, sensorCapture) => {
      const previous = discoveryState.current
      discoveryState.current = next
      if (previous.phase !== next.phase) {
        setPhase(next.phase)
        if (previous.phase === 'ACQUIRING' && next.phase === 'FOUND' && next.finds > previous.finds) startCapturePresentation(sensorCapture)
        if (previous.phase === 'FOUND') dispatchPresentation({ type: 'release' })
      }
      const percent = moonDiscoveryProgress(next)
      const dash = `${percent} 100`
      const arc = progressArc.current
      if (arc && arc.getAttribute('stroke-dasharray') !== dash) arc.setAttribute('stroke-dasharray', dash)
      writeText(discoveryElapsed.current, `${(next.elapsedMs / 1000).toFixed(2)} s`)
      writeText(discoveryPercent.current, `${percent}%`)
      writeText(discoveryEligibility.current, next.reason ? `無効 · ${discoveryReasons[next.reason]}` : '有効')
      writeText(discoveryCount.current, String(next.finds))
    }, true)
    if (view.current) setMaxTextureSize(view.current.maxTextureSize)
    else {
      setError('unsupported')
      stopProductionSensor()
    }
    return () => {
      view.current?.dispose()
      view.current = null
    }
  }, [production])
  const record = !experience && viewing && presentation.source === 'capture' && capture?.scope === captureScope
    && capture.record.date === today ? capture.record : null

  useLayoutEffect(() => {
    activeRecord.current = record
    return () => { activeRecord.current = null }
  }, [record])
  if (capture && (capture.scope !== captureScope || capture.record.date !== today || presentation.phase === 'IDLE')) {
    setCapture(null)
  }
  useEffect(() => subscribeVisibleTicks(1000, () => setToday(localDate(new Date()))), [])
  useEffect(() => subscribeCollection(refreshCollection), [refreshCollection])

  async function registerObservation(record: LunarRecord) {
    if (experience) throw new Error('体験モードでは観測記録を登録できません。')
    try {
      return await addObservation(record, () => activeRecord.current === record, effectiveSkyMode)
    } finally {
      refreshCollection()
    }
  }

  useEffect(() => {
    view.current?.setDiscoveryContext(discoveryContext, discoveryEnabled, viewing)
  }, [discoveryContext, discoveryEnabled, viewing])

  useEffect(() => {
    dispatchPresentation({ type: 'cancel' })
  }, [discoveryContext, error, moonAppearance.visible])

  useEffect(() => {
    dispatchPresentation({ type: 'interrupt' })
  }, [sensor.enabled])

  useEffect(() => {
    function interrupt() { dispatchPresentation({ type: 'interrupt' }) }
    function onVisibilityChange() { if (document.hidden) interrupt() }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', interrupt)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', interrupt)
    }
  }, [])

  useEffect(() => {
    if (!animating) return
    view.current?.setMoonMagnification(null)
    const animationCount = presentation.animationCount
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let approaching = false
    function finishApproachOnPreferenceChange() {
      if (approaching && reducedMotion?.matches && !document.hidden) view.current?.setMoonMagnification(viewingTarget)
    }
    reducedMotion?.addEventListener?.('change', finishApproachOnPreferenceChange)
    const approachTimer = window.setTimeout(() => {
      if (document.hidden || reducedMotion?.matches) return
      approaching = true
      view.current?.setMoonMagnification(viewingTarget, DISCOVERY_FADE_MS)
    }, DISCOVERY_APPROACH_START_MS)
    const timer = window.setTimeout(() => {
      dispatchPresentation(document.hidden ? { type: 'interrupt' } : { type: 'finish', animationCount })
    }, DISCOVERY_TOTAL_MS)
    return () => {
      window.clearTimeout(approachTimer)
      window.clearTimeout(timer)
      reducedMotion?.removeEventListener?.('change', finishApproachOnPreferenceChange)
    }
  }, [animating, presentation.animationCount, viewingTarget])

  useEffect(() => {
    view.current?.setAppearance(starAppearance)
  }, [starAppearance])

  useEffect(() => {
    view.current?.setPanorama(comparison === 'A' ? panorama : {
      ...panorama, source: 'equatorial', mode: comparison === 'B' ? 'points' : comparison === 'C' ? 'texture' : 'combined',
    })
  }, [comparison, panorama])

  useEffect(() => {
    view.current?.setCatalog(usesCatalog ? magnitude : null, setCatalogStatus)
  }, [usesCatalog, magnitude])

  const effectiveConstellations = useMemo<ConstellationSettings>(() => {
    if (experience) {
      const enabled = experienceConstellations.enabled && experienceConstellations.visible.length > 0
      return {
        ...DEFAULT_CONSTELLATION_SETTINGS,
        enabled,
        selected: experienceConstellations.visible,
        artEnabled: enabled && experienceConstellations.artEnabled,
        artSelected: experienceConstellations.visible,
        artUnlocked: [...CONSTELLATION_IDS],
      }
    }
    if (!production && constellationDebugOverride) return constellations
    const unlocked = constellationProgress.purchases.map(purchase => purchase.id)
    const unlockedSet = new Set<string>(unlocked)
    const visible = constellationProgress.visible.filter(id => unlockedSet.has(id))
    const enabled = constellationProgress.enabled && visible.length > 0
    const base = production ? DEFAULT_CONSTELLATION_SETTINGS : constellations
    return {
      ...base,
      enabled,
      selected: visible,
      artEnabled: enabled && constellationProgress.artEnabled,
      artSelected: visible,
      artUnlocked: unlocked,
    }
  }, [experience, experienceConstellations, production, constellationDebugOverride, constellations, constellationProgress])

  useEffect(() => {
    view.current?.setConstellationLines(effectiveConstellations, () => setConstellationsFailed(true))
  }, [effectiveConstellations])

  useEffect(() => {
    view.current?.setAtmosphere(atmosphere)
  }, [atmosphere])

  useEffect(() => {
    view.current?.setLandscape(landscape, landscapeId)
  }, [landscape, landscapeId])

  useEffect(() => {
    view.current?.setMoon(moonObservation, moonAppearance)
  }, [moonObservation, moonAppearance])

  useEffect(() => {
    if (!animating) view.current?.setMoonMagnification(viewing ? viewingMagnification : null)
  }, [animating, viewing, viewingMagnification])

  const showsPanorama = comparison !== 'B' && panorama.visible
  const waitingForSensor = production && effectiveSensorRequested && !sensor.enabled
  const hudAvailable = !error && !waitingForSensor
  const hudEnabled = hudVisible && hudAvailable
  const showHud = viewing ? presentation.showHud && hudAvailable : hudEnabled
  const hudPhase = preview === 'auto' ? phase : preview
  const observationStatus = error ? '星空を開けません'
    : waitingForSensor ? (sensorBlocked ? 'センサー利用不可' : 'センサー取得中')
      : viewing ? '観賞中'
        : animating || hudPhase === 'FOUND' ? '月を発見'
          : moonObservation && moonObservation.altitude < 0 ? '月は地平線の下'
            : hudPhase === 'ACQUIRING' ? '捕捉中' : '探索中'
  const showBelowHorizonGuide = production && !experience && !error && !waitingForSensor && !viewing
    && !belowHorizonDismissed && moonObservation !== null && moonObservation.altitude < 0
  const showViewControlBar = experience && sensor.canUseSensor && !error && !timePanelOpen && !viewing
  const sensorFallbackReason = experienceSensorFallback && !sensorFallbackDismissed
    ? (sensor.status === 'denied'
      ? '向きセンサーの利用が許可されなかったため、ドラッグ操作で続けます。'
      : sensor.status === 'unsupported'
        ? 'この端末では向きセンサーを使えないため、ドラッグ操作で表示しています。'
        : sensor.status === 'unavailable'
          ? '向きセンサーの値を取得できなかったため、ドラッグ操作に切り替えました。'
          : '向きセンサーを開始できなかったため、ドラッグ操作に切り替えました。')
    : ''

  function switchMode(target: SkyMode) {
    const currentControl: ViewControlMode = effectiveSensorRequested ? 'sensor' : 'drag'
    onControlModeChange?.(currentControl)
    if (currentControl === 'sensor' && !sensor.calibration.absoluteOrientation) {
      holdOrientationDuringTransition()
    }
    navigate(target === 'experience' ? '/experience' : '/ar')
  }

  function selectViewControl(mode: ViewControlMode) {
    setSensorFallbackDismissed(false)
    if (mode === 'sensor') sensor.start()
    else sensor.drag()
    onControlModeChange?.(mode)
  }

  useEffect(() => {
    view.current?.setHudGuidance(showHud && !viewing && hudPhase === 'SEARCHING')
    view.current?.setHudVisible?.(showHud)
  }, [showHud, viewing, hudPhase])

  function selectSkyPreset(key: string) {
    if (!Object.hasOwn(CATALOG_SKY_PRESETS, key)) return
    const preset = CATALOG_SKY_PRESETS[key as keyof typeof CATALOG_SKY_PRESETS]
    setAppearance(current => ({
      ...preset.appearance, distribution: current.distribution, minimumSize: current.minimumSize,
    }))
    setCatalogStyle(preset.style)
    if (production) {
      setMoonAppearance(current => ({
        ...current,
        ...productionMoonSizing(preset.moonScale),
        lighting: key === 'enhanced' ? ENHANCED_MOON_LIGHTING : DEFAULT_MOON_LIGHTING,
      }))
    }
  }

  function toggleHud() {
    if (viewing) dispatchPresentation({ type: 'toggle-hud' })
    else {
      if (!production && hudVisible) dispatchPresentation({ type: 'cancel' })
      setHudVisible(visible => !visible)
    }
  }

  function openCollection(section: CollectionSection) {
    if (settingsPanel.current) settingsPanel.current.open = false
    setTimePanelOpen(false)
    if (!experience) refreshCollection()
    setCollectionSection(experience && section === 'records' ? 'constellations' : section)
  }

  function toggleTimePanel() {
    if (settingsPanel.current) settingsPanel.current.open = false
    setTimePanelOpen(open => !open)
  }

  function returnToSearch() {
    setPreview('auto')
    if (!production) setHudVisible(true)
    dispatchPresentation({ type: 'cancel' })
  }

  function previewPresentation(phase: 'DISCOVERY_ANIMATION' | 'VIEWING') {
    setPreview('FOUND')
    setHudVisible(true)
    dispatchPresentation({ type: 'preview', phase })
    if (settingsPanel.current) settingsPanel.current.open = false
  }

  function exportDrawingSettings() {
    const json = JSON.stringify({
      comparison, starAppearance, catalogStyle, panorama, atmosphere,
      landscape: { id: landscapeId, ...landscape },
      moonAppearance, viewingMagnification, constellations: effectiveConstellations,
    }, null, 2)
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'moon-walker-drawing-settings.json'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const skyDescription = (
    <div>
      {production && <p>仮想の星空を表示しています。カメラ映像は使用していません。</p>}
      {experience ? (
        <p>{sampleLocationLabel ? `${sampleLocationLabel}と指定日時に基づく体験用の星空です。`
          : '現在地と指定日時に基づく体験用の星空です。'}</p>
      ) : observationState.mode === 'live'
        ? <p>{moonObservation ? '現在地と端末時刻に基づく天体配置です。'
          : '現在地の取得まで、参照用の固定天球を表示します。'}</p>
        : <p>手動で指定した日時・地点の検証用の空です。</p>}
      {production && !experience && <p>観測画面では現在地を端末内の天体計算に使います。緯度・経度は観測記録やバックアップに含まれません。</p>}
      {experience && <p>体験モードでは観測記録の登録やLunar Pointsの増減、解放状態の保存は行われません。</p>}
      {comparison === 'A' && <p>比較モード A の恒星と天の川には固定の配置を使用します。</p>}
      {landscape.terrain && <p>{production ? '風景と薄雲は仮想的な演出です。' : '表示中の風景は演出用です。実際の観測地点の地形は反映していません。'}</p>}
      {atmosphere.enabled && <p>大気は観賞用の表現です。実際の天候や昼夜は反映していません。</p>}
      {!error && (sensor.enabled || !production) && <p className="sky-dome-instruction">
        {sensor.enabled ? production ? 'スマートフォンを空に向け、矢印を目安に月を照準の中央へ。'
          : '端末を向けて星空を見渡す' : 'ドラッグして星空を見渡す'}
      </p>}
      {!error && panoramaStatus === 'ready' && (
        <p className="sky-dome-credit">
          <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noreferrer">ESO/S. Brunier</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          {comparison === 'A' ? ' · 色・サイズ調整済み' : ' · 赤道座標へ再投影、写真の恒星を抑制'}
        </p>
      )}
      {usesCatalog && (
        <>
          <p className="sky-dome-credit">
            <a href="https://github.com/astronexus/HYG-Database/tree/c7f7f883fe67/hyg/CURRENT" target="_blank" rel="noreferrer">HYG v4.1（David Nash / Astronexus）</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            {' · 等級で抽出、配信用に変換'}
          </p>
          <p className="sky-dome-credit">
            星座線 · <a href="https://github.com/Stellarium/stellarium/blob/daace2add6a1bf886e8ee1934f51e9c69f818d18/skycultures/modern/description.md" target="_blank" rel="noreferrer">Stellarium team（Modern）</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            {' · 12星座を抽出、HYG恒星IDに変換 · '}
            <a href="/sky-dome/constellation-lines-ATTRIBUTION.txt" target="_blank" rel="noreferrer">出典の詳細</a>
          </p>
          <p className="sky-dome-credit">
            星座イラスト · moon-walkerオリジナル線画シルエット
            {' · '}
            <a href="/sky-dome/constellations/ATTRIBUTION.txt" target="_blank" rel="noreferrer">素材・ライセンスの詳細</a>
          </p>
        </>
      )}
      {!error && moonStatus === 'ready' && moonAppearance.visible && (
        <p className="sky-dome-credit">
          <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">月面 · Solar System Scope（NASAデータ）</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          {' · WebP変換'}
        </p>
      )}
    </div>
  )

  const viewingScale = (
    <>
      <label htmlFor="sky-dome-viewing-scale">{presentation.source === 'preview' ? '観賞プレビューの月倍率' : '観賞用の月倍率'}</label>
      <output htmlFor="sky-dome-viewing-scale">実寸の{viewingMagnification.toFixed(1)}倍</output>
      <input id="sky-dome-viewing-scale" type="range" min={1} max={viewingTarget} step={0.1}
        value={viewingMagnification} aria-valuetext={`実寸の${viewingMagnification.toFixed(1)}倍`}
        onInput={event => dispatchPresentation({ type: 'magnify', value: event.currentTarget.valueAsNumber })} />
    </>
  )

  return (
    <main className={production ? 'sky-dome-page observation-page' : 'sky-dome-page'}
      data-sky-mode={effectiveSkyMode}
      data-control-bar={showViewControlBar}
      data-presentation={presentation.phase}
      aria-label={experience ? '体験モード 3D星空' : production ? '3D天体観測' : undefined}>
      <div ref={surface} className="sky-dome-surface" aria-hidden="true" />
      <LunarHud production={production} skyMode={effectiveSkyMode}
        experienceDate={experience ? experienceDate : null}
        sampleLocationLabel={sampleLocationLabel}
        productionStatus={observationStatus}
        visible={showHud} phase={hudPhase} preview={!automatic} progressArc={progressArc}
        animating={animating} viewing={viewing}
        moon={moonObservation} moonVisible={moonAppearance.visible}
        observation={observationState} sensor={sensor} subscribeFrame={subscribeHud} />
      {(production ? waitingForSensor || error : !hudEnabled && !viewing) && (
        <header className="sky-dome-header">
          <div>
            <h1>{experience ? '体験モード' : production ? '3D天体観測' : '3D天球'}</h1>
            {!production && skyDescription}
          </div>
          {(!production || error) && <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>}
        </header>
      )}
      {error ? (
        <section className="sky-dome-error" role="alert">
          <h2>{production ? '星空を表示できませんでした' : '3D天球を表示できません'}</h2>
          <p>{production ? (error === 'unsupported' ? (experience ? 'WebGL 2に対応したブラウザまたはスマートフォンでご利用ください。' : '別のブラウザか端末で開くか、従来の月の案内をご利用ください。')
            : '表示が中断されました。ページを開き直してください。') : error === 'unsupported'
            ? 'WebGL 2に対応したブラウザで開き、グラフィックアクセラレーションの設定を確認してください。'
            : '描画が中断されました。復帰しない場合は、ページを開き直してください。'}</p>
          {production && <div className="observation-error-actions">
            {!experience && <AppLink to="/ar/legacy" navigate={navigate} className="sky-dome-home">従来の月の案内を開く</AppLink>}
            {!experience && <button type="button" className="sky-dome-home" aria-haspopup="dialog" onClick={() => openCollection('records')}>観測記録</button>}
            {experience && <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>}
          </div>}
        </section>
      ) : (
        <div className="sky-dome-dock">
          {waitingForSensor && (
            <section className="sky-dome-sensor-status" aria-label="向きセンサー">
              <p role="status">{sensor.status === 'unsupported' ? 'この端末では向きセンサーを使えません。'
                : sensor.status === 'denied' ? 'ブラウザの設定で向きセンサーの利用を許可してください。'
                  : sensorBlocked ? '端末の向きを取得できませんでした。'
                    : '端末の向きを取得しています。スマートフォンをゆっくり動かしてください。'}</p>
              {sensor.status === 'unavailable' && <button type="button" onClick={sensor.retryConnection}>向きセンサーに再接続</button>}
              {['idle', 'denied', 'error'].includes(sensor.status) &&
                <button type="button" onClick={sensor.start}>向きセンサーを許可する</button>}
              {(sensorBlocked || experience) && <button type="button" onClick={sensor.drag}>ドラッグで見る</button>}
            </section>
          )}
          {production && (moonStatus === 'failed' || moonStatus === 'unsupported') && (
            <section className="sky-dome-sensor-status" aria-label="月の表示">
              <p role="status">{moonStatus === 'failed' ? '月の画像を読み込めませんでした。' : 'この端末では月の画像を表示できません。'}</p>
              {moonStatus === 'failed'
                ? <button type="button" onClick={() => view.current?.retryMoon()}>月の画像を再読み込み</button>
                : !experience && <AppLink to="/ar/legacy" navigate={navigate} className="sky-dome-home">従来の月の案内を開く</AppLink>}
            </section>
          )}
          {production && constellationsFailed && (
            <section className="sky-dome-sensor-status" aria-label="星座の表示">
              <p role="status">星座の素材を読み込めませんでした。月の観測はそのまま続けられます。</p>
              <button type="button" onClick={() => {
                setConstellationsFailed(false)
                view.current?.retryConstellations?.()
              }}>星座を再読み込み</button>
              <button type="button" onClick={() => setConstellationsFailed(false)}>閉じる</button>
            </section>
          )}
          {showBelowHorizonGuide && (
            <section className="observation-below-horizon" role="status" aria-label="月が地平線下にある場合の案内">
              <p className="observation-below-horizon-title">現在、月は地平線の下にあります</p>
              <p className="observation-below-horizon-desc">月が見える日時の星空を体験できます。</p>
              <div className="observation-below-horizon-actions">
                <button type="button" className="observation-below-horizon-primary" onClick={() => switchMode('experience')}>
                  体験モードで月を探す
                </button>
                <button type="button" onClick={() => setBelowHorizonDismissed(true)}>
                  現在の星空を観賞する
                </button>
              </div>
            </section>
          )}
          {experience && sensorFallbackReason && !waitingForSensor && (
            <section className="sky-dome-sensor-status experience-sensor-fallback" role="status" aria-label="視点操作の案内">
              <p>{sensorFallbackReason}</p>
              {sensor.canUseSensor && (
                <button type="button" onClick={() => selectViewControl('sensor')}>もう一度試す</button>
              )}
              <button type="button" onClick={() => {
                setSensorFallbackDismissed(true)
                sensor.drag()
              }}>閉じる</button>
            </section>
          )}
          {experience && (!showHud || viewing) && (
            <div className="experience-mode-banner" role="status">
              <strong>EXPERIENCE MODE · 体験モード</strong>
              <span>{formatExperienceDateTime(experienceDate)}{sampleLocationLabel ? ` · ${sampleLocationLabel}` : ''}</span>
            </div>
          )}
          {experience && timePanelOpen && (
            <ExperienceTimeControls
              date={experienceDate}
              sliderOffsetMinutes={experienceSliderOffset}
              sampleLocationLabel={sampleLocationLabel}
              onSetDate={next => {
                setExperienceAnchorDate(next)
                setExperienceSliderOffset(0)
              }}
              onSlideOffset={setExperienceSliderOffset}
              onResetNow={() => {
                const now = new Date()
                now.setSeconds(0, 0)
                setExperienceAnchorDate(now)
                setExperienceSliderOffset(0)
              }}
              onResetRecommended={() => {
                setExperienceAnchorDate(null)
                setExperienceSliderOffset(0)
              }}
              onClose={() => setTimePanelOpen(false)}
            />
          )}
          {viewing && (
            <section className="sky-dome-viewing-controls" aria-label="月の観賞">
              {production && !showHud && <p className="observation-viewing-status" role="status">
                {observationStatus}{!sensor.requested && ' · ドラッグ'}
              </p>}
              {viewingScale}
              {experience ? (
                <p className="experience-viewing-notice" role="status">
                  通常の観測モードでは、月を観測してLunar Pointsを獲得できます。
                </p>
              ) : (
                <ObservationStampControl key={record?.observedAt ?? today} record={record} register={registerObservation}
                  recorded={collection.collection?.observations.some(item => item.date === today) ?? false}
                  storageError={collection.error}
                  unavailableMessage={production ? '記録するには向きセンサーで月を探し直してください。' : undefined} />
              )}
            </section>
          )}
          {showViewControlBar && (
            <section className="experience-view-control" aria-label="視点操作モード">
              <div className="experience-view-control-buttons" role="group" aria-label="視点操作の切り替え">
                <button
                  type="button"
                  data-control-mode="sensor"
                  aria-pressed={effectiveSensorRequested}
                  onClick={() => selectViewControl('sensor')}
                >
                  センサー
                </button>
                <button
                  type="button"
                  data-control-mode="drag"
                  aria-pressed={!effectiveSensorRequested}
                  onClick={() => selectViewControl('drag')}
                >
                  ドラッグ
                </button>
              </div>
              <p className="experience-view-control-desc">
                <strong data-active-mode={effectiveSensorRequested ? 'sensor' : 'drag'}>
                  {effectiveSensorRequested
                    ? (sensor.enabled ? 'センサー：空に向けて見渡す' : 'センサー：向きを取得中…')
                    : 'ドラッグ：なぞって見渡す'}
                </strong>
                <span>{effectiveSensorRequested ? 'ドラッグ：なぞって見渡す' : 'センサー：空に向けて見渡す'}</span>
              </p>
            </section>
          )}
          <div className={production ? 'sky-dome-hud-actions observation-actions' : 'sky-dome-hud-actions'}>
            {production && !experience && <AppLink to="/" navigate={navigate} className="sky-dome-home">ホーム</AppLink>}
            {!production && <button type="button" aria-label="観測HUD" aria-controls="lunar-hud" aria-pressed={showHud}
              onClick={toggleHud}>{viewing ? (showHud ? 'HUDを隠す' : 'HUDを表示') : hudVisible ? 'HUD ON' : 'HUD OFF'}</button>}
            {viewing && <button id="sky-dome-return-search" type="button" onClick={returnToSearch}>探索に戻る</button>}
            {experience ? (
              <button type="button" aria-label="体験日時を設定" aria-controls="experience-time-panel"
                aria-expanded={timePanelOpen} aria-pressed={timePanelOpen} onClick={toggleTimePanel}>日時</button>
            ) : (
              <button type="button" aria-haspopup="dialog" onClick={() => openCollection('records')}>観測記録</button>
            )}
            {production && <button type="button" aria-label="風景コレクション" aria-haspopup="dialog"
              onClick={() => openCollection('landscapes')}>風景</button>}
            <button type="button" aria-label="星座コレクション" aria-haspopup="dialog"
              onClick={() => openCollection('constellations')}>星座</button>
            {experience && <button type="button" onClick={() => switchMode('observation')}>通常観測</button>}
          </div>
          {production ? <details className="sky-dome-controls observation-panel" ref={settingsPanel}
            onToggle={event => { if (event.currentTarget.open) setTimePanelOpen(false) }}>
            <summary><span className="observation-panel-open">設定</span><span className="observation-panel-close">閉じる</span></summary>
            <ObservationSettings navigate={navigate} sensor={{
              ...sensor,
              requested: effectiveSensorRequested,
              start: () => selectViewControl('sensor'),
              drag: () => selectViewControl('drag'),
            }} preset={selectedPreset} selectPreset={selectSkyPreset}
              clouds={landscape.clouds} setClouds={clouds => setLandscape(current => ({ ...current, clouds }))}
              hud={viewing ? presentation.showHud : hudVisible} toggleHud={toggleHud}
              effects={presentation.enabled} setEffects={enabled => dispatchPresentation({ type: 'enable', enabled })}
              skyMode={effectiveSkyMode}
              onSwitchMode={() => switchMode(experience ? 'observation' : 'experience')}
              onOpenRecords={experience ? undefined : () => openCollection('records')}
              credits={skyDescription} />
          </details> : <details className="sky-dome-controls" ref={settingsPanel}>
            <summary>視点・描画設定</summary>
            <div className="sky-dome-settings">
              <dl className="sky-dome-readout">
                <div><dt title="直近の操作中の計測値">FPS</dt><dd ref={fps}>—</dd></div>
                <div><dt>星の描画数</dt><dd ref={points}>—</dd></div>
                <div><dt>左右角 / 上下角</dt><dd ref={rotation}>0° / {degrees(INITIAL_PITCH)}</dd></div>
              </dl>
              <details className="sky-dome-appearance" id="sky-dome-discovery-debug">
                <summary>月の自動発見とプレビュー</summary>
                <label className="sky-dome-select">
                  判定モード
                  <select id="sky-dome-discovery-mode" value={preview} onChange={event => {
                    const value = event.currentTarget.value
                    dispatchPresentation({ type: 'cancel' })
                    setPreview(value === 'SEARCHING' || value === 'FOUND' ? value : 'auto')
                  }}>
                    <option value="auto">自動判定</option>
                    <option value="SEARCHING">SEARCHING プレビュー</option>
                    <option value="FOUND">FOUND プレビュー</option>
                  </select>
                </label>
                <dl className="sky-dome-observation-times">
                  <div><dt>現在の表示状態</dt><dd id="sky-dome-discovery-phase">{hudPhase}{!automatic && ' · プレビュー'}</dd></div>
                  <div><dt>発見判定</dt><dd ref={discoveryEligibility}>無効 · {discoveryReasons.observation}</dd></div>
                  <div><dt>月までの角度差</dt><dd ref={discoveryOffset}>—</dd></div>
                  <div><dt>連続捕捉時間</dt><dd ref={discoveryElapsed}>0.00 s</dd></div>
                  <div><dt>捕捉進捗</dt><dd ref={discoveryPercent}>0%</dd></div>
                  <div><dt>自動発見回数</dt><dd ref={discoveryCount}>0</dd></div>
                </dl>
                <p>描画上の月を判定します。Manual ObservationまたはDrag Modeでの捕捉はシミュレーションです。</p>
                <label className="sky-dome-color-toggle">
                  <input id="sky-dome-discovery-animation" type="checkbox" checked={presentation.enabled}
                    onChange={event => dispatchPresentation({ type: 'enable', enabled: event.currentTarget.checked })} />
                  自動捕捉時の発見演出
                </label>
                <div className="sky-dome-location-actions">
                  <button id="sky-dome-preview-animation" type="button" disabled={presentation.phase === 'DISCOVERY_ANIMATION'}
                    onClick={() => previewPresentation('DISCOVERY_ANIMATION')}>発見演出をプレビュー</button>
                  <button id="sky-dome-preview-viewing" type="button"
                    onClick={() => previewPresentation('VIEWING')}>観賞モードをプレビュー</button>
                </div>
                <dl className="sky-dome-observation-times">
                  <div><dt>現在の演出状態</dt><dd>{presentation.phase}</dd></div>
                  <div><dt>演出回数（プレビューを含む）</dt><dd>{presentation.animationCount}</dd></div>
                </dl>
              </details>
              <section className="sky-dome-sensor" aria-label="視点操作モード">
                <div className="sky-dome-location-actions">
                  <button type="button" aria-pressed={!sensor.enabled} id="sky-dome-drag-mode" onClick={sensor.drag}>Drag Mode</button>
                  <button type="button" aria-pressed={sensor.enabled} id="sky-dome-sensor-mode"
                    disabled={sensor.enabled} onClick={sensor.start}>Sensor Mode</button>
                </div>
                <p role="status">{sensor.status === 'unavailable' ? '向きセンサーの値を待っています。受信まで視点を保持します。'
                  : sensor.status === 'idle' ? 'ドラッグで視点を操作できます。' : sensor.message}</p>
                {sensor.enabled && sensor.status === 'unavailable' &&
                  <button type="button" onClick={sensor.retryConnection}>向きセンサーに再接続</button>}
                {sensor.enabled && (
                  <>
                    <p>{sensor.correction === null ? '真北未補正のため、方位にずれが出る場合があります。'
                      : sensor.calibration.absoluteOrientation && !sensor.calibration.absoluteDeclinationApplied
                        ? '現在地の磁気偏角を適用できていないため、方位は目安です。'
                        : sensor.calibration.recalibrationRecommended ? '方位補正の再確認が推奨されています。'
                          : '補正値は測定方式が一致するセンサーに適用されます。'}</p>
                    <div className="sky-dome-appearance-control">
                      <label htmlFor="sky-dome-smoothing">平滑化の時定数</label>
                      <output htmlFor="sky-dome-smoothing">{sensor.smoothingMs} ms</output>
                      <input id="sky-dome-smoothing" type="range" min={0} max={150} step={5} value={sensor.smoothingMs}
                        onInput={event => sensor.setSmoothingMs(event.currentTarget.valueAsNumber)} />
                    </div>
                  </>
                )}
                <dl className="sky-dome-observation-times">
                  <div><dt>方位角 / 高度 / ロール</dt><dd ref={sensorAngles}>—</dd></div>
                  <div><dt>真北補正（保存値 / 適用中）</dt><dd>{angleText(sensor.correction)} / <span ref={appliedNorth}>—</span></dd></div>
                  <div><dt>コンパス精度</dt><dd ref={sensorAccuracy}>端末報告なし</dd></div>
                  <div><dt>月までの角度差</dt><dd ref={moonOffset}>—</dd></div>
                  <div><dt>描画間隔 p95</dt><dd ref={p95}>—</dd></div>
                </dl>
                <AppLink to="/prototypes/sky-dome/calibration" navigate={navigate}>方位をキャリブレーション</AppLink>
              </section>
              <SkyObservationControls {...observationState} />
              <SkyMoonControls site={observationState.mode === 'manual' ? observationState.manualSite : null}
                setSite={observationState.setManualSite} appearance={moonAppearance}
                setAppearance={setMoonAppearance} observation={moonObservation} limbAngle={limbAngle} status={moonStatus} sensorMode={sensor.enabled}
                sizeLocked={viewing || animating}
                aim={() => view.current?.aimMoon()} retry={() => view.current?.retryMoon()} />
              <label className="sky-dome-select">
                比較モード
                <select id="sky-dome-comparison" value={comparison}
                  onChange={event => setComparison(event.currentTarget.value as Comparison)}>
                  {Object.entries(comparisons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {usesCatalog && (
                <>
                  <label className="sky-dome-select">
                    星空プリセット
                    <select id="sky-dome-star-preset" value={selectedPreset} aria-describedby="sky-dome-star-preset-help"
                      onChange={event => selectSkyPreset(event.currentTarget.value)}>
                      <option value="" disabled>カスタム</option>
                      {Object.entries(CATALOG_SKY_PRESETS).map(([key, preset]) => <option key={key} value={key}>{preset.name}</option>)}
                    </select>
                  </label>
                  <p id="sky-dome-star-preset-help" className="sky-dome-panorama-status">
                    {enhancedAppearance ? '肉眼で見える星空より微光星を強調した表示です。'
                      : '肉眼に近い控えめな星の見え方を目指す設定です。'}
                  </p>
                  <label className="sky-dome-select">
                    恒星の限界等級
                    <select id="sky-dome-magnitude" value={magnitude}
                      onChange={event => {
                        const magnitude = Number(event.currentTarget.value) as MagnitudeLimit
                        setCatalogStyle(current => ({ ...current, magnitude }))
                      }}>
                      <option value={6}>6等級まで</option>
                      <option value={7}>7等級まで</option>
                      <option value={8}>8等級まで</option>
                    </select>
                  </label>
                </>
              )}
              <ConstellationControls
                settings={constellations}
                onChange={settings => {
                  setConstellations(settings)
                  if (!settings.enabled && !settings.artEnabled) setConstellationsFailed(false)
                }}
                debugOverride={constellationDebugOverride}
                onDebugOverrideChange={enabled => {
                  setConstellationDebugOverride(enabled)
                  if (!enabled) setConstellationsFailed(false)
                }}
                unlockedCount={constellationProgress.purchases.length}
                catalogAvailable={usesCatalog}
                failed={constellationsFailed}
                onOpenCollection={() => openCollection('constellations')}
              />
              <div role="status" className="sky-dome-panorama-status">
                {comparison === 'C' && !panorama.visible ? '天の川は非表示です。' :
                  panoramaStatus === 'failed' && comparison !== 'A' ? '天の川の画像を読み込めませんでした。' :
                  panoramaStatus === 'unsupported' && comparison !== 'A' ? 'このテクスチャ解像度に対応していません。' :
                  panoramaMessages[panoramaStatus]}
                {usesCatalog && catalogStatus === 'loading' && <div>実恒星データを読み込み中です。</div>}
                {usesCatalog && catalogStatus === 'failed' && <div>実恒星データを読み込めませんでした。</div>}
              </div>
              {usesCatalog && catalogStatus === 'failed' && (
                <button type="button" onClick={() => view.current?.setCatalog(magnitude, setCatalogStatus)}>恒星データを再読み込み</button>
              )}
              {panoramaStatus === 'failed' && (
                <button type="button" onClick={() => view.current?.retryPanorama()}>画像を再読み込み</button>
              )}
              <div className="sky-dome-fov">
                <label htmlFor="sky-dome-fov">垂直視野角</label>
                <output ref={fovLabel} htmlFor="sky-dome-fov">{degrees(INITIAL_FOV)}</output>
                <input ref={fovInput} id="sky-dome-fov" type="range" min={moonAppearance.visible ? MIN_MOON_FOV : MIN_FOV} max={MAX_FOV} step={1}
                  defaultValue={INITIAL_FOV} onInput={event => view.current?.setFov(event.currentTarget.valueAsNumber)} />
              </div>
              <button type="button" disabled={sensor.enabled} onClick={() => {
                view.current?.reset()
                setMoonAppearance(current => current.roll === 0 ? current : { ...current, roll: 0 })
              }}>視点をリセット</button>
              <SkyLandscapeControls settings={landscape} id={landscapeId} onChange={setLandscape} />
              <details className="sky-dome-appearance">
                <summary>天の川の見え方を調整</summary>
                <label className="sky-dome-color-toggle">
                  <input type="checkbox" checked={panorama.visible} disabled={comparison === 'B'}
                    onChange={event => {
                      const visible = event.currentTarget.checked
                      setPanorama(current => ({ ...current, visible }))
                    }} />
                  天の川を表示
                </label>
                <label className="sky-dome-select">
                  テクスチャ解像度
                  <select id="sky-dome-resolution" value={panorama.resolution} disabled={!showsPanorama} onChange={event => {
                    const resolution = Number(event.currentTarget.value) as PanoramaResolution
                    setPanorama(current => ({ ...current, resolution }))
                  }}>
                    {panoramaResolutions.map(({ width, label }) => (
                      <option key={width} value={width} disabled={maxTextureSize !== null && maxTextureSize < width}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {maxTextureSize !== null && <p>端末の最大テクスチャ幅 {maxTextureSize.toLocaleString('ja-JP')} px</p>}
                {panoramaControls.map(({ key, label, min, max }) => {
                  const id = `sky-dome-panorama-${key}`
                  return (
                    <div className="sky-dome-appearance-control" key={key}>
                      <label htmlFor={id}>{label}</label>
                      <output htmlFor={id}>{panorama[key].toFixed(2)}倍</output>
                      <input id={id} type="range" min={min} max={max} step={0.05} value={panorama[key]}
                        disabled={!showsPanorama} onInput={event => {
                          const value = event.currentTarget.valueAsNumber
                          setPanorama(current => ({ ...current, [key]: value }))
                        }} />
                    </div>
                  )
                })}
              </details>
              <SkyAtmosphereControls settings={atmosphere} onChange={setAtmosphere} />
              <details className="sky-dome-appearance">
                <summary>星の見え方を調整</summary>
                <label className="sky-dome-color-toggle">
                  <input id="sky-dome-colorEnabled" type="checkbox" checked={appearance.colorEnabled}
                    onChange={event => {
                      const colorEnabled = event.currentTarget.checked
                      setAppearance(current => ({ ...current, colorEnabled }))
                    }} />
                  恒星色を表示
                </label>
                {appearanceControls.map(({ key, label, min, max, step, digits, unit }) => {
                  const id = `sky-dome-${key}`
                  const useCatalogDistribution = usesCatalog && key === 'distribution'
                  const value = useCatalogDistribution ? distribution : appearance[key]
                  return (
                    <div className="sky-dome-appearance-control" key={key}>
                      <label htmlFor={id}>{label}</label>
                      <output htmlFor={id}>{value.toFixed(digits)}{unit}</output>
                      <input id={id} type="range" min={min} max={max} step={step} value={value}
                        aria-describedby={key === 'distribution' ? 'sky-dome-distribution-help' : undefined}
                        onInput={event => {
                          const value = event.currentTarget.valueAsNumber
                          if (useCatalogDistribution) setCatalogStyle(current => ({ ...current, distribution: value }))
                          else setAppearance(current => ({ ...current, [key]: value }))
                        }} />
                      {key === 'distribution' && (
                        <p id="sky-dome-distribution-help">値を上げると暗い星が控えめになります。</p>
                      )}
                    </div>
                  )
                })}
                {usesCatalog && (
                  <div className="sky-dome-appearance-control">
                    <label htmlFor="sky-dome-minimumSize">微光星の最小径</label>
                    <output htmlFor="sky-dome-minimumSize">{minimumSize.toFixed(2)} CSS px</output>
                    <input id="sky-dome-minimumSize" type="range" min={0} max={2.5} step={0.05} value={minimumSize}
                      onInput={event => {
                        const minimumSize = event.currentTarget.valueAsNumber
                        setCatalogStyle(current => ({ ...current, minimumSize }))
                      }} />
                  </div>
                )}
              </details>
              <button type="button" onClick={exportDrawingSettings}>描画設定のJSONを保存</button>
              <button type="button" onClick={() => {
                setPanorama(DEFAULT_PANORAMA_SETTINGS)
                setAppearance(INITIAL_STAR_APPEARANCE)
                setAtmosphere(DEFAULT_ATMOSPHERE_SETTINGS)
                setLandscape(DEFAULT_LANDSCAPE)
                setComparison(INITIAL_COMPARISON)
                setCatalogStyle(INITIAL_CATALOG_STYLE)
                setConstellations(DEFAULT_CONSTELLATION_SETTINGS)
                setConstellationDebugOverride(false)
                setMoonAppearance(current => viewing || animating
                  ? { ...DEFAULT_MOON_APPEARANCE, size: current.size, magnification: current.magnification }
                  : DEFAULT_MOON_APPEARANCE)
              }}>描画設定をリセット</button>
              {showHud && (
                <div className="sky-dome-settings-about">
                  {skyDescription}
                  <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>
                </div>
              )}
            </div>
          </details>}
          {production && panoramaStatus === 'ready' && (
            <p className="sky-dome-credit observation-panorama-credit">
              <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noreferrer">ESO/S. Brunier</a>
            </p>
          )}
        </div>
      )}
      {!production && error && <button className="sky-dome-home lunar-error-collection" type="button" aria-haspopup="dialog"
        onClick={() => openCollection('records')}>観測記録</button>}
      {collectionSection && <LazyLunarCollectionDialog today={today} snapshot={collection} refresh={refreshCollection}
        initialSection={collectionSection}
        skyMode={effectiveSkyMode}
        experienceConstellations={experience ? experienceConstellations : undefined}
        onExperienceConstellationsChange={experience ? setExperienceConstellations : undefined}
        experienceLandscapeId={experience ? experienceLandscapeId : undefined}
        onExperienceLandscapeSelect={experience ? setExperienceLandscapeId : undefined}
        debugOverride={!production && constellationDebugOverride}
        onDisableDebugOverride={production ? undefined : () => setConstellationDebugOverride(false)}
        close={() => setCollectionSection(null)} />}
    </main>
  )
}
