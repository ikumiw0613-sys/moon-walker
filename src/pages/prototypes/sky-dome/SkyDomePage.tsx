import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { MoonPhase } from 'astronomy-engine'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import type { GeolocationAccess } from '../../../features/geolocation/types'
import { isObservationLocation } from '../../../features/geolocation/geolocation'
import { holdOrientationDuringTransition } from '../../../features/device-orientation/orientationTransitionBridge'
import { createSkyDome } from './createSkyDome'
import type { SkyDomeReadout } from './createSkyDome'
import { DEFAULT_LANDSCAPE } from './skyLandscape'
import { DEFAULT_ATMOSPHERE_SETTINGS } from './skyAtmosphere'
import { DEFAULT_PANORAMA_SETTINGS } from './skyPanorama'
import type { PanoramaStatus } from './skyPanorama'
import type { CatalogStatus } from './starCatalog'
import { CATALOG_SKY_PRESETS, DEFAULT_STAR_APPEARANCE } from './starMaterial'
import type { CatalogSkyStyle, StarAppearance } from './starMaterial'
import { DEFAULT_MOON_LIGHTING, ENHANCED_MOON_LIGHTING } from './moonLighting'
import { DEFAULT_MOON_APPEARANCE, observeMoon } from './moonObservation'
import { subscribeVisibleTicks, useSkyObservation } from './useSkyObservation'
import { useSkySensor } from './useSkySensor'
import type { MoonTextureStatus } from './skyMoon'
import { moonSizeFactor } from './skyMoon'
import { LunarHud } from './LunarHud'
import { ObservationSettings } from './ObservationUi'
import { ExperienceTimeControls } from './ExperienceTimeControls'
import { formatExperienceDateTime } from './experienceTime'
import { findRecommendedExperienceDate } from './experienceRecommendations'
import { EXPERIENCE_SAMPLE_LOCATION } from './skyMode'
import type { SkyMode, ViewControlMode } from './skyMode'
import { discoveryReasons, INITIAL_MOON_DISCOVERY, moonDiscoveryProgress } from './moonDiscovery'
import type { DiscoveryPhase, MoonDiscovery } from './moonDiscovery'
import {
  DISCOVERY_APPROACH_START_MS, DISCOVERY_FADE_MS, DISCOVERY_TOTAL_MS, INITIAL_MOON_PRESENTATION,
  updateMoonPresentation, viewingMoonMagnification,
} from './moonPresentation'
import { LazyLunarCollectionDialog } from './CollectionDialogLoader'
import type { CollectionSection } from './LunarCollection'
import {
  addObservation, localDate, localObservationTime, OBSERVATION_POINTS, readCollection,
  setCollectionWriteMode, subscribeCollection,
} from './lunarCollectionStore'
import type { LunarRecord } from './lunarCollectionStore'
import { DEFAULT_LANDSCAPE_ID } from './landscapeDefinitions'
import type { LandscapeId } from './landscapeDefinitions'
import type { MoonObservation } from './moonObservation'
import {
  angleText, degrees, INITIAL_CATALOG_STYLE, INITIAL_COMPARISON, INITIAL_STAR_APPEARANCE,
  productionMoonSizing, writeText,
} from './skyDomeConfig'
import type { Comparison } from './skyDomeConfig'
import { SkyDomeDescription } from './SkyDomeDescription'
import { SkyDomePrototypeSettings } from './SkyDomePrototypeSettings'
import {
  BelowHorizonGuide, ExperienceFallbackNotice, ExperienceViewControlBar, MoonLoadNotice,
  SensorWaitingNotice, SkyDomeErrorPanel, ViewingControlsPanel,
} from './SkyDomeDockOverlays'
import './SkyDomePage.css'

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
  const fovLabel = useRef<HTMLOutputElement>(null)
  const fovInput = useRef<HTMLInputElement>(null)
  const hudFrame = useRef<SkyDomeReadout | null>(null)
  const updateHud = useRef<((readout: SkyDomeReadout) => void) | null>(null)
  const subscribeHud = useCallback((listener: (readout: SkyDomeReadout) => void) => {
    updateHud.current = listener
    if (hudFrame.current) listener(hudFrame.current)
    return () => { updateHud.current = null }
  }, [])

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
    })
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

  async function registerObservation(nextRecord: LunarRecord) {
    if (experience) throw new Error('体験モードでは観測記録を登録できません。')
    try {
      return await addObservation(nextRecord, () => activeRecord.current === nextRecord, effectiveSkyMode)
    } finally {
      refreshCollection()
    }
  }

  useEffect(() => { view.current?.setDiscoveryContext(discoveryContext, discoveryEnabled, viewing) }, [discoveryContext, discoveryEnabled, viewing])
  useEffect(() => { dispatchPresentation({ type: 'cancel' }) }, [discoveryContext, error, moonAppearance.visible])
  useEffect(() => { dispatchPresentation({ type: 'interrupt' }) }, [sensor.enabled])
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

  useEffect(() => { view.current?.setAppearance(starAppearance) }, [starAppearance])
  useEffect(() => {
    view.current?.setPanorama(comparison === 'A' ? panorama : {
      ...panorama, source: 'equatorial', mode: comparison === 'B' ? 'points' : comparison === 'C' ? 'texture' : 'combined',
    })
  }, [comparison, panorama])
  useEffect(() => { view.current?.setCatalog(usesCatalog ? magnitude : null, setCatalogStatus) }, [usesCatalog, magnitude])
  useEffect(() => { view.current?.setAtmosphere(atmosphere) }, [atmosphere])
  useEffect(() => { view.current?.setLandscape(landscape, landscapeId) }, [landscape, landscapeId])
  useEffect(() => { view.current?.setMoon(moonObservation, moonAppearance) }, [moonObservation, moonAppearance])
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

  useEffect(() => {
    view.current?.setHudGuidance(showHud && !viewing && hudPhase === 'SEARCHING')
  }, [showHud, viewing, hudPhase])

  function switchMode(target: SkyMode) {
    const currentControl: ViewControlMode = effectiveSensorRequested ? 'sensor' : 'drag'
    onControlModeChange?.(currentControl)
    if (currentControl === 'sensor' && !sensor.calibration.absoluteOrientation) {
      holdOrientationDuringTransition()
    }
    navigate(target === 'experience' ? '/experience' : '/ar')
  }

  function selectViewControl(nextMode: ViewControlMode) {
    setSensorFallbackDismissed(false)
    if (nextMode === 'sensor') sensor.start()
    else sensor.drag()
    onControlModeChange?.(nextMode)
  }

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
    setCollectionSection(experience ? 'landscapes' : section)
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

  function previewPresentation(nextPhase: 'DISCOVERY_ANIMATION' | 'VIEWING') {
    setPreview('FOUND')
    setHudVisible(true)
    dispatchPresentation({ type: 'preview', phase: nextPhase })
    if (settingsPanel.current) settingsPanel.current.open = false
  }

  function exportDrawingSettings() {
    const json = JSON.stringify({
      comparison, starAppearance, catalogStyle, panorama, atmosphere,
      landscape: { id: landscapeId, ...landscape },
      moonAppearance, viewingMagnification,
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
    <SkyDomeDescription
      production={production}
      experience={experience}
      sampleLocationLabel={sampleLocationLabel}
      observationMode={observationState.mode}
      hasMoonObservation={Boolean(moonObservation)}
      comparison={comparison}
      terrainEnabled={landscape.terrain}
      atmosphereEnabled={atmosphere.enabled}
      hasError={Boolean(error)}
      sensorEnabled={sensor.enabled}
      panoramaStatus={panoramaStatus}
      usesCatalog={usesCatalog}
      moonStatus={moonStatus}
      moonVisible={moonAppearance.visible}
    />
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
        <SkyDomeErrorPanel production={production} experience={experience} error={error}
          navigate={navigate} onOpenRecords={() => openCollection('records')} />
      ) : (
        <div className="sky-dome-dock">
          {waitingForSensor && <SensorWaitingNotice sensor={sensor} sensorBlocked={sensorBlocked} experience={experience} />}
          {production && (moonStatus === 'failed' || moonStatus === 'unsupported') && (
            <MoonLoadNotice moonStatus={moonStatus} experience={experience} navigate={navigate}
              onRetry={() => view.current?.retryMoon()} />
          )}
          {showBelowHorizonGuide && (
            <BelowHorizonGuide onSwitchToExperience={() => switchMode('experience')}
              onDismiss={() => setBelowHorizonDismissed(true)} />
          )}
          {experience && sensorFallbackReason && !waitingForSensor && (
            <ExperienceFallbackNotice reason={sensorFallbackReason} canUseSensor={sensor.canUseSensor}
              onRetrySensor={() => selectViewControl('sensor')}
              onDismiss={() => { setSensorFallbackDismissed(true); sensor.drag() }} />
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
              onSetDate={next => { setExperienceAnchorDate(next); setExperienceSliderOffset(0) }}
              onSlideOffset={setExperienceSliderOffset}
              onResetNow={() => {
                const now = new Date()
                now.setSeconds(0, 0)
                setExperienceAnchorDate(now)
                setExperienceSliderOffset(0)
              }}
              onResetRecommended={() => { setExperienceAnchorDate(null); setExperienceSliderOffset(0) }}
              onClose={() => setTimePanelOpen(false)}
            />
          )}
          {viewing && (
            <ViewingControlsPanel
              production={production}
              experience={experience}
              showHud={showHud}
              observationStatus={observationStatus}
              sensorRequested={sensor.requested}
              isPreview={presentation.source === 'preview'}
              viewingMagnification={viewingMagnification}
              viewingTarget={viewingTarget}
              onMagnify={value => dispatchPresentation({ type: 'magnify', value })}
              today={today}
              record={record}
              recorded={collection.collection?.observations.some(item => item.date === today) ?? false}
              storageError={collection.error}
              registerObservation={registerObservation}
            />
          )}
          {showViewControlBar && (
            <ExperienceViewControlBar sensorRequested={effectiveSensorRequested} sensorEnabled={sensor.enabled}
              onSelectControl={selectViewControl} />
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
            {experience && <button type="button" onClick={() => switchMode('observation')}>通常観測</button>}
          </div>
          {production ? (
            <details className="sky-dome-controls observation-panel" ref={settingsPanel}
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
            </details>
          ) : (
            <SkyDomePrototypeSettings
              settingsPanel={settingsPanel}
              readouts={{
                fps, p95, points, rotation, sensorAngles, appliedNorth, sensorAccuracy, moonOffset,
                discoveryOffset, discoveryElapsed, discoveryPercent, discoveryEligibility, discoveryCount,
                limbAngle, fovLabel, fovInput,
              }}
              navigate={navigate}
              preview={preview}
              setPreview={setPreview}
              hudPhase={hudPhase}
              automatic={automatic}
              presentation={presentation}
              dispatchPresentation={dispatchPresentation}
              previewPresentation={previewPresentation}
              sensor={sensor}
              observationState={observationState}
              moonAppearance={moonAppearance}
              setMoonAppearance={setMoonAppearance}
              moonObservation={moonObservation}
              moonStatus={moonStatus}
              viewing={viewing}
              animating={animating}
              onAimMoon={() => view.current?.aimMoon()}
              onRetryMoon={() => view.current?.retryMoon()}
              comparison={comparison}
              setComparison={setComparison}
              usesCatalog={usesCatalog}
              selectedPreset={selectedPreset}
              selectSkyPreset={selectSkyPreset}
              enhancedAppearance={enhancedAppearance}
              catalogStyle={catalogStyle}
              setCatalogStyle={setCatalogStyle}
              catalogStatus={catalogStatus}
              onRetryCatalog={() => view.current?.setCatalog(magnitude, setCatalogStatus)}
              panorama={panorama}
              setPanorama={setPanorama}
              panoramaStatus={panoramaStatus}
              showsPanorama={showsPanorama}
              maxTextureSize={maxTextureSize}
              onRetryPanorama={() => view.current?.retryPanorama()}
              onSetFov={fov => view.current?.setFov(fov)}
              onResetView={() => {
                view.current?.reset()
                setMoonAppearance(current => current.roll === 0 ? current : { ...current, roll: 0 })
              }}
              landscape={landscape}
              landscapeId={landscapeId}
              setLandscape={setLandscape}
              atmosphere={atmosphere}
              setAtmosphere={setAtmosphere}
              appearance={appearance}
              setAppearance={setAppearance}
              onExportSettings={exportDrawingSettings}
              showHud={showHud}
              skyDescription={skyDescription}
            />
          )}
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
        experienceLandscapeId={experience ? experienceLandscapeId : undefined}
        onExperienceLandscapeSelect={experience ? setExperienceLandscapeId : undefined}
        close={() => setCollectionSection(null)} />}
    </main>
  )
}
