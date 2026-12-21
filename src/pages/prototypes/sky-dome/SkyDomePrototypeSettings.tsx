import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import { INITIAL_FOV, INITIAL_PITCH, MAX_FOV, MIN_FOV, MIN_MOON_FOV } from './createSkyDome'
import { DEFAULT_LANDSCAPE } from './skyLandscape'
import type { LandscapeSettings } from './skyLandscape'
import { SkyLandscapeControls } from './SkyLandscapeControls'
import { DEFAULT_ATMOSPHERE_SETTINGS } from './skyAtmosphere'
import type { SkyAtmosphereSettings } from './skyAtmosphere'
import { SkyAtmosphereControls } from './SkyAtmosphereControls'
import { DEFAULT_PANORAMA_SETTINGS } from './skyPanorama'
import type { PanoramaResolution, PanoramaSettings, PanoramaStatus } from './skyPanorama'
import type { CatalogStatus, MagnitudeLimit } from './starCatalog'
import { CATALOG_SKY_PRESETS } from './starMaterial'
import type { CatalogSkyStyle, StarAppearance } from './starMaterial'
import { SkyMoonControls } from './SkyMoonControls'
import { DEFAULT_MOON_APPEARANCE } from './moonObservation'
import type { MoonAppearance, MoonObservation } from './moonObservation'
import type { MoonTextureStatus } from './skyMoon'
import { SkyObservationControls } from './SkyObservationControls'
import type { useSkyObservation } from './useSkyObservation'
import type { useSkySensor } from './useSkySensor'
import { discoveryReasons } from './moonDiscovery'
import type { DiscoveryPhase } from './moonDiscovery'
import type { MoonPresentation, PresentationAction } from './moonPresentation'
import type { LandscapeId } from './landscapeDefinitions'
import {
  angleText, APPEARANCE_CONTROLS, COMPARISONS, degrees, INITIAL_CATALOG_STYLE, INITIAL_COMPARISON,
  INITIAL_STAR_APPEARANCE, PANORAMA_CONTROLS, PANORAMA_MESSAGES, PANORAMA_RESOLUTIONS,
} from './skyDomeConfig'
import type { Comparison } from './skyDomeConfig'

export type PrototypeReadoutRefs = {
  fps: RefObject<HTMLElement | null>
  p95: RefObject<HTMLElement | null>
  points: RefObject<HTMLElement | null>
  rotation: RefObject<HTMLElement | null>
  sensorAngles: RefObject<HTMLElement | null>
  appliedNorth: RefObject<HTMLElement | null>
  sensorAccuracy: RefObject<HTMLElement | null>
  moonOffset: RefObject<HTMLElement | null>
  discoveryOffset: RefObject<HTMLElement | null>
  discoveryElapsed: RefObject<HTMLElement | null>
  discoveryPercent: RefObject<HTMLElement | null>
  discoveryEligibility: RefObject<HTMLElement | null>
  discoveryCount: RefObject<HTMLElement | null>
  limbAngle: RefObject<HTMLElement | null>
  fovLabel: RefObject<HTMLOutputElement | null>
  fovInput: RefObject<HTMLInputElement | null>
}

