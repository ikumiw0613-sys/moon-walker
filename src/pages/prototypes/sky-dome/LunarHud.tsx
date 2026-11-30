import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'
import type { MoonObservation } from './moonObservation'
import { subscribeVisibleTicks } from './useSkyObservation'
import type { useSkyObservation } from './useSkyObservation'
import type { useSkySensor } from './useSkySensor'
import type { SkyDomeReadout } from './createSkyDome'
import { compassHeading, compassUnavailable, directionSector, guidanceText, guideOpacity, placeMoonGuide } from './lunarHudGuidance'
import { MOON_ACQUIRE_DEGREES } from './moonDiscovery'
import type { DiscoveryPhase } from './moonDiscovery'
import { DISCOVERY_CONFIRM_MS, DISCOVERY_FADE_MS, DISCOVERY_LOCK_MS } from './moonPresentation'
import { formatExperienceDateTime } from './experienceTime'
import type { SkyMode } from './skyMode'
import './LunarHud.css'

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

const sensorLabels = {
  idle: 'STANDBY',
  requesting: 'PERMISSION',
  waiting: 'WAITING',
  active: 'ACTIVE',
  unsupported: 'UNSUPPORTED',
  denied: 'DENIED',
  unavailable: 'NO SIGNAL',
  error: 'ERROR',
}

const locationLabels = {
  idle: 'PENDING',
  loading: 'ACQUIRING',
  success: 'ACQUIRED',
  denied: 'DENIED',
  error: 'UNAVAILABLE',
}

const compassLabels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const COMPASS_SCALE = 2
const discoveryTiming = {
  '--discovery-lock': `${DISCOVERY_LOCK_MS}ms`,
  '--discovery-confirm': `${DISCOVERY_CONFIRM_MS}ms`,
  '--discovery-fade': `${DISCOVERY_FADE_MS}ms`,
} as CSSProperties
const compassTicks = Array.from({ length: 37 }, (_, index) => {
  const angle = (index - 6) * 15
  return `M${angle * COMPASS_SCALE} 30v-${angle % 45 === 0 ? 9 : 4}`
}).join('')
const compassPoints = Array.from({ length: 13 }, (_, index) => ({
  angle: (index - 2) * 45,
  label: compassLabels[(index + 6) % compassLabels.length],
}))

function writeHudText(element: HTMLElement | null, text: string) {
  if (element && element.textContent !== text) element.textContent = text
}

function writeSvg(element: SVGElement | null, attribute: string, value: string) {
  if (element && element.getAttribute(attribute) !== value) element.setAttribute(attribute, value)
}

type Props = {
  production?: boolean
  skyMode?: SkyMode
  experienceDate?: Date | null
  sampleLocationLabel?: string | null
  productionStatus?: string
  visible: boolean
  phase: DiscoveryPhase
  preview: boolean
  animating: boolean
  viewing: boolean
  progressArc: RefObject<SVGCircleElement | null>
  moon: MoonObservation | null
  moonVisible: boolean
  observation: Pick<ReturnType<typeof useSkyObservation>, 'mode' | 'status'>
  sensor: Pick<ReturnType<typeof useSkySensor>, 'enabled' | 'status' | 'calibration'>
  subscribeFrame: (listener: (readout: SkyDomeReadout) => void) => () => void
}

