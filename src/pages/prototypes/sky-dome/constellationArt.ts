import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DoubleSide, Group,
  MathUtils, Mesh, NoColorSpace, ShaderMaterial, TextureLoader, Vector3,
} from 'three'
import type { Texture } from 'three'
import artDefinitions from './constellationArtDefinitions.json'
import definitions from './constellationDefinitions.json'
import segments from './constellationSegments.json'
import type { ConstellationSettings } from './constellationSettings'

// Radius 88.5 sits behind the Moon disk (84) and terrain, and just in front of
// the background panorama (95) while rendering before lines (-0.5) and stars (0).
export const ART_DOME_RADIUS = 88.5
export const ART_PATCH_SEGMENTS = 8
export const ART_HORIZON_FADE_SINE = 0.08
export const ART_MOON_INNER_DEG = 4
export const ART_MOON_OUTER_DEG = 14
export const ART_MOON_MIN_FACTOR = 0.12
export const ART_HUD_INNER_DEG = 3
export const ART_HUD_OUTER_DEG = 10
export const ART_HUD_MIN_FACTOR = 0.45

export type ConstellationArtMetadata = {
  asset: string
  size: number
  padding: number
  scale: number
  rotationDeg: number
  offsetU: number
  offsetV: number
}

export type ConstellationArtFrame = {
  id: string
  center: Vector3
  right: Vector3
  up: Vector3
  halfSpan: number
  metadata: ConstellationArtMetadata
}

export type EffectiveArtLayers = {
  outline: number
  fill: number
  glow: number
  anyActive: boolean
}

export type ArtAssetStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'unsupported'

const KNOWN_CONSTELLATION_IDS = new Set(definitions.map(({ id }) => id))
const CELESTIAL_NORTH = new Vector3(0, 1, 0)
const FALLBACK_AXIS = new Vector3(1, 0, 0)

