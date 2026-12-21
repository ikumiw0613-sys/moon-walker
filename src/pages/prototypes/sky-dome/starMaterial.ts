import { ShaderMaterial } from 'three'
import { atmosphereFunctions } from './skyAtmosphere'
import type { AtmosphereUniforms } from './skyAtmosphere'
import type { MagnitudeLimit } from './starCatalog'

export type StarAppearance = {
  brightness: number
  maxSize: number
  minimumSize: number
  glow: number
  distribution: number
  colorStrength: number
  haloStrength: number
  haloWidth: number
  colorEnabled: boolean
}

export const DEFAULT_STAR_APPEARANCE: StarAppearance = {
  brightness: 1.2,
  maxSize: 4.4,
  minimumSize: 0,
  glow: 0.7,
  distribution: 0.39,
  colorStrength: 0.65,
  haloStrength: 0.45,
  haloWidth: 0.85,
  colorEnabled: true,
}

export const ENHANCED_STAR_APPEARANCE: StarAppearance = {
  brightness: 2.6,
  maxSize: 7.0,
  minimumSize: 1.15,
  glow: 1.35,
  distribution: 0.42,
  colorStrength: 0.72,
  haloStrength: 0.55,
  haloWidth: 1.05,
  colorEnabled: true,
}

export type CatalogSkyStyle = Pick<StarAppearance, 'distribution' | 'minimumSize'> & { magnitude: MagnitudeLimit }

export const CATALOG_SKY_PRESETS = {
  natural: {
    name: 'Natural Sky',
    appearance: DEFAULT_STAR_APPEARANCE,
    style: { distribution: DEFAULT_STAR_APPEARANCE.distribution, minimumSize: DEFAULT_STAR_APPEARANCE.minimumSize, magnitude: 6 },
    moonScale: 1,
  },
  enhanced: {
    name: 'Enhanced Sky',
    appearance: ENHANCED_STAR_APPEARANCE,
    style: { distribution: ENHANCED_STAR_APPEARANCE.distribution, minimumSize: ENHANCED_STAR_APPEARANCE.minimumSize, magnitude: 8 },
    moonScale: 2,
  },
} as const satisfies Record<string, { name: string; appearance: StarAppearance; style: CatalogSkyStyle; moonScale: number }>

const vertexShader = /* glsl */ `
  attribute float aBrightness;
  attribute float aSize;
  attribute vec3 aStarColor;
  uniform float uBrightness;
  uniform float uMaxSize;
  uniform float uMinimumSize;
  uniform float uDistribution;
  uniform float uPixelRatio;
  uniform float uColorStrength;
  uniform float uHaloStrength;
  uniform float uHaloWidth;
  uniform float uColorEnabled;
  varying float vBrightness;
  varying vec3 vStarColor;
  varying float vCoreScale;
  varying float vHalo;
  varying float vTransmission;
  ${atmosphereFunctions}

  void main() {
    vBrightness = min(1.0, pow(aBrightness, uDistribution) * uBrightness);
    float brightStar = smoothstep(0.04, 0.40, aBrightness);
    vStarColor = mix(vec3(1.0), aStarColor, brightStar * uColorStrength * uColorEnabled);
    vHalo = 0.28 * uHaloStrength * brightStar;
    vTransmission = 1.0;
    if (uAtmosphereEnabled) {
      float altitudeSine = normalize(mat3(modelMatrix) * position).y;
      vTransmission = starTransmission(horizonHaze(altitudeSine));
    }
    // Grow the sprite around the core to leave room for the outer fade.
    vCoreScale = 1.0 + uHaloWidth * brightStar * min(1.0, 2.0 * uHaloStrength);
    gl_PointSize = max(aSize * uMaxSize * uPixelRatio * vCoreScale, uMinimumSize * uPixelRatio);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uGlow;
  varying float vBrightness;
  varying vec3 vStarColor;
  varying float vCoreScale;
  varying float vHalo;
  varying float vTransmission;

  void main() {
    vec2 offset = gl_PointCoord * 2.0 - 1.0;
    float radiusSquared = dot(offset, offset);
    float coreRadial = max(0.0, 1.0 - radiusSquared * vCoreScale * vCoreScale);
    float skirt = coreRadial * coreRadial;
    float core = skirt * coreRadial;
    float innerGlow = 0.3 * uGlow * vBrightness * skirt;
    float haloRadial = max(0.0, 1.0 - radiusSquared);
    float halo = vHalo * haloRadial * haloRadial;
    float alpha = min(1.0, vBrightness * (core + innerGlow + halo));
    vec3 starColor = mix(vStarColor, vec3(1.0), core * 0.42);
    gl_FragColor = vec4(starColor, alpha * vTransmission);
    #include <colorspace_fragment>
  }
`

export function createStarMaterial(atmosphere: AtmosphereUniforms) {
  const uniforms = {
    uAtmosphereEnabled: atmosphere.uAtmosphereEnabled,
    uHazeWidth: atmosphere.uHazeWidth,
    uStarExtinction: atmosphere.uStarExtinction,
    uBrightness: { value: DEFAULT_STAR_APPEARANCE.brightness },
    uMaxSize: { value: DEFAULT_STAR_APPEARANCE.maxSize },
    uMinimumSize: { value: DEFAULT_STAR_APPEARANCE.minimumSize },
    uGlow: { value: DEFAULT_STAR_APPEARANCE.glow },
    uDistribution: { value: DEFAULT_STAR_APPEARANCE.distribution },
    uPixelRatio: { value: 1 },
    uColorStrength: { value: DEFAULT_STAR_APPEARANCE.colorStrength },
    uHaloStrength: { value: DEFAULT_STAR_APPEARANCE.haloStrength },
    uHaloWidth: { value: DEFAULT_STAR_APPEARANCE.haloWidth },
    uColorEnabled: { value: Number(DEFAULT_STAR_APPEARANCE.colorEnabled) },
  }
  const material = new ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false,
  })
  return { material, uniforms }
}

export type StarUniforms = ReturnType<typeof createStarMaterial>['uniforms']
