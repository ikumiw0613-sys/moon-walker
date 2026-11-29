export type MoonLighting = {
  reflection: 'lambert' | 'lommel-seeliger'
  exposure: number
  earthshine: number
  brightness: number
  emissiveStrength: number
  glowStrength: number
  glowWidth: number
  captureGlowMultiplier: number
  softLimb: boolean
}

const legacy: MoonLighting = {
  reflection: 'lambert',
  exposure: 0,
  earthshine: 0.035,
  brightness: 1,
  emissiveStrength: 0,
  glowStrength: 0,
  glowWidth: 0.25,
  captureGlowMultiplier: 1,
  softLimb: false,
}
export const DEFAULT_MOON_LIGHTING: MoonLighting = {
  reflection: 'lommel-seeliger',
  exposure: 0.9,
  earthshine: 0.005,
  brightness: 1,
  emissiveStrength: 0,
  glowStrength: 0.07,
  glowWidth: 0.25,
  captureGlowMultiplier: 1,
  softLimb: true,
}
export const ENHANCED_MOON_LIGHTING: MoonLighting = {
  reflection: 'lommel-seeliger',
  exposure: 0.9,
  earthshine: 0.005,
  brightness: 1.35,
  emissiveStrength: 0.35,
  glowStrength: 0.42,
  glowWidth: 1.8,
  captureGlowMultiplier: 1.65,
  softLimb: true,
}

export const MOON_LIGHTING_PRESETS = {
  A: { label: 'A · 従来の月面描画', lighting: legacy },
  B: { label: 'B · 月面の露出を改善', lighting: { ...legacy, exposure: DEFAULT_MOON_LIGHTING.exposure } },
  C: { label: 'C · Lommel–Seeliger反射', lighting: { ...legacy, reflection: DEFAULT_MOON_LIGHTING.reflection } },
  D: { label: 'D · Natural Sky（調整済み）', lighting: DEFAULT_MOON_LIGHTING },
  E: { label: 'E · Enhanced Sky（発光強化）', lighting: ENHANCED_MOON_LIGHTING },
} satisfies Record<string, { label: string; lighting: MoonLighting }>
