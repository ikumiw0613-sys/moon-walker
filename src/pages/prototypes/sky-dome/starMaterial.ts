import { ShaderMaterial } from 'three'

export type StarAppearance = {
  brightness: number
  maxSize: number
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
  glow: 0.7,
  distribution: 0.39,
  colorStrength: 0.65,
  haloStrength: 0.45,
  haloWidth: 0.85,
  colorEnabled: true,
}

const vertexShader = /* glsl */ `
  attribute float aBrightness;
  attribute float aSize;
  attribute vec3 aStarColor;
  uniform float uBrightness;
  uniform float uMaxSize;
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

  void main() {
    vBrightness = min(1.0, pow(aBrightness, uDistribution) * uBrightness);
    float brightStar = smoothstep(0.045, 0.45, aBrightness);
    vStarColor = mix(vec3(1.0), aStarColor, brightStar * uColorStrength * uColorEnabled);
    vHalo = 0.28 * uHaloStrength * brightStar;
    // Grow the sprite around the core to leave room for the outer fade.
    vCoreScale = 1.0 + uHaloWidth * brightStar * min(1.0, 2.0 * uHaloStrength);
    gl_PointSize = aSize * uMaxSize * uPixelRatio * vCoreScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uGlow;
  varying float vBrightness;
  varying vec3 vStarColor;
  varying float vCoreScale;
  varying float vHalo;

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
    gl_FragColor = vec4(vStarColor, alpha);
    #include <colorspace_fragment>
  }
`

export function createStarMaterial() {
  const uniforms = {
    uBrightness: { value: DEFAULT_STAR_APPEARANCE.brightness },
    uMaxSize: { value: DEFAULT_STAR_APPEARANCE.maxSize },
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
