import { useEffect, useState } from 'react'

export type UiMotionPreference = 'system' | 'full' | 'reduced'
export const UI_MOTION_CHANGED_EVENT = 'mate-ui-motion-changed'
const mediaQuery = '(prefers-reduced-motion: reduce)'

export const getUiMotionPreference = (): UiMotionPreference => {
  const value = document.documentElement.dataset.uiMotionPreference
  return value === 'full' || value === 'reduced' ? value : 'system'
}
export const isUiMotionReduced = () => {
  const preference = getUiMotionPreference()
  return preference === 'reduced' || (preference === 'system' && window.matchMedia(mediaQuery).matches)
}
// Persistence is an account setting; this only applies its presentation state.
export const applyUiMotionPreference = (value?: string) => {
  const preference: UiMotionPreference = value === 'full' || value === 'reduced' ? value : 'system'
  if (document.documentElement.dataset.uiMotionPreference === preference) return
  document.documentElement.dataset.uiMotionPreference = preference
  window.dispatchEvent(new Event(UI_MOTION_CHANGED_EVENT))
}
export const subscribeUiMotion = (listener: () => void) => {
  const query = window.matchMedia(mediaQuery)
  query.addEventListener('change', listener)
  window.addEventListener(UI_MOTION_CHANGED_EVENT, listener)
  return () => {
    query.removeEventListener('change', listener)
    window.removeEventListener(UI_MOTION_CHANGED_EVENT, listener)
  }
}
export const useUiReducedMotion = () => {
  const [reduced, setReduced] = useState(isUiMotionReduced)
  useEffect(() => {
    const update = () => setReduced(isUiMotionReduced())
    update()
    return subscribeUiMotion(update)
  }, [])
  return reduced
}
