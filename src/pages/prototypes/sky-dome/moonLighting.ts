export type MoonLighting = {
  reflection: 'lambert' | 'lommel-seeliger'
  exposure: number
  earthshine: number
  glowStrength: number
  glowWidth: number
  softLimb: boolean
}

const legacy: MoonLighting = {
  reflection: 'lambert', exposure: 0, earthshine: 0.035, glowStrength: 0, glowWidth: 0.25, softLimb: false,
}
export const DEFAULT_MOON_LIGHTING: MoonLighting = {
  reflection: 'lommel-seeliger', exposure: 0.9, earthshine: 0.005, glowStrength: 0.07, glowWidth: 0.25, softLimb: true,
}

export const MOON_LIGHTING_PRESETS = {
  A: { label: 'A · 従来の月面描画', lighting: legacy },
  B: { label: 'B · 月面の露出を改善', lighting: { ...legacy, exposure: DEFAULT_MOON_LIGHTING.exposure } },
  C: { label: 'C · Lommel–Seeliger反射', lighting: { ...legacy, reflection: DEFAULT_MOON_LIGHTING.reflection } },
  D: { label: 'D · 調整済みの月面描画', lighting: DEFAULT_MOON_LIGHTING },
} satisfies Record<string, { label: string; lighting: MoonLighting }>
