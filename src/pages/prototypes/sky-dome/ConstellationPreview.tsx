import { useEffect, useRef } from 'react'
import { CONSTELLATION_BY_ID } from './constellationCatalog'
import type { ConstellationId } from './constellationCatalog'
import {
  loadConstellationArtMask,
  loadConstellationPreviewGeometries,
  renderConstellationPreview,
} from './constellationPreviewCanvas'
import type { PreviewTone } from './constellationPreviewCanvas'

export function ConstellationPreview({ id, tone, width = 440, height = 300 }: {
  id: ConstellationId
  tone: PreviewTone
  width?: number
  height?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const definition = CONSTELLATION_BY_ID[id]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    // Paint backdrop immediately so layout is crisp before async assets arrive.
    renderConstellationPreview(canvas, null, null, tone)

    let loadedMask: ImageData | null = null
    let loadedGeometry: Awaited<ReturnType<typeof loadConstellationPreviewGeometries>>[ConstellationId] | null = null
    const redraw = () => {
      if (cancelled || !canvasRef.current) return
      renderConstellationPreview(canvasRef.current, loadedMask, loadedGeometry, tone)
    }

    void loadConstellationArtMask(id).then(mask => {
      loadedMask = mask
      redraw()
    })
    void loadConstellationPreviewGeometries().then(geometries => {
      loadedGeometry = geometries[id] ?? null
      redraw()
    }, () => {
      // Keep illustration visible even if star catalog cannot be fetched in offline/test contexts.
    })

    return () => { cancelled = true }
  }, [id, tone])

  return (
    <canvas
      ref={canvasRef}
      className="constellation-preview-canvas"
      width={width}
      height={height}
      role="img"
      aria-label={`${definition.ja}（${definition.en}）の星座イラストと星座線プレビュー`}
    />
  )
}
