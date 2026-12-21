import type { PanoramaStatus } from './skyPanorama'
import { CATALOG_SKY_PRESETS, DEFAULT_STAR_APPEARANCE, ENHANCED_STAR_APPEARANCE } from './starMaterial'
import type { StarAppearance } from './starMaterial'
import { ACTUAL_MOON_RENDER_SCALE } from './skyMoon'
import { DEFAULT_MOON_APPEARANCE } from './moonObservation'
import type { MoonAppearance } from './moonObservation'

export const APPEARANCE_CONTROLS = [
  { key: 'brightness', label: '恒星点群の明るさ', min: 0.4, max: 3.0, step: 0.1, digits: 1, unit: '倍' },
  { key: 'maxSize', label: '星の最大サイズ', min: 2.8, max: 8.0, step: 0.1, digits: 1, unit: ' px' },
  { key: 'glow', label: '発光の強さ', min: 0, max: 1.8, step: 0.1, digits: 1, unit: '' },
  { key: 'distribution', label: '描画輝度の指数', min: 0.25, max: 0.75, step: 0.01, digits: 2, unit: '' },
  { key: 'colorStrength', label: '恒星色の強さ', min: 0, max: 1, step: 0.01, digits: 2, unit: '' },
  { key: 'haloStrength', label: 'ハローの強さ', min: 0, max: 1.25, step: 0.05, digits: 2, unit: '' },
  { key: 'haloWidth', label: 'ハローの広がり', min: 0, max: 1.5, step: 0.05, digits: 2, unit: '' },
] as const

export const PANORAMA_CONTROLS = [
  { key: 'brightness', label: 'テクスチャの明るさ', min: 0.15, max: 2 },
  { key: 'contrast', label: 'テクスチャのコントラスト', min: 0.7, max: 1.5 },
] as const

export const PANORAMA_RESOLUTIONS = [
  { width: 1024, label: '1024 × 512（軽量）' },
  { width: 2048, label: '2048 × 1024（標準候補）' },
  { width: 4096, label: '4096 × 2048（高画質候補）' },
] as const

export const PANORAMA_MESSAGES = {
  hidden: '',
  loading: '天の川の画像を読み込み中です。',
  ready: '',
  failed: '画像を読み込めなかったため、恒星点群を表示しています。',
  unsupported: 'この解像度に対応していないため、恒星点群を表示しています。',
} satisfies Record<PanoramaStatus, string>

export const COMPARISONS = {
  A: 'A · 従来のESO写真と仮恒星',
  B: 'B · 実恒星Pointsのみ',
  C: 'C · 赤道座標の天の川背景のみ',
  D: 'D · 実恒星Pointsと天の川背景',
} as const

export type Comparison = keyof typeof COMPARISONS
export const INITIAL_COMPARISON: Comparison = 'D'
export const INITIAL_CATALOG_STYLE = CATALOG_SKY_PRESETS.enhanced.style
export const INITIAL_STAR_APPEARANCE: StarAppearance = {
  ...ENHANCED_STAR_APPEARANCE,
  distribution: DEFAULT_STAR_APPEARANCE.distribution,
  minimumSize: DEFAULT_STAR_APPEARANCE.minimumSize,
}

export function writeText(element: HTMLElement | null, value: string) {
  if (element && element.textContent !== value) element.textContent = value
}

export function degrees(value: number) {
  return `${Math.round(value)}°`
}

export function angleText(value: number | null) {
  return value == null ? '—' : `${value.toFixed(1)}°`
}

export function productionMoonSizing(moonScale: number): Pick<MoonAppearance, 'size' | 'magnification'> {
  return moonScale > 1
    ? { size: 'enhanced', magnification: ACTUAL_MOON_RENDER_SCALE * moonScale }
    : { size: 'actual', magnification: DEFAULT_MOON_APPEARANCE.magnification }
}