type Props = {
  settingsPanel: RefObject<HTMLDetailsElement | null>
  readouts: PrototypeReadoutRefs
  navigate: Navigate
  preview: 'auto' | 'SEARCHING' | 'FOUND'
  setPreview: (value: 'auto' | 'SEARCHING' | 'FOUND') => void
  hudPhase: DiscoveryPhase
  automatic: boolean
  presentation: MoonPresentation
  dispatchPresentation: Dispatch<PresentationAction>
  previewPresentation: (phase: 'DISCOVERY_ANIMATION' | 'VIEWING') => void
  sensor: ReturnType<typeof useSkySensor>
  observationState: ReturnType<typeof useSkyObservation>
  moonAppearance: MoonAppearance
  setMoonAppearance: Dispatch<SetStateAction<MoonAppearance>>
  moonObservation: MoonObservation | null
  moonStatus: MoonTextureStatus
  viewing: boolean
  animating: boolean
  onAimMoon: () => void
  onRetryMoon: () => void
  comparison: Comparison
  setComparison: (value: Comparison) => void
  usesCatalog: boolean
  selectedPreset: string
  selectSkyPreset: (key: string) => void
  enhancedAppearance: boolean
  catalogStyle: CatalogSkyStyle
  setCatalogStyle: Dispatch<SetStateAction<CatalogSkyStyle>>
  catalogStatus: CatalogStatus
  onRetryCatalog: () => void
  panorama: PanoramaSettings
  setPanorama: Dispatch<SetStateAction<PanoramaSettings>>
  panoramaStatus: PanoramaStatus
  showsPanorama: boolean
  maxTextureSize: number | null
  onRetryPanorama: () => void
  onSetFov: (fov: number) => void
  onResetView: () => void
  landscape: LandscapeSettings
  landscapeId: LandscapeId
  setLandscape: Dispatch<SetStateAction<LandscapeSettings>>
  atmosphere: SkyAtmosphereSettings
  setAtmosphere: Dispatch<SetStateAction<SkyAtmosphereSettings>>
  appearance: StarAppearance
  setAppearance: Dispatch<SetStateAction<StarAppearance>>
  onExportSettings: () => void
  showHud: boolean
  skyDescription: ReactNode
}

