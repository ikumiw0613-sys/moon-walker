import {
  Group, Mesh, PlaneGeometry, Quaternion, RepeatWrapping, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3,
} from 'three'
import type { PerspectiveCamera, Texture } from 'three'
import { projectedLimbAngle, setDebugMoonLight } from './moonObservation'
import type { MoonAppearance, MoonObservation } from './moonObservation'

const MOON_DOME_RADIUS = 84
const MOON_MAP = 'moon-albedo-2048.webp'
export type MoonTextureStatus = 'hidden' | 'loading' | 'ready' | 'failed' | 'unsupported'

export const ACTUAL_MOON_RENDER_SCALE = 2

export function moonSizeFactor(appearance: MoonAppearance) {
  return appearance.size === 'actual' ? ACTUAL_MOON_RENDER_SCALE : appearance.magnification
}

export function createSkyMoon(maxTextureSize: number, statusChanged: (status: MoonTextureStatus) => void,
  requestRender: () => void) {
  const origin = new Vector3()
  const worldToDisk = new Quaternion()
  const worldToCamera = new Quaternion()
  const lightWorld = new Vector3()
  const scratch = { center: new Vector3(), tangent: new Vector3() }
  const uniforms = {
    uAlbedo: { value: null as Texture | null },
    uLight: { value: new Vector3() },
    uNorth: { value: new Vector3() },
    uPrime: { value: new Vector3() },
    uEast: { value: new Vector3() },
    uEarthshine: { value: 0 },
    uLommelSeeliger: { value: false },
    uExposure: { value: 0 },
    uBrightness: { value: 1 },
    uEmissiveStrength: { value: 0 },
    uSoftLimb: { value: false },
    uGlowStrength: { value: 0 },
    uGlowWidth: { value: 0 },
    uCaptureStrength: { value: 1 },
    uCaptureWidth: { value: 1 },
    uEdgeExtent: { value: 1.05 },
  }
  const diskGeometry = new PlaneGeometry(2.04, 2.04)
  const edgeGeometry = new PlaneGeometry(2.0, 2.0)
  const diskMaterial = new ShaderMaterial({
    uniforms,
    toneMapped: false,
    vertexShader: /* glsl */ `
      #ifdef MOON_EDGE
        uniform float uEdgeExtent;
      #endif
      varying vec2 vDisk;
      void main() {
        #ifdef MOON_EDGE
          vec3 scaled = vec3(position.xy * uEdgeExtent, position.z);
          vDisk = scaled.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(scaled, 1.0);
        #else
          vDisk = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedo;
      uniform vec3 uLight;
      uniform vec3 uNorth;
      uniform vec3 uPrime;
      uniform vec3 uEast;
      uniform float uEarthshine;
      uniform bool uLommelSeeliger;
      uniform float uExposure;
      uniform float uBrightness;
      uniform float uEmissiveStrength;
      uniform bool uSoftLimb;
      uniform float uGlowStrength;
      uniform float uGlowWidth;
      uniform float uCaptureStrength;
      uniform float uCaptureWidth;
      varying vec2 vDisk;
      const float PI = 3.141592653589793;

      vec3 shadeDisk(float radius) {
        vec3 normal = vec3(vDisk / max(1.0, radius), sqrt(max(0.0, 1.0 - radius * radius)));
        float longitude = atan(dot(normal, uEast), dot(normal, uPrime));
        float latitude = asin(clamp(dot(normal, uNorth), -1.0, 1.0));
        vec3 albedo = texture2D(uAlbedo, vec2(0.5 + longitude / (2.0 * PI), 0.5 + latitude / PI)).rgb;
        float mu0 = max(0.0, dot(normal, uLight));
        float diffuse = pow(mu0, 0.72);
        if (uLommelSeeliger) {
          // Normalize to 1 at normal incidence/observation. Fade only grazing sunlight
          // so the stabilized denominator cannot create a bright line at the terminator.
          diffuse = 2.0 * mu0 / max(mu0 + normal.z, 0.015) * smoothstep(0.0, 0.03, mu0);
        }
        float earthshine = uEarthshine * (0.50 + 0.50 * normal.z);
        float litGain = 1.22 * exp2(uExposure) * uBrightness * (1.0 + uEmissiveStrength * uCaptureStrength * 0.45);
        vec3 color = albedo * (diffuse * litGain + earthshine * (1.0 - min(diffuse, 1.0)));
        if (uExposure > 0.0 || uBrightness > 1.0 || uEmissiveStrength > 0.0) {
          float peak = max(color.r, max(color.g, color.b));
          if (peak > 0.62) {
            float shoulder = 0.62 + 0.37 * (1.0 - exp(-(peak - 0.62) / 0.37));
            color *= shoulder / peak;
          }
        }
        return color;
      }

      void main() {
        float radius = length(vDisk);
        float coverage = step(radius, 1.0);
        if (uSoftLimb) {
          float halfPixel = clamp(0.55 * fwidth(radius), 0.00001, 0.6);
          coverage = 1.0 - smoothstep(1.0 - halfPixel, 1.0 + halfPixel, radius);
        }
        #ifdef MOON_EDGE
          // Fractional edge coverage blends over stars; the interior writes opaque depth.
          if (coverage >= 1.0) discard;
          float halo = 0.0;
          float offset = max(0.0, radius - 1.0);
          float effectiveGlowStrength = uGlowStrength * uCaptureStrength;
          float effectiveGlowWidth = uGlowWidth * uCaptureWidth;
          if (effectiveGlowStrength > 0.0 && effectiveGlowWidth > 0.0 && offset < effectiveGlowWidth) {
            float fraction = 0.5 + 0.5 * uLight.z;
            float phaseWeight = smoothstep(0.015, 0.25, fraction) * mix(0.28, 1.0, fraction);
            vec2 radialDir = vDisk / max(radius, 0.0001);
            float sunAlign = clamp(max(0.0, uLight.z) + dot(radialDir, uLight.xy), 0.0, 1.0);
            float directional = mix(pow(sunAlign, 1.15), 1.0, smoothstep(0.65, 0.95, fraction));
            float t = offset / effectiveGlowWidth;
            float inner = exp(-t * 5.2);
            float outer = exp(-t * 2.1);
            float edgeWindow = 1.0 - smoothstep(0.55, 1.0, t);
            float profile = (0.62 * inner + 0.38 * outer) * edgeWindow * edgeWindow;
            halo = effectiveGlowStrength * phaseWeight * directional * profile * (1.0 - coverage);
          }
          float haloAlpha = clamp(halo, 0.0, 0.92);
          float alpha = min(1.0, coverage + haloAlpha);
          if (alpha <= 0.0) discard;
          vec3 color = vec3(0.95, 0.96, 1.0) * halo;
          if (coverage > 0.0) color += shadeDisk(radius) * coverage;
          gl_FragColor = vec4(color / alpha, alpha);
        #else
          if (coverage < 1.0) discard;
          gl_FragColor = vec4(shadeDisk(radius), 1.0);
        #endif
        #include <colorspace_fragment>
      }
    `,
  })
  const edgeMaterial = new ShaderMaterial({
    uniforms,
    vertexShader: diskMaterial.vertexShader,
    fragmentShader: diskMaterial.fragmentShader,
    defines: { MOON_EDGE: 1 },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const edge = new Mesh(edgeGeometry, edgeMaterial)
  edge.renderOrder = 1
  edge.frustumCulled = false
  const mesh = new Group()
  mesh.add(new Mesh(diskGeometry, diskMaterial), edge)
  mesh.visible = false
  let status: MoonTextureStatus = 'hidden'
  let disposed = false
  let observation: MoonObservation | null = null
  let enabled = false

  function updateVisibility() {
    mesh.visible = enabled && uniforms.uAlbedo.value !== null && observation !== null && observation.altitude >= 0
    requestRender()
  }

  function show(next: MoonTextureStatus) {
    status = next
    statusChanged(next)
    updateVisibility()
  }

  function loadMap() {
    if (maxTextureSize < 2048) {
      show('unsupported')
      return
    }
    show('loading')
    void new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}sky-dome/${MOON_MAP}`).then(texture => {
      if (disposed || texture.image.width !== 2048 || texture.image.height !== 1024) {
        texture.dispose()
        if (!disposed) show('failed')
        return
      }
      texture.colorSpace = SRGBColorSpace
      texture.wrapS = RepeatWrapping
      uniforms.uAlbedo.value = texture
      show('ready')
    }, () => {
      if (!disposed) show('failed')
    })
  }

  function setMagnification(value: number) {
    if (!observation) return 0
    const tangent = Math.tan(observation.angularRadius * value)
    mesh.scale.setScalar(MOON_DOME_RADIUS * tangent)
    return tangent
  }

  function updateEdgeExtent() {
    const effectiveWidth = uniforms.uGlowStrength.value > 0 ? uniforms.uGlowWidth.value * uniforms.uCaptureWidth.value : 0
    uniforms.uEdgeExtent.value = Math.max(1.05, 1 + effectiveWidth * 1.05)
  }

  return {
    mesh,
    setMagnification,
    setCaptureGlow(strengthScale: number, widthScale: number) {
      uniforms.uCaptureStrength.value = strengthScale
      uniforms.uCaptureWidth.value = widthScale
      updateEdgeExtent()
    },
    update(next: MoonObservation | null, appearance: MoonAppearance, magnification: number) {
      observation = next
      enabled = appearance.visible
      const lighting = appearance.lighting
      uniforms.uLommelSeeliger.value = lighting.reflection === 'lommel-seeliger'
      uniforms.uExposure.value = lighting.exposure
      uniforms.uEarthshine.value = lighting.earthshine
      uniforms.uBrightness.value = lighting.brightness
      uniforms.uEmissiveStrength.value = lighting.emissiveStrength
      uniforms.uSoftLimb.value = lighting.softLimb
      uniforms.uGlowStrength.value = lighting.glowStrength
      uniforms.uGlowWidth.value = lighting.glowWidth
      updateEdgeExtent()
      edge.visible = lighting.softLimb || lighting.glowStrength > 0
      if (next) {
        mesh.position.copy(next.direction).multiplyScalar(MOON_DOME_RADIUS)
        // The billboard normal points to the fixed observer. The lunar body and sun
        // are transformed separately into this basis, independent of camera rotation.
        mesh.lookAt(origin)
        worldToDisk.copy(mesh.quaternion).invert()
        uniforms.uNorth.value.copy(next.lunarNorth).applyQuaternion(worldToDisk)
        uniforms.uPrime.value.copy(next.lunarPrime).applyQuaternion(worldToDisk)
        uniforms.uEast.value.copy(next.lunarEast).applyQuaternion(worldToDisk)
        if (appearance.debug) {
          setDebugMoonLight(uniforms.uLight.value, appearance.debugFraction, appearance.debugAngle)
          lightWorld.copy(uniforms.uLight.value).applyQuaternion(mesh.quaternion)
        } else {
          uniforms.uLight.value.copy(next.moonToSun).applyQuaternion(worldToDisk)
          lightWorld.copy(next.moonToSun)
        }
      }
      if (enabled && status === 'hidden') loadMap()
      else updateVisibility()
      return setMagnification(magnification)
    },
    angle(camera: PerspectiveCamera) {
      if (!enabled || !observation || observation.altitude < 0) return null
      return projectedLimbAngle(observation.direction, lightWorld, worldToCamera.copy(camera.quaternion).invert(), scratch)
    },
    retry() {
      if (enabled && status === 'failed') loadMap()
    },
    dispose() {
      disposed = true
      uniforms.uAlbedo.value?.dispose()
      diskGeometry.dispose()
      edgeGeometry.dispose()
      diskMaterial.dispose()
      edgeMaterial.dispose()
    },
  }
}
