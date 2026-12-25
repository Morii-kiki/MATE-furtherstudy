import { useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

type MotionRun = {
  cancel: (commitPending?: boolean, synchronous?: boolean) => void
}

/** Only changes lesson presentation state. Persistence always finishes first. */
export function useLessonMotion(reducedMotion: boolean) {
  const contentRef = useRef<HTMLDivElement>(null)
  const active = useRef<MotionRun | null>(null)
  const reduced = useRef(reducedMotion)
  reduced.current = reducedMotion

  const changeView = useCallback((update: () => void): Promise<void> => {
    active.current?.cancel()
    const surface = contentRef.current
    if (!surface || reduced.current || document.hidden) {
      update()
      return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
      let committed = false
      let cancelled = false
      let transition: ViewTransition | undefined
      const animations: Animation[] = []
      const commit = (synchronous = true) => {
        if (committed) return
        committed = true
        if (synchronous) flushSync(update)
        else update()
        resolve()
      }
      const clean = () => {
        if (active.current !== run) return
        active.current = null
        surface.dataset.motionState = 'idle'
        document.documentElement.removeAttribute('data-lesson-motion')
      }
      const run: MotionRun = {
        cancel: (commitPending = true, synchronous = true) => {
          cancelled = true
          if (commitPending) commit(synchronous)
          else resolve()
          transition?.skipTransition()
          animations.forEach((animation) => animation.cancel())
          clean()
        },
      }
      active.current = run
      surface.dataset.motionState = 'exiting'

      const enter = () => {
        if (cancelled) return
        if (typeof surface.animate !== 'function') { clean(); return }
        surface.dataset.motionState = 'entering'
        // WAAPI keeps cosmetic frames outside React. No permanent will-change.
        const animation = surface.animate([
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 240, easing: 'cubic-bezier(.22,.8,.25,1)' })
        animations.push(animation)
        animation.finished.then(clean, clean)
      }

      // Do not compete with the route snapshot during navigation.
      if (typeof document.startViewTransition === 'function' && !document.documentElement.hasAttribute('data-ui-motion')) {
        document.documentElement.setAttribute('data-lesson-motion', 'switch')
        try {
          transition = document.startViewTransition(() => {
            if (cancelled) return
            commit()
            surface.dataset.motionState = 'entering'
          })
          let nativeFallback = false
          const ready = transition.ready.then(() => true, () => { nativeFallback = true; return false })
          const updated = transition.updateCallbackDone.then(() => true, () => { nativeFallback = true; return false })
          Promise.all([ready, updated]).then(([wasReady, wasUpdated]) => {
            if ((!wasReady || !wasUpdated) && !cancelled) {
              if (!wasUpdated) commit()
              document.documentElement.removeAttribute('data-lesson-motion')
              enter()
            }
          }).catch(() => { if (!cancelled) { commit(); clean() } })
          transition.finished.then(() => {
            if (!nativeFallback) clean()
          }, () => { if (!nativeFallback) clean() })
          return
        } catch {
          document.documentElement.removeAttribute('data-lesson-motion')
        }
      }

      if (typeof surface.animate !== 'function') { commit(); clean(); return }
      const exit = surface.animate([
        { opacity: 1, transform: 'translateY(0)' },
        { opacity: 0, transform: 'translateY(-5px)' },
      ], { duration: 90, easing: 'ease-out', fill: 'forwards' })
      animations.push(exit)
      exit.finished.then(() => {
        if (cancelled) return
        commit()
        exit.cancel()
        enter()
      }, () => {
        if (!cancelled) { commit(); clean() }
      })
    })
  }, [])

  useEffect(() => {
    if (reducedMotion) active.current?.cancel(true, false)
  }, [reducedMotion])
  useEffect(() => {
    const stopWhenHidden = () => { if (document.hidden) active.current?.cancel(true, false) }
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden)
      active.current?.cancel(false)
    }
  }, [])

  return { contentRef, changeView }
}
