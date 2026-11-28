import { ShaderMaterial } from 'three'

export type StarAppearance = {
  brightness: number
  maxSize: number
  glow: number
  distribution: number
}

export const DEFAULT_STAR_APPEARANCE: StarAppearance = {
  brightness: 1.2,
  maxSize: 4.4,
  glow: 0.7,
  distribution: 0.39,
}

const vertexShader = /* glsl */ `
  attribute float aBrightness;
  attribute float aSize;
  uniform float uBrightness;
  uniform float uMaxSize;
  uniform float uDistribution;
  uniform float uPixelRatio;
  varying float vBrightness;

  void main() {
    vBrightness = min(1.0, pow(aBrightness, uDistribution) * uBrightness);
    gl_PointSize = aSize * uMaxSize * uPixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uGlow;
  varying float vBrightness;

  void main() {
    vec2 offset = gl_PointCoord * 2.0 - 1.0;
    float radial = max(0.0, 1.0 - dot(offset, offset));
    float skirt = radial * radial;
    float core = skirt * radial;
    float halo = 0.3 * uGlow * vBrightness * skirt;
    float alpha = min(1.0, vBrightness * (core + halo));
    gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
  }
`

export function createStarMaterial() {
  const uniforms = {
    uBrightness: { value: DEFAULT_STAR_APPEARANCE.brightness },
    uMaxSize: { value: DEFAULT_STAR_APPEARANCE.maxSize },
    uGlow: { value: DEFAULT_STAR_APPEARANCE.glow },
    uDistribution: { value: DEFAULT_STAR_APPEARANCE.distribution },
    uPixelRatio: { value: 1 },
  }
  const material = new ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false,
  })
  return { material, uniforms }
}
