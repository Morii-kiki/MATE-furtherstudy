import { useLayoutEffect, useState, type ReactNode } from 'react'
import { type AdaptiveViewportState } from '../utils/adaptiveViewport'
import { readAdaptiveViewport, ViewportContext } from '../utils/adaptiveViewportContext'

export default function AdaptiveViewport({ children }: { children: ReactNode }) {
  const [viewport, setViewport] = useState(readAdaptiveViewport)
  useLayoutEffect(() => {
    let frame = 0
    const root = document.documentElement
    const update = () => {
      frame = 0
      const next = readAdaptiveViewport()
      for (const key of ['width', 'height', 'left', 'top'] as const) {
        const name = `--app-viewport-${key}`, value = `${next[key]}px`
        if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value)
      }
      root.dataset.viewportLayout = next.compact ? 'compact' : 'wide'
      root.dataset.viewportShort = String(next.height < 500)
      root.dataset.viewportSegmented = String(next.segmented)
      setViewport(previous => Object.keys(next).every(key => previous[key as keyof AdaptiveViewportState] === next[key as keyof AdaptiveViewportState]) ? previous : next)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const visual = window.visualViewport
    const queries = [matchMedia('(horizontal-viewport-segments: 2)'), matchMedia('(vertical-viewport-segments: 2)')]
    const posture = (navigator as Navigator & { devicePosture?: EventTarget }).devicePosture
    update()
    window.addEventListener('resize', schedule, { passive: true })
    window.addEventListener('orientationchange', schedule, { passive: true })
    visual?.addEventListener('resize', schedule, { passive: true })
    visual?.addEventListener('scroll', schedule, { passive: true })
    queries.forEach(query => query.addEventListener('change', schedule))
    posture?.addEventListener('change', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('orientationchange', schedule)
      visual?.removeEventListener('resize', schedule)
      visual?.removeEventListener('scroll', schedule)
      queries.forEach(query => query.removeEventListener('change', schedule))
      posture?.removeEventListener('change', schedule)
    }
  }, [])
  return <ViewportContext.Provider value={viewport}>{children}</ViewportContext.Provider>
}
