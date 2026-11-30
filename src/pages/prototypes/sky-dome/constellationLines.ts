import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineSegments, ShaderMaterial } from 'three'
import segments from './constellationSegments.json'
import type { ConstellationSettings } from './constellationSettings'

export function resolveConstellationSegments(edges: readonly (readonly number[])[], rows: ReadonlyMap<number, number>) {
  return edges.map(([a, b]): [number, number] => {
    const start = rows.get(a)
    const end = rows.get(b)
    if (start === undefined || end === undefined) throw new Error(`Unknown HYG constellation endpoint: ${start === undefined ? a : b}`)
    return [start, end]
  })
}

export function createConstellationLines(starGeometry: BufferGeometry, ids: Uint32Array) {
  const rows = new Map<number, number>()
  const wanted = new Set(Object.values(segments).flatMap(({ stars }) => stars.map(([, hyg]) => hyg)))
  ids.forEach((id, row) => { if (wanted.has(id)) rows.set(id, row) })
  const groups = Object.entries(segments).map(([id, { segments }]) => ({ id, edges: resolveConstellationSegments(segments, rows) }))
  const maxIndices = 2 * groups.reduce((sum, group) => sum + group.edges.length, 0)
  const geometry = new BufferGeometry()
  // Use the points' exact GPU positions. Only the line index changes when toggling groups.
  geometry.setAttribute('position', starGeometry.getAttribute('position'))
  const index = new BufferAttribute(new Uint32Array(maxIndices), 1).setUsage(DynamicDrawUsage)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const material = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(0xabd7f6) }, uOpacity: { value: 0.45 } },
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
        if (vHeight < 0.0) discard;
        gl_FragColor = vec4(uColor, uOpacity);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new LineSegments(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -0.5
  mesh.visible = false
  let selection: ConstellationSettings['selected'] | null = null
  let magnitudeCutoff = 0
  return {
    mesh,
    update(settings: ConstellationSettings, visibleStarCount: number) {
      if (selection !== settings.selected || magnitudeCutoff !== visibleStarCount) {
        selection = settings.selected
        magnitudeCutoff = visibleStarCount
        let count = 0
        const used = new Set<number>()
        for (const group of groups) {
          if (!selection.includes(group.id)) continue
          for (const [a, b] of group.edges) {
            if (a >= magnitudeCutoff || b >= magnitudeCutoff) continue
            const key = Math.min(a, b) * ids.length + Math.max(a, b)
            if (used.has(key)) continue
            used.add(key)
            index.array[count++] = a
            index.array[count++] = b
          }
        }
        geometry.setDrawRange(0, count)
        index.clearUpdateRanges()
        if (count) {
          index.addUpdateRange(0, count)
          index.needsUpdate = true
        }
      }
      material.uniforms.uOpacity.value = settings.opacity
      mesh.visible = settings.enabled && settings.opacity > 0 && geometry.drawRange.count > 0
    },
    dispose() {
      mesh.removeFromParent()
      // The points own the shared attribute and release it with their geometry.
      geometry.deleteAttribute('position')
      geometry.dispose()
      material.dispose()
    },
  }
}
