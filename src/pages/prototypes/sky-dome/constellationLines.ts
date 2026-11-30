import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineSegments, Points, ShaderMaterial, Vector3,
} from 'three'
import segments from './constellationSegments.json'
import { CONSTELLATION_MODE_SCALE, DEFAULT_CONSTELLATION_SETTINGS } from './constellationSettings'
import type { ConstellationSettings } from './constellationSettings'
import { atmosphereFunctions, createAtmosphereUniforms } from './skyAtmosphere'
import { createStarMaterial } from './starMaterial'
import type { StarUniforms } from './starMaterial'

const STAR_MOON_INNER_RAD = 4 * Math.PI / 180
const STAR_MOON_OUTER_RAD = 14 * Math.PI / 180
const STAR_MOON_MIN_FACTOR = 0.12

export function resolveConstellationSegments(edges: readonly (readonly number[])[], rows: ReadonlyMap<number, number>) {
  return edges.map(([a, b]): [number, number] => {
    const start = rows.get(a)
    const end = rows.get(b)
    if (start === undefined || end === undefined) throw new Error(`Unknown HYG constellation endpoint: ${start === undefined ? a : b}`)
    return [start, end]
  })
}

export function createConstellationLines(
  starGeometry: BufferGeometry,
  ids: Uint32Array,
  sharedStarUniforms?: StarUniforms,
) {
  const starUniforms = sharedStarUniforms ?? createStarMaterial(createAtmosphereUniforms()).uniforms
  const rows = new Map<number, number>()
  const wanted = new Set(Object.values(segments).flatMap(({ stars }) => stars.map(([, hyg]) => hyg)))
  ids.forEach((id, row) => { if (wanted.has(id)) rows.set(id, row) })
  const groups = Object.entries(segments).map(([id, { segments }]) => ({ id, edges: resolveConstellationSegments(segments, rows) }))
  const maxIndices = 2 * groups.reduce((sum, group) => sum + group.edges.length, 0)
  const geometry = new BufferGeometry()
  // Use the points' exact GPU positions. Only the line index changes when toggling groups.
  const sharedPosition = starGeometry.getAttribute('position')
  geometry.setAttribute('position', sharedPosition)
  const index = new BufferAttribute(new Uint32Array(maxIndices), 1).setUsage(DynamicDrawUsage)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const material = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(0xabd7f6) }, uOpacity: { value: DEFAULT_CONSTELLATION_SETTINGS.opacity } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying float vHeight;
      void main() {
        vHeight = (modelMatrix * vec4(position, 1.0)).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vHeight;
      void main() {
        if (vHeight < 0.0 || uOpacity <= 0.0) discard;
        gl_FragColor = vec4(uColor, uOpacity);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new LineSegments(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -0.5
  mesh.visible = false

  const starCount = sharedPosition.count
  const sharedBrightness = starGeometry.getAttribute('aBrightness')
  const sharedSize = starGeometry.getAttribute('aSize')
  const sharedColor = starGeometry.getAttribute('aStarColor')
  const fallbackBrightness = sharedBrightness ? null : new BufferAttribute(new Float32Array(starCount).fill(0.16), 1)
  const fallbackSize = sharedSize ? null : new BufferAttribute(new Float32Array(starCount).fill(0.55), 1)
  const fallbackColor = sharedColor ? null : new BufferAttribute(new Float32Array(starCount * 3).fill(1), 3)
  const starGlowGeometry = new BufferGeometry()
  starGlowGeometry.setAttribute('position', sharedPosition)
  starGlowGeometry.setAttribute('aBrightness', sharedBrightness ?? fallbackBrightness!)
  starGlowGeometry.setAttribute('aSize', sharedSize ?? fallbackSize!)
  starGlowGeometry.setAttribute('aStarColor', sharedColor ?? fallbackColor!)
  const starIndices = new BufferAttribute(new Uint32Array(rows.size), 1).setUsage(DynamicDrawUsage)
  starGlowGeometry.setIndex(starIndices)
  starGlowGeometry.setDrawRange(0, 0)

  const starGlowUniforms = {
    uAtmosphereEnabled: starUniforms.uAtmosphereEnabled,
    uHazeWidth: starUniforms.uHazeWidth,
    uStarExtinction: starUniforms.uStarExtinction,
    uBrightness: starUniforms.uBrightness,
    uMaxSize: starUniforms.uMaxSize,
    uMinimumSize: starUniforms.uMinimumSize,
    uDistribution: starUniforms.uDistribution,
    uPixelRatio: starUniforms.uPixelRatio,
    uColorStrength: starUniforms.uColorStrength,
    uColorEnabled: starUniforms.uColorEnabled,
    uCoreBrightness: { value: DEFAULT_CONSTELLATION_SETTINGS.coreBrightness },
    uHaloStrength: { value: DEFAULT_CONSTELLATION_SETTINGS.haloStrength },
    uHaloRadius: { value: DEFAULT_CONSTELLATION_SETTINGS.haloRadius },
    uModeScale: { value: 1 },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uMoonActive: { value: 0 },
  }
  const starGlowMaterial = new ShaderMaterial({
    uniforms: starGlowUniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute float aBrightness;
      attribute float aSize;
      attribute vec3 aStarColor;
      uniform float uBrightness;
      uniform float uMaxSize;
      uniform float uMinimumSize;
      uniform float uDistribution;
      uniform float uPixelRatio;
      uniform float uColorStrength;
      uniform float uColorEnabled;
      uniform float uHaloStrength;
      uniform float uHaloRadius;
      uniform vec3 uMoonDir;
      uniform float uMoonActive;
      varying float vBaseBrightness;
      varying float vMagWeight;
      varying vec3 vStarColor;
      varying float vCoreRatio;
      varying float vHeight;
      varying float vTransmission;
      varying float vMoonFade;
      ${atmosphereFunctions}

      const float MOON_INNER = ${STAR_MOON_INNER_RAD.toFixed(6)};
      const float MOON_OUTER = ${STAR_MOON_OUTER_RAD.toFixed(6)};
      const float MOON_MIN = ${STAR_MOON_MIN_FACTOR.toFixed(4)};

      void main() {
        vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 worldDir = normalize(world);
        vHeight = world.y;
        vBaseBrightness = min(1.0, pow(aBrightness, uDistribution) * uBrightness);
        float brightStar = smoothstep(0.045, 0.45, aBrightness);
        vStarColor = mix(vec3(1.0), aStarColor, brightStar * uColorStrength * uColorEnabled);
        vMagWeight = clamp(pow(max(aBrightness, 0.0001), 0.42), 0.08, 1.0);
        vTransmission = 1.0;
        if (uAtmosphereEnabled) {
          vTransmission = starTransmission(horizonHaze(worldDir.y));
        }
        vMoonFade = 1.0;
        if (uMoonActive > 0.5) {
          float moonAngle = acos(clamp(dot(worldDir, uMoonDir), -1.0, 1.0));
          vMoonFade = mix(MOON_MIN, 1.0, smoothstep(MOON_INNER, MOON_OUTER, moonAngle));
        }
        // Keep the star body at 1.00x; only expand the sprite canvas for the subtle halo.
        float baseCorePx = max(aSize * uMaxSize, uMinimumSize);
        float haloExtraPx = uHaloStrength > 0.0 ? uHaloRadius * mix(2.2, 8.8, vMagWeight) : 0.0;
        float totalCssPx = baseCorePx + haloExtraPx;
        vCoreRatio = totalCssPx / max(baseCorePx, 0.0001);
        gl_PointSize = totalCssPx * uPixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCoreBrightness;
      uniform float uHaloStrength;
      uniform float uModeScale;
      varying float vBaseBrightness;
      varying float vMagWeight;
      varying vec3 vStarColor;
      varying float vCoreRatio;
      varying float vHeight;
      varying float vTransmission;
      varying float vMoonFade;

      void main() {
        if (vHeight < 0.0) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);
        // Core boost stays strictly inside the original 1.00x star body radius without growing the sprite.
        float coreRadial = max(0.0, 1.0 - r2 * vCoreRatio * vCoreRatio);
        float core = coreRadial;
        float coreBoost = max(0.0, uCoreBrightness - 1.0) * vBaseBrightness * (0.45 + 0.55 * vMagWeight) * core;
        // Soft tight inner corona in linear alpha so sRGB encoding never lifts faint edges into bright discs.
        float haloRadial = max(0.0, 1.0 - r2);
        float halo = haloRadial * haloRadial * exp(-r * 2.3);
        float haloBoost = uHaloStrength * 0.78 * vBaseBrightness * (0.34 + 0.66 * vMagWeight) * halo;
        float alpha = min(0.98, (coreBoost + haloBoost) * uModeScale * vTransmission * vMoonFade);
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(vStarColor, alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  const stars = new Points(starGlowGeometry, starGlowMaterial)
  stars.frustumCulled = false
  stars.renderOrder = 0.2
  stars.visible = false
  mesh.add(stars)

  let selection: ConstellationSettings['selected'] | null = null
  let magnitudeCutoff = 0
  let moonVisible = false
  let moonAttenuationSetting = true
  function syncMoonUniform() {
    starGlowUniforms.uMoonActive.value = moonVisible && moonAttenuationSetting ? 1 : 0
  }
  return {
    mesh,
    stars,
    setMoon(direction: Vector3 | null) {
      moonVisible = direction !== null
      if (direction) starGlowUniforms.uMoonDir.value.copy(direction).normalize()
      syncMoonUniform()
    },
    update(settings: ConstellationSettings, visibleStarCount: number, viewing = true) {
      if (selection !== settings.selected || magnitudeCutoff !== visibleStarCount) {
        selection = settings.selected
        magnitudeCutoff = visibleStarCount
        let count = 0
        let starIndexCount = 0
        const used = new Set<number>()
        const usedStars = new Set<number>()
        for (const group of groups) {
          if (!selection.includes(group.id)) continue
          for (const [a, b] of group.edges) {
            if (a >= magnitudeCutoff || b >= magnitudeCutoff) continue
            const key = Math.min(a, b) * ids.length + Math.max(a, b)
            if (used.has(key)) continue
            used.add(key)
            index.array[count++] = a
            index.array[count++] = b
            if (!usedStars.has(a)) {
              usedStars.add(a)
              starIndices.array[starIndexCount++] = a
            }
            if (!usedStars.has(b)) {
              usedStars.add(b)
              starIndices.array[starIndexCount++] = b
            }
          }
        }
        geometry.setDrawRange(0, count)
        index.clearUpdateRanges()
        if (count) {
          index.addUpdateRange(0, count)
          index.needsUpdate = true
        }
        starGlowGeometry.setDrawRange(0, starIndexCount)
        starIndices.clearUpdateRanges()
        if (starIndexCount) {
          starIndices.addUpdateRange(0, starIndexCount)
          starIndices.needsUpdate = true
        }
      }
      const modeScale = viewing ? CONSTELLATION_MODE_SCALE.viewing : CONSTELLATION_MODE_SCALE.search
      const lineOpacity = settings.opacity * modeScale.line
      material.uniforms.uOpacity.value = lineOpacity
      starGlowUniforms.uCoreBrightness.value = settings.coreBrightness
      starGlowUniforms.uHaloStrength.value = settings.haloStrength
      starGlowUniforms.uHaloRadius.value = settings.haloRadius
      starGlowUniforms.uModeScale.value = modeScale.star
      moonAttenuationSetting = settings.artMoonAttenuation
      syncMoonUniform()
      const active = settings.enabled && geometry.drawRange.count > 0
      const hasStarHighlight = settings.starHighlight && (settings.coreBrightness > 1 || settings.haloStrength > 0)
      stars.visible = active && hasStarHighlight && starGlowGeometry.drawRange.count > 0
      mesh.visible = active && (lineOpacity > 0 || stars.visible)
    },
    dispose() {
      mesh.removeFromParent()
      stars.removeFromParent()
      // The points own the shared attributes and release them with their geometry.
      geometry.deleteAttribute('position')
      geometry.dispose()
      material.dispose()
      starGlowGeometry.deleteAttribute('position')
      if (sharedBrightness) starGlowGeometry.deleteAttribute('aBrightness')
      if (sharedSize) starGlowGeometry.deleteAttribute('aSize')
      if (sharedColor) starGlowGeometry.deleteAttribute('aStarColor')
      starGlowGeometry.dispose()
      starGlowMaterial.dispose()
    },
  }
}