export function validateConstellationArtMetadata(
  id: string,
  entry: unknown,
  knownIds: ReadonlySet<string> = KNOWN_CONSTELLATION_IDS,
): ConstellationArtMetadata {
  if (!knownIds.has(id)) {
    throw new Error(`Unknown constellation art ID: ${id}`)
  }
  if (!entry || typeof entry !== 'object') {
    throw new Error(`Missing constellation art metadata for: ${id}`)
  }
  const candidate = entry as Record<string, unknown>
  const requiredNumbers = ['size', 'padding', 'scale', 'rotationDeg', 'offsetU', 'offsetV'] as const
  if (typeof candidate.asset !== 'string' || !candidate.asset.trim()) {
    throw new Error(`Missing constellation art asset path for: ${id}`)
  }
  for (const field of requiredNumbers) {
    const value = candidate[field]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Missing or invalid constellation art metadata "${field}" for: ${id}`)
    }
  }
  if ((candidate.size as number) <= 0 || (candidate.padding as number) <= 0 || (candidate.scale as number) <= 0) {
    throw new Error(`Non-positive constellation art dimensions for: ${id}`)
  }
  return {
    asset: candidate.asset,
    size: candidate.size as number,
    padding: candidate.padding as number,
    scale: candidate.scale as number,
    rotationDeg: candidate.rotationDeg as number,
    offsetU: candidate.offsetU as number,
    offsetV: candidate.offsetV as number,
  }
}

export function validateConstellationArtCatalog(
  catalog: Record<string, unknown> = artDefinitions,
  knownIds: ReadonlySet<string> = KNOWN_CONSTELLATION_IDS,
): Record<string, ConstellationArtMetadata> {
  const validated: Record<string, ConstellationArtMetadata> = {}
  for (const [id, entry] of Object.entries(catalog)) {
    validated[id] = validateConstellationArtMetadata(id, entry, knownIds)
  }
  return validated
}

export function computeConstellationArtFrame(
  id: string,
  positions: ArrayLike<number>,
  starRows: readonly number[],
  metadata: ConstellationArtMetadata,
): ConstellationArtFrame {
  if (!starRows.length) throw new Error(`No stars available to place constellation art: ${id}`)
  const dirs = starRows.map(row => new Vector3(
    positions[row * 3],
    positions[row * 3 + 1],
    positions[row * 3 + 2],
  ).normalize())
  const center = new Vector3()
  for (const dir of dirs) center.add(dir)
  if (center.lengthSq() < 1e-8) throw new Error(`Degenerate constellation centroid for: ${id}`)
  center.normalize()

  const up = CELESTIAL_NORTH.clone().addScaledVector(center, -CELESTIAL_NORTH.dot(center))
  if (up.lengthSq() < 1e-6) {
    up.copy(FALLBACK_AXIS).addScaledVector(center, -FALLBACK_AXIS.dot(center))
  }
  up.normalize()
  // Viewed from inside the sky dome looking along +center: screen right = center x up.
  const right = new Vector3().crossVectors(center, up).normalize()

  let maxR = 0
  for (const dir of dirs) {
    const depth = dir.dot(center)
    if (depth <= 1e-4) continue
    maxR = Math.max(maxR, Math.abs(dir.dot(right) / depth), Math.abs(dir.dot(up) / depth))
  }
  if (!(maxR > 0 && Number.isFinite(maxR))) throw new Error(`Invalid angular span for constellation art: ${id}`)

  const halfSpan = maxR * metadata.padding * metadata.scale
  if (metadata.rotationDeg !== 0) {
    const rad = MathUtils.degToRad(metadata.rotationDeg)
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const nextRight = right.clone().multiplyScalar(cos).addScaledVector(up, sin)
    const nextUp = up.clone().multiplyScalar(cos).addScaledVector(right, -sin)
    right.copy(nextRight)
    up.copy(nextUp)
  }
  if (metadata.offsetU !== 0 || metadata.offsetV !== 0) {
    center
      .addScaledVector(right, metadata.offsetU * halfSpan)
      .addScaledVector(up, metadata.offsetV * halfSpan)
      .normalize()
    up.addScaledVector(center, -up.dot(center)).normalize()
    right.crossVectors(center, up).normalize()
  }

  return { id, center, right, up, halfSpan, metadata }
}

/** Build a spherical dome patch matching exact gnomonic projection onto the tangent plane. */
export function createSphericalArtPatch(frame: ConstellationArtFrame, subdivisions = ART_PATCH_SEGMENTS): BufferGeometry {
  const vertsPerSide = subdivisions + 1
  const positions = new Float32Array(vertsPerSide * vertsPerSide * 3)
  const uvs = new Float32Array(vertsPerSide * vertsPerSide * 2)
  const indices: number[] = []
  const point = new Vector3()

  let pOffset = 0
  let uvOffset = 0
  for (let iy = 0; iy <= subdivisions; iy++) {
    const t = iy / subdivisions
    // Three.js WebGL texture flipY=true maps v=1 to image top (svg y=0), v=0 to image bottom.
    const vNorm = t * 2 - 1
    for (let ix = 0; ix <= subdivisions; ix++) {
      const s = ix / subdivisions
      const uNorm = s * 2 - 1
      point.copy(frame.center)
        .addScaledVector(frame.right, uNorm * frame.halfSpan)
        .addScaledVector(frame.up, vNorm * frame.halfSpan)
        .normalize()
        .multiplyScalar(ART_DOME_RADIUS)
      positions[pOffset++] = point.x
      positions[pOffset++] = point.y
      positions[pOffset++] = point.z
      uvs[uvOffset++] = s
      uvs[uvOffset++] = t
    }
  }
  for (let iy = 0; iy < subdivisions; iy++) {
    for (let ix = 0; ix < subdivisions; ix++) {
      const a = iy * vertsPerSide + ix
      const b = a + 1
      const c = a + vertsPerSide
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

export function computeEffectiveArtLayers(settings: ConstellationSettings, viewing: boolean): EffectiveArtLayers {
  if (!settings.artEnabled) {
    return { outline: 0, fill: 0, glow: 0, anyActive: false }
  }
  const factor = Math.max(0, viewing ? settings.artViewingFactor : settings.artSearchFactor)
  const outline = settings.artOutlineEnabled ? Math.max(0, settings.artOutlineOpacity * factor) : 0
  const fill = settings.artFillEnabled ? Math.max(0, settings.artFillOpacity * factor) : 0
  const glow = settings.artGlowEnabled ? Math.max(0, settings.artGlowStrength * factor) : 0
  return { outline, fill, glow, anyActive: outline > 0 || fill > 0 || glow > 0 }
}

export function computeMoonProximityFactor(angleDeg: number, enabled: boolean): number {
  if (!enabled) return 1
  const t = MathUtils.smoothstep(angleDeg, ART_MOON_INNER_DEG, ART_MOON_OUTER_DEG)
  return ART_MOON_MIN_FACTOR + (1 - ART_MOON_MIN_FACTOR) * t
}

export function computeHudReticleFactor(angleDeg: number, enabled: boolean): number {
  if (!enabled) return 1
  const t = MathUtils.smoothstep(angleDeg, ART_HUD_INNER_DEG, ART_HUD_OUTER_DEG)
  return ART_HUD_MIN_FACTOR + (1 - ART_HUD_MIN_FACTOR) * t
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uOutlineColor;
  uniform vec3 uFillColor;
  uniform vec3 uGlowColor;
  uniform float uOutlineOpacity;
  uniform float uFillOpacity;
  uniform float uGlowStrength;
  uniform vec3 uMoonDir;
  uniform float uMoonActive;
  uniform vec3 uCameraForward;
  uniform float uHudAttenuation;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  const float HORIZON_FADE = ${ART_HORIZON_FADE_SINE.toFixed(4)};
  const float MOON_INNER = ${(ART_MOON_INNER_DEG * Math.PI / 180).toFixed(6)};
  const float MOON_OUTER = ${(ART_MOON_OUTER_DEG * Math.PI / 180).toFixed(6)};
  const float MOON_MIN = ${ART_MOON_MIN_FACTOR.toFixed(4)};
  const float HUD_INNER = ${(ART_HUD_INNER_DEG * Math.PI / 180).toFixed(6)};
  const float HUD_OUTER = ${(ART_HUD_OUTER_DEG * Math.PI / 180).toFixed(6)};
  const float HUD_MIN = ${ART_HUD_MIN_FACTOR.toFixed(4)};

  void main() {
    vec3 dir = normalize(vWorldPos);
    if (dir.y <= 0.0) discard;
    // R = crisp contour outline, G = delicate inner fill, B = tight contour glow
    vec3 mask = texture2D(uMap, vUv).rgb;
    if (max(mask.r, max(mask.g, mask.b)) <= 0.002) discard;

    float horizonFade = smoothstep(0.0, HORIZON_FADE, dir.y);
    float moonFade = 1.0;
    if (uMoonActive > 0.5) {
      float moonAngle = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
      moonFade = mix(MOON_MIN, 1.0, smoothstep(MOON_INNER, MOON_OUTER, moonAngle));
    }
    float hudFade = 1.0;
    if (uHudAttenuation > 0.5) {
      float viewAngle = acos(clamp(dot(dir, uCameraForward), -1.0, 1.0));
      hudFade = mix(HUD_MIN, 1.0, smoothstep(HUD_INNER, HUD_OUTER, viewAngle));
    }

    float atten = horizonFade * moonFade * hudFade;
    float aGlow = clamp(mask.b * uGlowStrength * atten, 0.0, 1.0);
    float aFill = clamp(mask.g * uFillOpacity * atten, 0.0, 1.0);
    float aOutline = clamp(mask.r * uOutlineOpacity * atten, 0.0, 1.0);

    // Porter-Duff "over" compositing: tight outer glow -> delicate inner fill -> crisp contour outline
    vec3 premul = uGlowColor * aGlow;
    float alpha = aGlow;
    premul = uFillColor * aFill + premul * (1.0 - aFill);
    alpha = aFill + alpha * (1.0 - aFill);
    premul = uOutlineColor * aOutline + premul * (1.0 - aOutline);
    alpha = aOutline + alpha * (1.0 - aOutline);

    if (alpha <= 0.0005) discard;
    gl_FragColor = vec4(premul / alpha, alpha);
    #include <colorspace_fragment>
  }
`

type ArtSlot = {
  id: string
  metadata: ConstellationArtMetadata
  mesh: Mesh<BufferGeometry, ShaderMaterial>
  status: ArtAssetStatus
  texture: Texture | null
}

export function createConstellationArt(
  starGeometry: BufferGeometry,
  ids: Uint32Array,
  maxTextureSize: number,
  requestRender: () => void,
  onStatusChange?: (failed: boolean) => void,
  catalog: Record<string, unknown> = artDefinitions,
) {
  const validated = validateConstellationArtCatalog(catalog)
  const positions = starGeometry.getAttribute('position').array
  const rowsById = new Map<number, number>()
  const wantedHyg = new Set<number>()
  for (const id of Object.keys(validated)) {
    const group = segments[id as keyof typeof segments]
    if (!group) throw new Error(`Missing constellation segment data for art ID: ${id}`)
    for (const [, hyg] of group.stars) wantedHyg.add(hyg)
  }
  ids.forEach((id, row) => { if (wantedHyg.has(id)) rowsById.set(id, row) })

  const sharedUniforms = {
    uOutlineColor: { value: new Color(0xbce4ff) },
    uFillColor: { value: new Color(0x7cc0f4) },
    uGlowColor: { value: new Color(0x8bcbf8) },
    uOutlineOpacity: { value: 0 },
    uFillOpacity: { value: 0 },
    uGlowStrength: { value: 0 },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uMoonActive: { value: 0 },
    uCameraForward: { value: new Vector3(0, 0, -1) },
    uHudAttenuation: { value: 0 },
  }

  const group = new Group()
  group.visible = false
  const slots = new Map<string, ArtSlot>()
  const loader = new TextureLoader()
  let disposed = false
  let moonVisible = false
  let moonAttenuationSetting = true
  let latestSettings: ConstellationSettings | null = null
  let latestViewing = false
  let latestHudVisible = true

  for (const [id, metadata] of Object.entries(validated)) {
    const segGroup = segments[id as keyof typeof segments]
    const starRows = segGroup.stars.map(([, hyg]) => {
      const row = rowsById.get(hyg)
      if (row === undefined) throw new Error(`Missing HYG star ${hyg} for constellation art: ${id}`)
      return row
    })
    const frame = computeConstellationArtFrame(id, positions, starRows, metadata)
    const geometry = createSphericalArtPatch(frame)
    const material = new ShaderMaterial({
      uniforms: {
        ...sharedUniforms,
        uMap: { value: null as Texture | null },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    })
    const mesh = new Mesh(geometry, material)
    mesh.name = `constellation-art-${id}`
    mesh.frustumCulled = true
    mesh.renderOrder = -0.7
    mesh.visible = false
    group.add(mesh)
    slots.set(id, { id, metadata, mesh, status: 'idle', texture: null })
  }

  function syncFailureState() {
    onStatusChange?.([...slots.values()].some(slot => slot.status === 'failed' || slot.status === 'unsupported'))
  }

  function applyVisibility() {
    const settings = latestSettings
    if (!settings) {
      group.visible = false
      return
    }
    const layers = computeEffectiveArtLayers(settings, latestViewing)
    sharedUniforms.uOutlineOpacity.value = layers.outline
    sharedUniforms.uFillOpacity.value = layers.fill
    sharedUniforms.uGlowStrength.value = layers.glow
    sharedUniforms.uHudAttenuation.value = !latestViewing && latestHudVisible ? 1 : 0
    moonAttenuationSetting = settings.artMoonAttenuation
    syncMoonUniform()

    let anyVisible = false
    const unlocked = new Set(settings.artUnlocked)
    const selected = new Set(settings.artSelected)
    for (const slot of slots.values()) {
      const wanted = settings.artEnabled && layers.anyActive && unlocked.has(slot.id) && selected.has(slot.id)
      if (wanted && slot.status === 'idle') loadSlot(slot)
      slot.mesh.visible = wanted && slot.status === 'ready'
      if (slot.mesh.visible) anyVisible = true
    }
    group.visible = anyVisible
  }

  function loadSlot(slot: ArtSlot) {
    if (slot.status !== 'idle') return
    if (maxTextureSize < slot.metadata.size) {
      slot.status = 'unsupported'
      syncFailureState()
      return
    }
    slot.status = 'loading'
    void loader.loadAsync(`${import.meta.env.BASE_URL}sky-dome/${slot.metadata.asset}`).then(texture => {
      if (disposed) {
        texture.dispose()
        return
      }
      // Keep linear RGB channel masks exact (no sRGB gamma curve distortion).
      texture.colorSpace = NoColorSpace
      texture.wrapS = ClampToEdgeWrapping
      texture.wrapT = ClampToEdgeWrapping
      slot.texture = texture
      slot.mesh.material.uniforms.uMap.value = texture
      slot.status = 'ready'
      applyVisibility()
      syncFailureState()
      requestRender()
    }, () => {
      if (disposed) return
      slot.status = 'failed'
      syncFailureState()
    })
  }

  function syncMoonUniform() {
    sharedUniforms.uMoonActive.value = moonVisible && moonAttenuationSetting ? 1 : 0
  }

  return {
    group,
    slots,
    sharedUniforms,
    setMoon(direction: Vector3 | null) {
      moonVisible = direction !== null
      if (direction) sharedUniforms.uMoonDir.value.copy(direction).normalize()
      syncMoonUniform()
    },
    setCameraForward(forward: Vector3) {
      sharedUniforms.uCameraForward.value.copy(forward)
    },
    update(settings: ConstellationSettings, viewing: boolean, hudVisible: boolean) {
      latestSettings = settings
      latestViewing = viewing
      latestHudVisible = hudVisible
      applyVisibility()
    },
    retryFailed() {
      for (const slot of slots.values()) {
        if (slot.status === 'failed') slot.status = 'idle'
      }
      syncFailureState()
      applyVisibility()
    },
    dispose() {
      disposed = true
      group.removeFromParent()
      for (const slot of slots.values()) {
        slot.texture?.dispose()
        slot.mesh.geometry.dispose()
        slot.mesh.material.dispose()
      }
      slots.clear()
    },
  }
}
