import { createContext, useContext } from 'react'
import { resolveAdaptiveViewport, type AdaptiveViewportState, type ViewportRect } from './adaptiveViewport'

type FoldWindow = Window & { viewport?: { segments?: readonly ViewportRect[] | null } }
export function readAdaptiveViewport() {
  let segments: readonly ViewportRect[] | null | undefined
  try { segments = (window as FoldWindow).viewport?.segments } catch { /* Optional experimental API. */ }
  return resolveAdaptiveViewport(window.innerWidth, window.innerHeight, window.visualViewport, segments)
}
export const ViewportContext = createContext<AdaptiveViewportState | null>(null)
export const useAdaptiveViewport = () => useContext(ViewportContext) || readAdaptiveViewport()
