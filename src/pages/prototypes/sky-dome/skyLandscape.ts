import { BackSide, BufferAttribute, BufferGeometry, Color, Group, MathUtils, Mesh, Points, ShaderMaterial, SphereGeometry, Vector4 } from 'three'
import type { MoonObservation } from './moonObservation'
import type { AtmosphereUniforms } from './skyAtmosphere'
import { createSeededRandom } from './starPositions'

export const DEFAULT_LANDSCAPE = {
  terrain: true, height: 1, brightness: 1, haze: 0.6,
  lights: true, density: 0.7, lightBrightness: 0.75,
  clouds: true, cloudDensity: 0.68,
}

export type LandscapeSettings = typeof DEFAULT_LANDSCAPE

const TAU = 2 * Math.PI
const SEGMENTS = 768
const RIDGE_WEIGHTS = [0.43, 0.30, 0.19, 0.08] as const
const PROFILES = [
  { radius: 26, max: 3.3, seed: 0x76ec8a91, color: 0x0a1322, mist: 0.012 },
  { radius: 43, max: 4.8, seed: 0x9c3820a1, color: 0x152139, mist: 0.09 },
  { radius: 68, max: 6.4, seed: 0x9b702afd, color: 0x223047, mist: 0.22 },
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

export function createOceanLandscape(atmosphere: AtmosphereUniforms) {
  // The camera rotates at the origin. An inward-facing lower hemisphere covers
  // every downward ray while keeping the waterline at zero altitude.
  const geometry = new SphereGeometry(24, 64, 8, 0, TAU, Math.PI / 2, Math.PI / 2)
  // West/north unit vector, sine of lunar altitude, and reflection intensity.
  const moonlight = new Vector4(0, 0, 0, 0)
  const material = new ShaderMaterial({
    side: BackSide,
    toneMapped: false,
    uniforms: {
      uDeep: { value: new Color(0x091625) }, uFarWater: { value: new Color(0x16374e) },
      uMoonlight: { value: moonlight },
      uBrightness: { value: 1 }, uHaze: { value: 0.6 },
      uHorizonLight: atmosphere.uHorizonLight, uWarmLight: atmosphere.uWarmLight,
      uAtmosphereEnabled: atmosphere.uAtmosphereEnabled,
    },
    vertexShader: /* glsl */ `
      varying vec3 vPosition;
      void main() {
        vPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPosition;
      uniform vec3 uDeep, uFarWater, uHorizonLight, uWarmLight;
      uniform vec4 uMoonlight;
      uniform float uBrightness, uHaze;
      uniform bool uAtmosphereEnabled;
      void main() {
        vec3 direction = normalize(vPosition);
        float depth = max(0.0, -direction.y);
        // Perspective compresses the crests toward the horizon. Two crossed
        // swells warp the spacing and break each crest into shorter packets.
        float band = 30.0 * log2(1.0 + 24.0 * depth);
        float swell = sin(band * 0.27 + dot(direction.xz, vec2(36.0, 23.0)));
        float cross = sin(band * 0.19 + dot(direction.xz, vec2(-52.0, 39.0)));
        float phase = band + 2.8 * swell + 1.6 * cross;
        float finePhase = band * 2.16 + dot(direction.xz, vec2(122.0, -105.0)) + 2.0 * swell - 1.65 * cross;
        float broad = sin(phase) * (1.0 - smoothstep(0.7, 2.1, fwidth(phase)));
        float fine = sin(finePhase) * (1.0 - smoothstep(0.65, 1.85, fwidth(finePhase)));
        float waves = broad * (0.37 + 0.15 * cross) + fine * (0.41 + 0.14 * swell);
        float distanceShade = 1.0 - smoothstep(0.0, 0.47, depth);
        vec3 water = mix(uDeep, uFarWater, distanceShade) * (1.0 + waves * 0.23);

        float haze = 1.0 - smoothstep(0.0, 0.07, depth);
        vec3 horizon = uAtmosphereEnabled ? uHorizonLight + uWarmLight : uDeep;
        water = mix(water * uBrightness, horizon, haze * (0.43 + uHaze * 0.29));

        if (uMoonlight.w > 0.0) {
          float across = abs(dot(direction.xz, vec2(uMoonlight.y, -uMoonlight.x)));
          float toward = step(0.0, dot(direction.xz, uMoonlight.xy));
          float highMoon = smoothstep(0.07, 0.84, uMoonlight.z);
          float width = (0.026 + 0.32 * depth) * mix(1.10, 0.42, highMoon);
          float acrossFade = 1.0 - smoothstep(width * 0.21, width, across);
          float reach = mix(0.46, 0.13, highMoon);
          float start = mix(0.001, 0.018, highMoon);
          float alongFade = smoothstep(start, start + 0.043, depth) * (1.0 - smoothstep(reach * 0.42, reach, depth));
          float crests = smoothstep(-0.17, 0.73, waves);
          float flecks = mix(0.14, 1.0, smoothstep(-0.36, 0.66, fine));
          float trail = toward * acrossFade * alongFade * crests * flecks * (1.0 - haze * 0.52);
          water += vec3(0.78, 0.88, 1.0) * (uMoonlight.w * trail);
        }
        gl_FragColor = vec4(water, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = -4
  return {
    mesh,
    setMoon(observation: Pick<MoonObservation, 'azimuth' | 'altitude' | 'fraction'> | null) {
      if (!observation) { moonlight.w = 0; return }
      const { azimuth, altitude, fraction } = observation
      if (!Number.isFinite(azimuth) || !(altitude > 0 && altitude <= 90) || !Number.isFinite(fraction)) {
        moonlight.w = 0
        return
      }
      const bearing = MathUtils.degToRad(azimuth)
      const intensity = 0.091 * MathUtils.clamp(fraction, 0, 1) ** 0.55 * MathUtils.smoothstep(altitude, 0, 2)
      moonlight.set(-Math.sin(bearing), Math.cos(bearing), Math.sin(MathUtils.degToRad(altitude)), intensity)
    },
    update(settings: LandscapeSettings) {
      mesh.visible = settings.terrain
      material.uniforms.uBrightness.value = settings.brightness
      material.uniforms.uHaze.value = settings.haze
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
