export type ViewportRect = { left: number; top: number; width: number; height: number }
export type VisualViewportInfo = { height: number; offsetTop?: number; scale?: number }
export type AdaptiveViewportState = ViewportRect & { compact: boolean; segmented: boolean }

const positive = (value: number, fallback: number) => Number.isFinite(value) && value > 0 ? value : fallback

// A seamless fold uses the full viewport. Only a reported physical gap needs
// conservative single-segment placement; unsupported browsers use normal reflow.
export function resolveAdaptiveViewport(width: number, height: number, visual?: VisualViewportInfo | null, segments?: readonly ViewportRect[] | null): AdaptiveViewportState {
  const layoutWidth = positive(width, 320), layoutHeight = positive(height, 640)
  const unzoomed = visual && Math.abs((visual.scale ?? 1) - 1) < 0.02
  const visibleHeight = unzoomed ? Math.min(layoutHeight, positive(visual.height, layoutHeight)) : layoutHeight
  const visibleTop = unzoomed ? Math.min(Math.max(0, visual.offsetTop || 0), layoutHeight - visibleHeight) : 0
  const valid = (segments || []).slice(0, 8).filter(rect => [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)
    && rect.left >= 0 && rect.top >= 0 && rect.width >= 240 && rect.height >= 160
    && rect.left + rect.width <= layoutWidth + 1 && rect.top + rect.height <= layoutHeight + 1)
  const hasGap = valid.some((a, i) => valid.slice(i + 1).some(b => {
    const horizontalGap = Math.max(a.left, b.left) - Math.min(a.left + a.width, b.left + b.width)
    const verticalGap = Math.max(a.top, b.top) - Math.min(a.top + a.height, b.top + b.height)
    const overlapY = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
    const overlapX = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
    return (horizontalGap > 1 && overlapY > 0) || (verticalGap > 1 && overlapX > 0)
  }))
  const candidates = hasGap ? valid.map(rect => ({ ...rect, top: Math.max(rect.top, visibleTop),
    height: Math.min(rect.top + rect.height, visibleTop + visibleHeight) - Math.max(rect.top, visibleTop) }))
    .filter(rect => rect.height > 0).sort((a, b) => b.width * b.height - a.width * a.height || a.top - b.top || a.left - b.left) : []
  const surface = candidates[0] || { left: 0, top: visibleTop, width: layoutWidth, height: visibleHeight }
  return { ...surface, compact: surface.width < 1024 || surface.height < 500, segmented: candidates.length > 0 }
}