export function SkyDomePrototypeSettings({
  settingsPanel,
  readouts,
  navigate,
  preview,
  setPreview,
  hudPhase,
  automatic,
  presentation,
  dispatchPresentation,
  previewPresentation,
  sensor,
  observationState,
  moonAppearance,
  setMoonAppearance,
  moonObservation,
  moonStatus,
  viewing,
  animating,
  onAimMoon,
  onRetryMoon,
  comparison,
  setComparison,
  usesCatalog,
  selectedPreset,
  selectSkyPreset,
  enhancedAppearance,
  catalogStyle,
  setCatalogStyle,
  catalogStatus,
  onRetryCatalog,
  panorama,
  setPanorama,
  panoramaStatus,
  showsPanorama,
  maxTextureSize,
  onRetryPanorama,
  onSetFov,
  onResetView,
  landscape,
  landscapeId,
  setLandscape,
  atmosphere,
  setAtmosphere,
  appearance,
  setAppearance,
  onExportSettings,
  showHud,
  skyDescription,
}: Props) {
  const { magnitude, distribution, minimumSize } = catalogStyle

  return (
    <details className="sky-dome-controls" ref={settingsPanel}>
      <summary>視点・描画設定</summary>
      <div className="sky-dome-settings">
        <dl className="sky-dome-readout">
          <div><dt title="直近の操作中の計測値">FPS</dt><dd ref={readouts.fps}>—</dd></div>
          <div><dt>星の描画数</dt><dd ref={readouts.points}>—</dd></div>
          <div><dt>左右角 / 上下角</dt><dd ref={readouts.rotation}>0° / {degrees(INITIAL_PITCH)}</dd></div>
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
            <div><dt>発見判定</dt><dd ref={readouts.discoveryEligibility}>無効 · {discoveryReasons.observation}</dd></div>
            <div><dt>月までの角度差</dt><dd ref={readouts.discoveryOffset}>—</dd></div>
            <div><dt>連続捕捉時間</dt><dd ref={readouts.discoveryElapsed}>0.00 s</dd></div>
            <div><dt>捕捉進捗</dt><dd ref={readouts.discoveryPercent}>0%</dd></div>
            <div><dt>自動発見回数</dt><dd ref={readouts.discoveryCount}>0</dd></div>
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
            <div><dt>方位角 / 高度 / ロール</dt><dd ref={readouts.sensorAngles}>—</dd></div>
            <div><dt>真北補正（保存値 / 適用中）</dt><dd>{angleText(sensor.correction)} / <span ref={readouts.appliedNorth}>—</span></dd></div>
            <div><dt>コンパス精度</dt><dd ref={readouts.sensorAccuracy}>端末報告なし</dd></div>
            <div><dt>月までの角度差</dt><dd ref={readouts.moonOffset}>—</dd></div>
            <div><dt>描画間隔 p95</dt><dd ref={readouts.p95}>—</dd></div>
          </dl>
          <AppLink to="/prototypes/sky-dome/calibration" navigate={navigate}>方位をキャリブレーション</AppLink>
        </section>
        <SkyObservationControls {...observationState} />
        <SkyMoonControls site={observationState.mode === 'manual' ? observationState.manualSite : null}
          setSite={observationState.setManualSite} appearance={moonAppearance}
          setAppearance={setMoonAppearance} observation={moonObservation} limbAngle={readouts.limbAngle} status={moonStatus} sensorMode={sensor.enabled}
          sizeLocked={viewing || animating}
          aim={onAimMoon} retry={onRetryMoon} />
        <label className="sky-dome-select">
          比較モード
          <select id="sky-dome-comparison" value={comparison}
            onChange={event => setComparison(event.currentTarget.value as Comparison)}>
            {Object.entries(COMPARISONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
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
                  const nextMagnitude = Number(event.currentTarget.value) as MagnitudeLimit
                  setCatalogStyle(current => ({ ...current, magnitude: nextMagnitude }))
                }}>
                <option value={6}>6等級まで</option>
                <option value={7}>7等級まで</option>
                <option value={8}>8等級まで</option>
              </select>
            </label>
          </>
        )}
        <div role="status" className="sky-dome-panorama-status">
          {comparison === 'C' && !panorama.visible ? '天の川は非表示です。' :
            panoramaStatus === 'failed' && comparison !== 'A' ? '天の川の画像を読み込めませんでした。' :
            panoramaStatus === 'unsupported' && comparison !== 'A' ? 'このテクスチャ解像度に対応していません。' :
            PANORAMA_MESSAGES[panoramaStatus]}
          {usesCatalog && catalogStatus === 'loading' && <div>実恒星データを読み込み中です。</div>}
          {usesCatalog && catalogStatus === 'failed' && <div>実恒星データを読み込めませんでした。</div>}
        </div>
        {usesCatalog && catalogStatus === 'failed' && (
          <button type="button" onClick={onRetryCatalog}>恒星データを再読み込み</button>
        )}
        {panoramaStatus === 'failed' && (
          <button type="button" onClick={onRetryPanorama}>画像を再読み込み</button>
        )}
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-fov">垂直視野角</label>
          <output ref={readouts.fovLabel} htmlFor="sky-dome-fov">{degrees(INITIAL_FOV)}</output>
          <input ref={readouts.fovInput} id="sky-dome-fov" type="range" min={moonAppearance.visible ? MIN_MOON_FOV : MIN_FOV} max={MAX_FOV} step={1}
            defaultValue={INITIAL_FOV} onInput={event => onSetFov(event.currentTarget.valueAsNumber)} />
        </div>
        <button type="button" disabled={sensor.enabled} onClick={onResetView}>視点をリセット</button>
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
              {PANORAMA_RESOLUTIONS.map(({ width, label }) => (
                <option key={width} value={width} disabled={maxTextureSize !== null && maxTextureSize < width}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {maxTextureSize !== null && <p>端末の最大テクスチャ幅 {maxTextureSize.toLocaleString('ja-JP')} px</p>}
          {PANORAMA_CONTROLS.map(({ key, label, min, max }) => {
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
          {APPEARANCE_CONTROLS.map(({ key, label, min, max, step, digits, unit }) => {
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
                  const nextMinimum = event.currentTarget.valueAsNumber
                  setCatalogStyle(current => ({ ...current, minimumSize: nextMinimum }))
                }} />
            </div>
          )}
        </details>
        <button type="button" onClick={onExportSettings}>描画設定のJSONを保存</button>
        <button type="button" onClick={() => {
          setPanorama(DEFAULT_PANORAMA_SETTINGS)
          setAppearance(INITIAL_STAR_APPEARANCE)
          setAtmosphere(DEFAULT_ATMOSPHERE_SETTINGS)
          setLandscape(DEFAULT_LANDSCAPE)
          setComparison(INITIAL_COMPARISON)
          setCatalogStyle(INITIAL_CATALOG_STYLE)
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
    </details>
  )
}
