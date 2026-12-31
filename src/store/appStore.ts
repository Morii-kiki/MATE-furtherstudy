import { create } from 'zustand'
import { db } from '../db/db'
import { XP } from '../utils/xp'
import { withShareCodePath } from '../utils/clientErrorReporter'

export type HomeStage = 'basic' | 'junior'

interface AppState {
  xp: number
  settings: Record<string, string>
  ready: boolean
  /** The current account can adjust its stage in Settings. */
  homeStage: HomeStage | null
  load: () => Promise<void>
  setHomeStage: (stage: HomeStage | null) => void
  addXp: (amount: number) => Promise<void>
  setSetting: (key: string, value: string) => Promise<void>
  resetAll: () => Promise<void>
}

export const useAppStore = create<AppState>((set) => ({
  xp: 0,
  settings: {},
  ready: false,
  homeStage: null,
  load: async () => {
    const settings: Record<string, string> = {}
    const rows = await db.settings.toArray()
    for (const r of rows) settings[r.key] = r.value
    set({ settings, ready: true, homeStage: settings.academyStage === 'basic' ? 'basic' : 'junior' })
  },
  setHomeStage: (homeStage) => {
    set({ homeStage })
  },
  addXp: async (amount) => {
    let next = 0
    await db.transaction('rw', db.settings, async () => {
      const row = await db.settings.get('xp')
      next = (Number(row?.value) || 0) + amount
      await db.settings.put({ key: 'xp', value: String(next) })
    })
    set({ xp: next })
  },
  setSetting: async (key, value) => {
    set((s) => ({ settings: { ...s.settings, [key]: value } }))
    await db.settings.put({ key, value })
  },
  resetAll: async () => {
    await db.delete()
    location.assign(withShareCodePath(location.pathname + location.search + location.hash))
  },
}))

export const initXp = async () => {
  const row = await db.settings.get('xp')
  useAppStore.setState({ xp: row ? Number(row.value) || 0 : 0 })
}

export { XP }
