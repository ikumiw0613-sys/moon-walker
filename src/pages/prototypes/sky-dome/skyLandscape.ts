import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Points, ShaderMaterial } from 'three'
import type { AtmosphereUniforms } from './skyAtmosphere'
import { createSeededRandom } from './starPositions'

export const DEFAULT_LANDSCAPE = {
  terrain: true, height: 1, brightness: 1, haze: 0.6,
  lights: true, density: 0.7, lightBrightness: 0.75,
}

export type LandscapeSettings = typeof DEFAULT_LANDSCAPE

const TAU = 2 * Math.PI
const SEGMENTS = 768
const RIDGE_WEIGHTS = [0.43, 0.30, 0.19, 0.08] as const
const PROFILES = [
  { radius: 26, max: 3.3, seed: 0x76ec8a91, color: 0x080c13, mist: 0.012 },
  { radius: 43, max: 4.8, seed: 0x9c3820a1, color: 0x111925, mist: 0.09 },
  { radius: 68, max: 6.4, seed: 0x9b702afd, color: 0x1b2534, mist: 0.22 },
] as const

export function createRidge(seed: number, maximum: number) {
  const random = createSeededRandom(seed)
  const octaves = [7, 19, 43, 97].map(count => Array.from({ length: count }, () => random()))
  return (turn: number) => {
    const phase = turn - Math.floor(turn)
    let value = 0
    for (let octave = 0; octave < octaves.length; octave += 1) {
      const samples = octaves[octave]
      const x = phase * samples.length
      const i = Math.floor(x)
      const t = x - i
      const a = samples[i]
      const b = samples[(i + 1) % samples.length]
      value += (a + (b - a) * t * t * (3 - 2 * t)) * RIDGE_WEIGHTS[octave]
    }
    return maximum * Math.max(0.025, Math.min(0.99, (value - 0.16) * 1.42)) ** 1.22
  }
}

function ridgeHeight(radius: number, altitude: number) {
  return radius * Math.tan(altitude * Math.PI / 180)
}

function mountainGeometry(radius: number, ridge: ReturnType<typeof createRidge>) {
  const positions: number[] = [0, -radius, 0]
  const indices: number[] = []
  for (let i = 0; i < SEGMENTS; i += 1) {
    const turn = i / SEGMENTS
    const x = Math.sin(turn * TAU) * radius
    const z = -Math.cos(turn * TAU) * radius
    positions.push(x, ridgeHeight(radius, ridge(turn)), z, x, -radius, z)
    const top = 1 + i * 2
    const next = 1 + ((i + 1) % SEGMENTS) * 2
    indices.push(top, top + 1, next, next, top + 1, next + 1, top + 1, 0, next + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  return geometry
}

function createLights(radius: number, ridge: ReturnType<typeof createRidge>) {
  const random = createSeededRandom(0x0ca9f915)
  const centers = [0.022, 0.14, 0.32, 0.56, 0.72, 0.96]
  const counts = [75, 32, 68, 44, 23, 67]
  const positions: number[] = []
  const variations: number[] = []
  for (const [index, center] of centers.entries()) {
    for (let j = 0; j < counts[index]; j += 1) {
      const turn = center + (random() + random() + random() - 1.5) * 0.049
      const altitude = ridge(turn) - (0.28 + random() ** 1.65 * 1.75)
      positions.push(Math.sin(turn * TAU) * radius, ridgeHeight(radius, altitude), -Math.cos(turn * TAU) * radius)
      variations.push(random(), 0.46 + random() ** 2 * 0.54, random())
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('aVariation', new BufferAttribute(new Float32Array(variations), 3))
  const uniforms = {
    uDpr: { value: 1 }, uDensity: { value: 0 }, uBrightness: { value: 0 },
    uAmber: { value: new Color(0xffbd82) }, uPale: { value: new Color(0xffe6bf) },
  }
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec3 aVariation;
      uniform float uDpr, uDensity, uBrightness;
      varying float vLight, vTint;
      void main() {
        vLight = step(aVariation.x, uDensity) * aVariation.y * uBrightness;
        vTint = aVariation.z;
        gl_PointSize = (1.15 + aVariation.y * 1.75) * uDpr;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uAmber, uPale;
      varying float vLight, vTint;
      void main() {
        float shape = max(0.0, 1.0 - length(gl_PointCoord * 2.0 - 1.0));
        gl_FragColor = vec4(mix(uAmber, uPale, vTint), shape * shape * vLight);
        #include <colorspace_fragment>
      }
    `,
  })
  return new Points(geometry, material)
}

export function createSkyLandscape(atmosphere: AtmosphereUniforms) {
  const group = new Group()
  const ridges = PROFILES.map((profile, index) => {
    const ridge = createRidge(profile.seed, profile.max)
    if (index !== 2) return ridge
    // A low distant shoulder above the central valley leaves part of its settlement visible.
    return (turn: number) => Math.min(profile.max, ridge(turn) + 1.65 * Math.max(0, Math.cos(turn * TAU)) ** 4)
  })
  const layers = PROFILES.map((profile, index) => {
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color(profile.color) },
        uBrightness: { value: 1 }, uHaze: { value: 0 },
        uHorizonLight: atmosphere.uHorizonLight, uWarmLight: atmosphere.uWarmLight,
        uAtmosphereEnabled: atmosphere.uAtmosphereEnabled,
      },
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vPosition;
        void main() {
          vPosition = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uHorizonLight, uWarmLight;
        uniform float uBrightness, uHaze;
        uniform bool uAtmosphereEnabled;
        varying vec3 vPosition;
        void main() {
          float slope = smoothstep(-20.0, 3.0, vPosition.y);
          float contour = sin(vPosition.x * 0.22 + vPosition.z * 0.31 + vPosition.y * 0.45);
          vec3 rock = uColor * uBrightness * (0.42 + 0.58 * slope + 0.065 * contour * slope);
          vec3 air = uAtmosphereEnabled ? uHorizonLight + uWarmLight : vec3(0.01, 0.016, 0.027);
          gl_FragColor = vec4(rock + air * (uHaze * slope), 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
    const mesh = new Mesh(mountainGeometry(profile.radius, ridges[index]), material)
    mesh.renderOrder = -4 + index
    group.add(mesh)
    return mesh
  })
  const lights = createLights(PROFILES[2].radius - 0.35, ridges[2])
  lights.renderOrder = 2
  group.add(lights)

  return {
    group,
    setDpr(value: number) { lights.material.uniforms.uDpr.value = value },
    update(settings: LandscapeSettings) {
      group.visible = settings.terrain
      group.scale.y = settings.height
      lights.visible = settings.lights && settings.density > 0 && settings.lightBrightness > 0
      lights.material.uniforms.uDensity.value = settings.density
      lights.material.uniforms.uBrightness.value = settings.lightBrightness
      for (const [index, mesh] of layers.entries()) {
        mesh.material.uniforms.uBrightness.value = settings.brightness
        mesh.material.uniforms.uHaze.value = PROFILES[index].mist * settings.haze
      }
    },
    dispose() {
      for (const object of [...layers, lights]) {
        object.geometry.dispose()
        object.material.dispose()
      }
    },
  }
}