export function LunarHud({
  production = false,
  skyMode = 'observation',
  experienceDate = null,
  sampleLocationLabel = null,
  productionStatus,
  visible,
  phase,
  preview,
  animating,
  viewing,
  progressArc,
  moon,
  moonVisible,
  observation,
  sensor,
  subscribeFrame,
}: Props) {
  const experience = skyMode === 'experience'
  const hud = useRef<HTMLElement>(null)
  const offset = useRef<HTMLElement>(null)
  const correction = useRef<HTMLElement>(null)
  const instruction = useRef<HTMLSpanElement>(null)
  const aim = useRef<HTMLDivElement>(null)
  const reticle = useRef<SVGSVGElement>(null)
  const arrow = useRef<SVGGElement>(null)
  const tape = useRef<SVGSVGElement>(null)
  const heading = useRef<HTMLElement>(null)
  const headingStatus = useRef<HTMLSpanElement>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (visible) return subscribeVisibleTicks(1_000, () => setNow(new Date()))
  }, [visible])

  const manual = observation.mode === 'manual'
  const found = phase === 'FOUND'
  const acquiring = phase === 'ACQUIRING'
  const hasMoon = moon !== null
  const moonAngularRadius = animating ? (moon?.angularRadius ?? 0) : 0
  const belowHorizon = moon !== null && moon.altitude < 0
  const drag = !sensor.enabled
  const sensorWaiting = !drag && sensor.status !== 'active'
  const northUncertain = sensor.calibration.recalibrationRecommended
    || (sensor.calibration.absoluteOrientation && !sensor.calibration.absoluteDeclinationApplied)

  useLayoutEffect(() => {
    if (!visible) return
    const svg = reticle.current
    const overlay = hud.current
    const aimFrame = aim.current
    let scale = (svg?.clientWidth ?? 0) / 160
    let viewportHeight = overlay?.clientHeight ?? 0
    let unavailable = false
    let slight = false
    let behind = false
    let antipodal = false
    let bearing = 90
    let copySide: 'above' | 'below' | null = null
    let sector: number | null = null
    let frame: SkyDomeReadout | null = null

    function updateFrame(readout: SkyDomeReadout) {
      frame = readout
      const { azimuth, altitude, angleToMoon: angle, moonGuide, northCorrection, compassAccuracy } = readout
      unavailable = compassUnavailable(altitude, azimuth, unavailable)
      const az = unavailable || sensorWaiting ? null : azimuth
      writeSvg(tape.current, 'visibility', az == null ? 'hidden' : 'visible')
      if (az != null && tape.current) {
        // The strip spans -90° to 450°. Translate the pre-rendered SVG as a layer.
        const shift = Math.round(-(compassHeading(az) + 90) * 100_000 / 540) / 1_000
        const transform = `translate3d(${shift}%, 0px, 0px)`
        if (tape.current.style.transform !== transform) tape.current.style.transform = transform
      }
      writeHudText(heading.current, az == null ? '—' : `${compassHeading(Math.round(az))}°`)
      const approximate = northUncertain || compassAccuracy == null || !Number.isFinite(compassAccuracy)
        || compassAccuracy < 0 || compassAccuracy >= 20
      const quality = drag ? '仮想方位' : northCorrection == null ? '方位未補正' : approximate ? '方位は目安' : '北補正済み'
      writeHudText(headingStatus.current, sensorWaiting ? 'センサー待機中'
        : unavailable ? (altitude != null && altitude < 0 ? '足元付近 · 方位不定' : '天頂付近 · 方位不定') : quality)
      if (animating && svg) {
        // Exclude the disk and its offset from the center of the reticle. This
        // keeps the decoration off the lunar face even with the existing zoom.
        const drawnMoonRadius = moonAngularRadius * readout.moonMagnification
        const separation = (angle ?? 0) * Math.PI / 180
        const extent = angle != null && angle < 90 && moonVisible && !belowHorizon
          ? Math.min(Math.PI / 2 - 0.01, separation + drawnMoonRadius) : 0
        const focalLength = viewportHeight / (2 * Math.tan(readout.fov * Math.PI / 360))
        const edge = focalLength * Math.tan(extent)
        const clearance = `${Math.ceil(edge) + 3}px`
        if (svg.style.getPropertyValue('--lunar-disk-clearance') !== clearance) {
          svg.style.setProperty('--lunar-disk-clearance', clearance)
        }
        let side = 'normal'
        if (aimFrame && extent > 0 && edge + 8 > scale * 80 && readout.moonVerticalNdc != null) {
          const y = -readout.moonVerticalNdc * viewportHeight / 2
          const depth = Math.cos(separation)
          const tangent = Math.tan(drawnMoonRadius)
          const radius = focalLength * tangent / (depth * (depth - Math.sin(separation) * tangent))
          // Keep the chosen side through small sensor movements. Move to the
          // other side only when the message would be pushed toward the edge.
          const clearSide = y > 1 ? 'above' : 'below'
          if (!copySide || radius + (copySide === 'above' ? -y : y) > viewportHeight * .28) copySide = clearSide
          side = copySide
          const gap = `${Math.ceil(Math.max(scale * 80, radius + (copySide === 'above' ? -y : y) + 8))}px`
          if (aimFrame.style.getPropertyValue('--discovery-copy-gap') !== gap) {
            aimFrame.style.setProperty('--discovery-copy-gap', gap)
          }
        }
        if (aimFrame && aimFrame.dataset.copySide !== side) aimFrame.dataset.copySide = side
      }
      writeHudText(correction.current, northCorrection == null ? 'INACTIVE' : `${northCorrection.toFixed(1)}°`)
      if (found || viewing) return

      writeHudText(offset.current, angle == null ? '—' : `${angle.toFixed(1)}°`)
      if (acquiring) {
        writeSvg(arrow.current, 'opacity', '0')
        writeHudText(instruction.current, 'その位置を維持してください')
        return
      }
      if (!hasMoon || belowHorizon || !moonVisible || sensorWaiting || angle == null || !moonGuide) {
        writeSvg(arrow.current, 'opacity', '0')
        writeHudText(instruction.current, belowHorizon ? '月は現在、地平線の下にあります'
          : !moonVisible ? '月の表示はオフです'
            : sensorWaiting ? 'センサーの反応を待っています' : '月の観測データを待っています')
        return
      }
      if (readout.awaitingRelease) {
        writeSvg(arrow.current, 'opacity', '0')
        writeHudText(instruction.current, '月から視線を外すと探索を再開します')
        return
      }

      const aligning = angle <= MOON_ACQUIRE_DEGREES
      slight = angle <= (slight ? 11 : 8)
      behind = angle >= (behind ? 88 : 92)
      const nearAntipode = angle >= (antipodal ? 175 : 178)
      if (nearAntipode && !antipodal) bearing = bearing < 0 ? -90 : 90
      if (!nearAntipode && !aligning) bearing = moonGuide.bearing
      antipodal = nearAntipode
      const turn = drag ? bearing - (readout.roll ?? 0) + 180 : bearing
      if (!aligning) sector = directionSector(turn, sector)
      writeHudText(instruction.current, aligning
        ? '月を照準に合わせてください'
        : guidanceText(sector ?? 0, drag, slight, behind))

      const opacity = guideOpacity(angle)
      const marker = !aligning && opacity > 0 && scale > 0 ? placeMoonGuide(moonGuide.near, moonGuide.far, scale) : null
      if (marker) {
        writeSvg(arrow.current, 'transform', `rotate(${bearing.toFixed(1)} 80 80) translate(${(80 + marker.side).toFixed(1)} ${(80 - marker.radius).toFixed(1)})`)
      }
      writeSvg(arrow.current, 'opacity', marker ? opacity.toFixed(2) : '0')
    }

    const unsubscribe = subscribeFrame(updateFrame)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const resizedScale = (svg?.clientWidth ?? 0) / 160
      const resizedHeight = overlay?.clientHeight ?? 0
      if (resizedScale === scale && resizedHeight === viewportHeight) return
      scale = resizedScale
      viewportHeight = resizedHeight
      if (frame) updateFrame(frame)
    })
    if (svg) observer?.observe(svg)
    if (animating && overlay) observer?.observe(overlay)
    return () => {
      unsubscribe()
      observer?.disconnect()
    }
  }, [visible, found, acquiring, animating, viewing, moonAngularRadius, hasMoon, moonVisible, belowHorizon, drag, sensorWaiting,
    northUncertain, subscribeFrame])

  return (
    <section ref={hud} id="lunar-hud" className="lunar-hud" hidden={!visible} data-found={found} data-phase={phase}
      data-animating={animating} data-viewing={viewing} style={animating ? discoveryTiming : undefined} aria-label="月の観測HUD">
      <header className="lunar-hud-header">
        <div className="lunar-hud-heading">
            <div>
              <p className="lunar-hud-label">{experience ? 'EXPERIENCE MODE' : 'LUNAR OBSERVATION'}</p>
              <h1>MOON WALKER</h1>
            </div>
            <div className="lunar-hud-clock">
              <span className="lunar-hud-label">{experience ? '体験モード' : 'LOCAL TIME'}</span>
              {experience && experienceDate ? (
                <time dateTime={experienceDate.toISOString()}>{formatExperienceDateTime(experienceDate)}</time>
              ) : (
                <time dateTime={now.toISOString()}>{clockFormat.format(now)}</time>
              )}
            </div>
        </div>
        <div className="lunar-hud-status">
            <span>
              {sensor.enabled ? 'SENSOR MODE' : 'DRAG MODE'}
              {experience && sampleLocationLabel && <span className="lunar-hud-sample-site"> · {sampleLocationLabel}</span>}
              {experience && !sensor.enabled && <span className="lunar-hud-drag-hint"> · ドラッグで見渡す</span>}
            </span>
            {production ? <b role="status">{productionStatus}</b> : <span>SENSOR <b>{sensorLabels[sensor.status]}</b></span>}
        </div>
        <div className="lunar-hud-compass" aria-label="視線の方位">
          <div className="lunar-hud-compass-window" aria-hidden="true">
            <svg ref={tape} viewBox="-180 0 1080 31" className="lunar-hud-compass-tape" visibility="hidden">
              <path d={compassTicks} />
              {compassPoints.map(({ angle, label }) => (
                <text key={angle} x={angle * COMPASS_SCALE} y="14">{label}</text>
              ))}
            </svg>
          </div>
          <div className="lunar-hud-compass-readout">
            <strong ref={heading}>—</strong>
            <span ref={headingStatus}>方位を取得中</span>
          </div>
        </div>
      </header>

      <div className="lunar-hud-aim" ref={aim}>
        <svg ref={reticle} viewBox="0 0 160 160" aria-hidden="true" className="lunar-hud-reticle" fill="none">
          {found ? (
            <path className="lunar-hud-lock-ring" d="M55 55 A35 35 0 0 1 105 55 M105 105 A35 35 0 0 1 55 105" />
          ) : (
            <>
              <circle cx="80" cy="80" r="45" />
              <path d="M80 28v12m0 80v12M28 80h12m80 0h12M69 80h6m10 0h6m-11-11v6m0 10v6" />
            </>
          )}
          <circle className="lunar-hud-progress" ref={progressArc} cx="80" cy="80" r="55" pathLength="100"
            strokeDasharray="0 100" transform="rotate(-90 80 80)" />
          {animating && (
            <>
              <circle className="lunar-hud-completion" cx="80" cy="80" r="55" />
              <circle className="lunar-hud-ripple" cx="80" cy="80" r="55" />
            </>
          )}
          <g className="lunar-hud-guide" data-suppressed={phase !== 'SEARCHING' || !moonVisible || belowHorizon}>
            <g ref={arrow} opacity="0">
              <path className="lunar-hud-guide-outline" d="M-8-1 0-8 8-1M-8 7 0 0 8 7" />
              <path d="M-8-1 0-8 8-1M-8 7 0 0 8 7" />
            </g>
          </g>
        </svg>
        <div className="lunar-hud-aim-copy">
          <div className="lunar-hud-lock" role="status" hidden={!found}>
            <span>MOON FOUND</span>
            {animating && <span className="lunar-hud-confirm">月を捕捉しました</span>}
            <small>{experience ? '体験モード · 観賞モードへ移行します'
              : production ? drag ? 'ドラッグで見る · 観測記録の対象外' : '月に照準が合いました'
                : preview ? 'PREVIEW' : manual || drag ? 'SIMULATION · 描画上の月を捕捉' : '描画上の月を捕捉'}</small>
            {animating && <small>観賞用の拡大表示へ</small>}
          </div>
          <div className="lunar-hud-offset" hidden={found}>
            <span className="lunar-hud-label">{production ? acquiring ? '捕捉中' : '月までの角度'
              : acquiring ? 'ACQUIRING' : 'ANGLE TO MOON'}</span>
            <strong ref={offset}>—</strong>
            <span ref={instruction} className="lunar-hud-instruction">月の観測データを待っています</span>
          </div>
        </div>
      </div>

      <svg className="lunar-hud-side" width="14" height="128" viewBox="0 0 14 128" aria-hidden="true" fill="none">
        <path d="M14 1H8v126h6M8 16h6M8 32h6M8 48h6M0 64h14M8 80h6M8 96h6M8 112h6" />
      </svg>

      <footer className="lunar-hud-telemetry" hidden={found && !animating && !viewing}>
        <dl className="lunar-hud-measures">
          <div><dt>{production ? '方位角' : 'AZIMUTH'}</dt><dd>{moon ? `${moon.azimuth.toFixed(1)}°` : '—'}</dd></div>
          <div><dt>{production ? '高度' : 'ALTITUDE'}</dt><dd>{moon ? `${moon.altitude.toFixed(1)}°` : '—'}</dd></div>
          <div><dt>{production ? '輝面率' : 'ILLUMINATION'}</dt><dd>{moon ? `${(moon.fraction * 100).toFixed(1)}%` : '—'}</dd></div>
        </dl>
        {!production && <dl className="lunar-hud-source">
          <div><dt>OBSERVATION</dt><dd>{manual ? 'MANUAL' : 'LIVE'}</dd></div>
          <div><dt>LOCATION</dt><dd>{manual ? moon ? 'FIXED SITE' : 'INVALID SITE' : locationLabels[observation.status]}</dd></div>
          <div><dt>NORTH CORR.</dt><dd ref={correction}>—</dd></div>
        </dl>}
      </footer>
    </section>
  )
}
