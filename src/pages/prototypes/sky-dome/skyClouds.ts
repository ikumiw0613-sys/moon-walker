import { BackSide, Color, DataTexture, LinearFilter, MathUtils, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, Vector3 } from 'three'
import type { MoonObservation } from './moonObservation'

const WIDTH = 512
const HEIGHT = 64

// Azimuth, normalized height within the cloud band, half-width in degrees, and thickness.
const WISPS = [
  [9, 0.74, 29, 0.12], [57, 0.59, 32, 0.13], [84, 0.25, 22, 0.08],
  [146, 0.44, 30, 0.13], [203, 0.66, 32, 0.14], [229, 0.32, 35, 0.10],
  [281, 0.54, 27, 0.12], [342, 0.40, 32, 0.11],
] as const

function noise(x: number, y: number, period: number) {
  function sample(column: number, row: number) {
    const wrapped = column % period
    const hash = Math.imul(wrapped, 0x1f123bb5) ^ Math.imul(row, 0x5f356495)
    return ((Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d) >>> 0) & 0xffff) / 0xffff
  }
  const column = Math.floor(x)
  const row = Math.floor(y)
  const u = MathUtils.smoothstep(x - column, 0, 1)
  const v = MathUtils.smoothstep(y - row, 0, 1)
  return MathUtils.lerp(
    MathUtils.lerp(sample(column, row), sample(column + 1, row), u),
    MathUtils.lerp(sample(column, row + 1), sample(column + 1, row + 1), u), v,
  )
}

function createThinCloudMap() {
  const alpha = new Uint8Array(WIDTH * HEIGHT)
  for (let y = 0; y < HEIGHT; y++) {
    const height = (y + 0.5) / HEIGHT
    for (let x = 0; x < WIDTH; x++) {
      const turn = (x + 0.5) / WIDTH
      const broad = noise(turn * 24, height * 9, 24)
      const fine = noise(turn * 96, height * 28, 96)
      const fiber = noise(turn * 48, height * 53 + broad * 2, 48)
      const detail = MathUtils.smoothstep(0.19 + broad * 0.60 + fine * 0.14 + fiber * 0.26, 0.33, 0.91)
      let opacity = 0
      for (const [bearing, center, width, thickness] of WISPS) {
        const across = (MathUtils.euclideanModulo(turn * 360 - bearing + 180, 360) - 180) / width
        const vertical = (height - center + across * 0.035 + (broad - 0.5) * 0.10) / thickness
        const edge = Math.max(0, 1 - across * across - vertical * vertical)
        opacity = Math.max(opacity, edge * edge * detail)
      }
      alpha[y * WIDTH + x] = Math.round(opacity * 255)
    }
  }
  const texture = new DataTexture(alpha, WIDTH, HEIGHT, RedFormat)
  texture.wrapS = RepeatWrapping
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function createSkyClouds() {
  // In front of the celestial layers, behind the terrain. Limit the mesh to
  // the occupied altitude band so empty sky needs no fragment shader work.
  const top = Math.acos(0.50)
  const bottom = Math.acos(0.025)
  const geometry = new SphereGeometry(74, 96, 12, 0, Math.PI * 2, top, bottom - top)
  const uv = geometry.getAttribute('uv')
  const position = geometry.getAttribute('position')
  for (let i = 0; i < uv.count; i += 1) {
    // The texture runs clockwise from north. V follows altitude sine.
    uv.setXY(i, 0.25 - uv.getX(i), (position.getY(i) / 74 - 0.025) / 0.475)
  }
  const texture = createThinCloudMap()
  const uniforms = {
    uCloudMap: { value: texture },
    uOpacity: { value: 0 },
    uColor: { value: new Color(0x637893) },
    uMoonDirection: { value: new Vector3() },
    uMoonLight: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms, side: BackSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vCloudUv;
      varying vec3 vDirection;
      void main() {
        vCloudUv = uv;
        vDirection = position / 74.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vCloudUv;
      varying vec3 vDirection;
      uniform sampler2D uCloudMap;
      uniform vec3 uColor, uMoonDirection;
      uniform float uOpacity, uMoonLight;
      void main() {
        float alpha = texture2D(uCloudMap, vCloudUv).r * uOpacity;
        if (alpha <= 0.003) discard;
        float nearMoon = smoothstep(0.89, 0.995, dot(vDirection, uMoonDirection));
        gl_FragColor = vec4(uColor + vec3(0.045, 0.055, 0.067) * nearMoon * uMoonLight, alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = 3
  mesh.visible = false
  return {
    mesh,
    setOpacity(opacity: number) {
      uniforms.uOpacity.value = opacity
      mesh.visible = opacity > 0
    },
    setMoon(observation: MoonObservation | null) {
      uniforms.uMoonLight.value = observation
        ? MathUtils.smoothstep(observation.altitude, 0, 4) * Math.sqrt(MathUtils.clamp(observation.fraction, 0, 1)) : 0
      if (observation) uniforms.uMoonDirection.value.copy(observation.direction)
    },
    dispose() {
      texture.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
