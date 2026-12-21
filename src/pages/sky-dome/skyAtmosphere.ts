import { Color, MathUtils } from 'three'

export type SkyAtmosphereSettings = {
  enabled: boolean
  zenith: string
  horizon: string
  blue: number
  brightness: number
  warm: number
  spread: number
  extinction: number
}

export const ATMOSPHERE_PRESETS = [
  {
    name: 'Deep Night',
    settings: {
      enabled: true, zenith: '#030817', horizon: '#172942', blue: 0.22,
      brightness: 0.65, warm: 0.06, spread: 0.39, extinction: 0.56,
    },
  },
  {
    name: 'Blue Night',
    settings: {
      enabled: true, zenith: '#06132d', horizon: '#214268', blue: 0.62,
      brightness: 0.78, warm: 0.08, spread: 0.65, extinction: 0.70,
    },
  },
  {
    name: 'Urban Night',
    settings: {
      enabled: true, zenith: '#080f20', horizon: '#343327', blue: 0.16,
      brightness: 0.76, warm: 0.58, spread: 0.49, extinction: 0.84,
    },
  },
] as const satisfies readonly { name: string; settings: SkyAtmosphereSettings }[]

export const DEFAULT_ATMOSPHERE_SETTINGS: SkyAtmosphereSettings = ATMOSPHERE_PRESETS[0].settings

export function createAtmosphereUniforms() {
  return {
    uAtmosphereEnabled: { value: false },
    uHazeWidth: { value: 0.4 },
    uStarExtinction: { value: 0 },
    uZenithLight: { value: new Color(0) },
    uHorizonLight: { value: new Color(0) },
    uWarmLight: { value: new Color(0) },
  }
}

export type AtmosphereUniforms = ReturnType<typeof createAtmosphereUniforms>

export function updateAtmosphereUniforms(uniforms: AtmosphereUniforms, settings: SkyAtmosphereSettings) {
  uniforms.uAtmosphereEnabled.value = settings.enabled
  uniforms.uHazeWidth.value = Math.sin(MathUtils.degToRad(MathUtils.lerp(10, 50, settings.spread)))
  uniforms.uStarExtinction.value = settings.extinction

  // The color inputs are sRGB. Three.js decodes them into linear light in Color.set().
  const zenith = uniforms.uZenithLight.value.set(settings.zenith)
  zenith.b += 0.003 * settings.blue
  const horizon = uniforms.uHorizonLight.value.set(settings.horizon)
  horizon.g += 0.009 * settings.blue
  horizon.b += 0.026 * settings.blue
  horizon.multiplyScalar(settings.brightness)
  uniforms.uWarmLight.value.setRGB(0.078, 0.027, 0.004).multiplyScalar(settings.warm * settings.brightness)
}

// World-space unit Y is sin(altitude) and zero at the horizon.
export const atmosphereFunctions = /* glsl */ `
  uniform bool uAtmosphereEnabled;
  uniform float uHazeWidth;
  uniform float uStarExtinction;

  float horizonHaze(float altitudeSine) {
    return 1.0 - smoothstep(0.0, uHazeWidth, abs(altitudeSine));
  }

  float starTransmission(float haze) {
    return 1.0 - uStarExtinction * (0.04 + 0.90 * haze);
  }
`
