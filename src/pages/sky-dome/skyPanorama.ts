import {
  BackSide, MathUtils, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader,
} from 'three'
import type { Points, Quaternion, Texture, WebGLRenderer } from 'three'
import { atmosphereFunctions } from './skyAtmosphere'
import type { AtmosphereUniforms } from './skyAtmosphere'
import { DOME_RADIUS } from './starPositions'
import { EQUATORIAL_PANORAMA_LOCAL_ROTATION, EQUATORIAL_PANORAMA_ORIENTATION } from './starCoordinates'

export type SkyMode = 'points' | 'texture' | 'combined'
export type PanoramaResolution = 1024 | 2048 | 4096
export type PanoramaSettings = {
  mode: SkyMode
  visible: boolean
  resolution: PanoramaResolution
  brightness: number
  contrast: number
  source?: 'equatorial'
}
export type PanoramaStatus = 'hidden' | 'loading' | 'ready' | 'failed' | 'unsupported'

export const DEFAULT_PANORAMA_SETTINGS: PanoramaSettings = {
  mode: 'combined',
  visible: true,
  resolution: 1024,
  brightness: 0.42,
  contrast: 1.08,
}

export function createSkyPanorama(
  points: Points,
  capabilities: Pick<WebGLRenderer['capabilities'], 'maxTextureSize' | 'getMaxAnisotropy'>,
  onStatus: (status: PanoramaStatus) => void,
  requestRender: () => void,
  atmosphere: AtmosphereUniforms,
) {
  const uniforms = {
    ...atmosphere,
    uMap: { value: null as Texture | null },
    uPanoramaVisible: { value: false },
    uGain: { value: 1 },
    uBias: { value: 0 },
    uLandscapeExposure: { value: 1 },
  }
  const geometry = new SphereGeometry(DOME_RADIUS * 1.5, 64, 32)
  // SphereGeometry's longitudes face outward. Keep the source from mirroring when viewed inside.
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, 1 - uv.getX(i))
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vSkyUv;
      varying float vAltitudeSine;
      void main() {
        vSkyUv = uv;
        // Interpolate world unit Y on the tessellated sphere. The camera and UVs are independent of this axis.
        vAltitudeSine = normalize(mat3(modelMatrix) * position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform bool uPanoramaVisible;
      uniform float uGain;
      uniform float uBias;
      uniform float uLandscapeExposure;
      uniform vec3 uZenithLight;
      uniform vec3 uHorizonLight;
      uniform vec3 uWarmLight;
      varying vec2 vSkyUv;
      varying float vAltitudeSine;
      ${atmosphereFunctions}
      void main() {
        vec3 sky = vec3(0.0);
        if (uPanoramaVisible) {
          sky = clamp((texture2D(uMap, vSkyUv).rgb * uGain + uBias) * uLandscapeExposure, 0.0, 1.0);
        }
        if (uAtmosphereEnabled) {
          float haze = horizonHaze(vAltitudeSine);
          vec3 airlight = mix(uZenithLight, uHorizonLight, haze) + uWarmLight * haze * haze;
          sky = min(airlight + sky * mix(1.0, starTransmission(haze), 0.75), vec3(1.0));
        }
        // Fast sRGB output for the full-screen layer. The linear segment preserves dark detail.
        // https://github.com/microsoft/DirectX-Graphics-Samples/blob/master/MiniEngine/Core/Shaders/ColorSpaceUtility.hlsli
        vec3 encoded = 1.13005 * sqrt(max(sky - 0.00228, 0.0)) - 0.13448 * sky + 0.005719;
        gl_FragColor = vec4(mix(encoded, 12.92 * sky, lessThan(sky, vec3(0.0031308))), 1.0);
      }
    `,
  })
  const mesh = new Mesh(geometry, material)
  // In local space +X points to the Galactic center, +Y to the north Galactic pole, and -Z to l=90°.
  // Rotate that galactic frame to face the default camera and show the disk at a slight angle.
  mesh.rotation.set(0, Math.PI / 2, MathUtils.degToRad(25), 'ZYX')
  const originalOrientation = mesh.quaternion.clone()
  const equatorialOrientation = EQUATORIAL_PANORAMA_ORIENTATION.clone()
  mesh.visible = false
  mesh.renderOrder = -1
  const loader = new TextureLoader()
  const anisotropy = Math.min(8, Math.max(1, capabilities.getMaxAnisotropy()))
  let settings = DEFAULT_PANORAMA_SETTINGS
  let requested: string | null = null
  let status: PanoramaStatus = 'hidden'
  let pointsAvailable = true
  let generation = 0

  function show(next: PanoramaStatus) {
    const photoVisible = next === 'ready'
    uniforms.uPanoramaVisible.value = photoVisible
    mesh.visible = photoVisible || atmosphere.uAtmosphereEnabled.value
    points.visible = pointsAvailable && (settings.mode !== 'texture' || (!photoVisible && !settings.source))
    if (status !== next) {
      status = next
      onStatus(status)
    }
    requestRender()
  }

  function releaseTexture() {
    generation += 1
    uniforms.uMap.value?.dispose()
    uniforms.uMap.value = null
  }

  function update(next: PanoramaSettings) {
    settings = next
    mesh.quaternion.copy(next.source ? equatorialOrientation : originalOrientation)
    uniforms.uGain.value = next.brightness * next.contrast
    uniforms.uBias.value = 0.015 * next.brightness * (1 - next.contrast)
    if (next.mode === 'points' || !next.visible) {
      requested = null
      releaseTexture()
      show('hidden')
      return
    }
    const width = next.resolution
    const filename = `${next.source ? 'equatorial-' : ''}milky-way-${width}.webp`
    if (requested === filename) {
      show(status)
      return
    }
    requested = filename
    releaseTexture()
    if (width > capabilities.maxTextureSize) {
      show('unsupported')
      return
    }
    const current = generation
    show('loading')
    void loader.loadAsync(`${import.meta.env.BASE_URL}sky-dome/${filename}`).then(texture => {
      if (current !== generation) {
        texture.dispose()
        return
      }
      if (texture.image.width !== width || texture.image.height !== width / 2) {
        texture.dispose()
        show('failed')
        return
      }
      texture.colorSpace = SRGBColorSpace
      texture.wrapS = RepeatWrapping
      // Minification along longitude grows near the poles without matching minification along latitude.
      texture.anisotropy = anisotropy
      uniforms.uMap.value = texture
      show('ready')
    }, () => {
      if (current === generation) show('failed')
    })
  }

  return {
    mesh,
    update,
    setEquatorialFrame(rotation: Quaternion) {
      equatorialOrientation.copy(rotation).multiply(EQUATORIAL_PANORAMA_LOCAL_ROTATION)
      if (settings.source) mesh.quaternion.copy(equatorialOrientation)
    },
    setPointsAvailable(available: boolean) {
      pointsAvailable = available
      show(status)
    },
    setLandscapeVisible(visible: boolean) {
      material.depthTest = visible
      uniforms.uLandscapeExposure.value = visible ? 0.9 : 1
    },
    refreshAtmosphere() {
      show(status)
    },
    retry() {
      if (status !== 'failed') return
      requested = null
      update(settings)
    },
    dispose() {
      releaseTexture()
      geometry.dispose()
      material.dispose()
    },
  }
}
