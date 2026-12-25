import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigationType, type Location } from 'react-router-dom'
import { isUiMotionReduced, subscribeUiMotion } from '../utils/uiMotion'

type ViewTransitionHandle = { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void }
type MotionDocument = Document & { startViewTransition?: (update: () => void) => ViewTransitionHandle }
const prepareNothing = () => Promise.resolve()

/** Keep one live page: snapshots, not duplicate mounted routes, provide the crossfade. */
export default function RouteMotion({ children, prepare = prepareNothing, surfaceId = 'app-route-surface' }: {
  children: (location: Location, navigationType: ReturnType<typeof useNavigationType>) => ReactNode
  prepare?: (pathname: string) => Promise<unknown>
  surfaceId?: string
}) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const [displayed, setDisplayed] = useState({ location, navigationType })
  const current = useRef(location)
  const sequence = useRef(0)

  useEffect(() => {
    const surface = document.getElementById(surfaceId)
    if (!surface || current.current.key === location.key) return
    const id = ++sequence.current
    const student = surfaceId === 'app-route-surface'
    const samePage = current.current.pathname === location.pathname && (!student ||
      new URLSearchParams(current.current.search).get('subject') === new URLSearchParams(location.search).get('subject'))
    let cancelled = false
    let committed = false
    let animation: Animation | undefined
    let transition: ViewTransitionHandle | undefined
    let preloadTimeout: number | undefined
    let releasePreload: (() => void) | undefined
    const owns = () => !cancelled && sequence.current === id
    const commit = () => {
      if (!owns() || committed) return
      committed = true
      current.current = location
      flushSync(() => setDisplayed({ location, navigationType }))
      surface.inert = false
      surface.dataset.motionState = 'entering'
    }
    const settle = () => {
      if (!owns()) return
      surface.inert = false
      surface.dataset.motionState = 'idle'
      if (document.documentElement.dataset.uiMotion === 'route') delete document.documentElement.dataset.uiMotion
    }
    const stopMotion = () => {
      releasePreload?.()
      animation?.cancel()
      transition?.skipTransition()
      commit()
      surface.dataset.motionMode = isUiMotionReduced() ? 'reduced' : 'none'
      settle()
    }
    const onPreference = () => { if (isUiMotionReduced()) stopMotion() }
    const onVisibility = () => { if (document.hidden) stopMotion() }
    const unsubscribePreference = subscribeUiMotion(onPreference)
    document.addEventListener('visibilitychange', onVisibility)

    if (samePage || isUiMotionReduced() || document.hidden) {
      // Hashes and same-page query/history updates must never remount a form or animate scrolling.
      current.current = location
      setDisplayed({ location, navigationType })
      surface.dataset.motionMode = isUiMotionReduced() ? 'reduced' : 'none'
      surface.dataset.motionState = 'idle'
    } else {
      surface.inert = true
      surface.dataset.motionState = 'preparing'
      const direction = navigationType === 'POP' ? -1 : 1
      document.documentElement.style.setProperty('--route-motion-offset', `${direction * 12}px`)
      document.documentElement.style.setProperty('--academy-slide', (direction * 60)+'px')
      const run = async () => {
        // Warm only the destination module; bound the wait so a weak network cannot hold the old page forever.
        await Promise.race([
          prepare(location.pathname).catch(() => {}),
          new Promise<void>(resolve => { releasePreload = resolve; preloadTimeout = window.setTimeout(resolve, 180) }),
        ])
        window.clearTimeout(preloadTimeout)
        if (!owns() || committed) return
        if (isUiMotionReduced() || document.hidden) { stopMotion(); return }
        surface.dataset.motionState = 'leaving'
        const motionDocument = document as MotionDocument
        if (motionDocument.startViewTransition) {
          surface.dataset.motionMode = 'native'
          document.documentElement.dataset.uiMotion = 'route'
          try {
            transition = motionDocument.startViewTransition(commit)
            const finished = transition.finished.catch(() => {})
            const captured = await transition.ready.then(() => true, () => false)
            if (!owns()) return
            if (!captured) {
              transition.skipTransition()
              delete document.documentElement.dataset.uiMotion
              commit()
              if (isUiMotionReduced() || document.hidden) { stopMotion(); return }
              // A rejected native capture must still receive a visible entrance.
              surface.dataset.motionMode = 'fallback'
              animation = surface.animate([
                { opacity: 0, transform: student ? 'translateX(' + (direction * 60)+'px) scale(.93)' : `translateY(${direction * 12}px)` },
                { opacity: 1, transform: 'translateY(0)' },
              ], { duration: student ? 360 : 240, easing: 'cubic-bezier(.22,.8,.25,1)' })
              await animation.finished.catch(() => {})
              animation.cancel()
              settle()
              return
            }
            await finished
            // Capture can be skipped by the browser; navigation must still commit.
            commit()
            settle()
            return
          } catch {
            delete document.documentElement.dataset.uiMotion
          }
        }
        surface.dataset.motionMode = 'fallback'
        try {
          animation = surface.animate([
            { opacity: 1, transform: 'translateY(0)' },
            { opacity: .35, transform: student ? 'translateX(' + (-direction*22)+'px) scale(.98)' : `translateY(${-direction * 6}px)` },
          ], { duration: 90, easing: 'ease-out', fill: 'forwards' })
          await animation.finished
          if (!owns() || committed) return
          animation.cancel()
          commit()
          animation = surface.animate([
            { opacity: 0, transform: student ? 'translateX(' + (direction * 60)+'px) scale(.93)' : `translateY(${direction * 12}px)` },
            { opacity: 1, transform: 'translateY(0)' },
          ], { duration: student ? 360 : 240, easing: 'cubic-bezier(.22,.8,.25,1)' })
          await animation.finished
        } catch {
          // Cancellation, unsupported WAAPI, or a hidden tab must not strand navigation.
          commit()
        } finally {
          animation?.cancel()
          settle()
        }
      }
      void run()
    }
    return () => {
      cancelled = true
      releasePreload?.()
      window.clearTimeout(preloadTimeout)
      unsubscribePreference()
      document.removeEventListener('visibilitychange', onVisibility)
      animation?.cancel()
      transition?.skipTransition()
      surface.inert = false
      surface.dataset.motionState = 'idle'
      if (document.documentElement.dataset.uiMotion === 'route') delete document.documentElement.dataset.uiMotion
    }
  }, [location, navigationType, prepare, surfaceId])

  return children(displayed.location, displayed.navigationType)
}
