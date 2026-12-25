import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { getToken } from './sync'
import { fetchExamHistory, type ServerExamHistory } from './examServer'
import { fmtDate } from './date'
import { mergeExamEvidence } from './examEvidence'

export function useExamEvidence() {
  const local = useLiveQuery(() => db.examResults.toArray(), [], [])
  const [remote, setRemote] = useState<ServerExamHistory[]>([])
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const token = getToken()
    if (!token) return
    let active = true
    const refresh = () => {
      if (document.hidden || getToken() !== token) return
      void fetchExamHistory().then(rows => {
        if (active && token === getToken()) { setRemote(rows); setUnavailable(false) }
      }).catch(() => { if (active) setUnavailable(true) })
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; document.removeEventListener('visibilitychange', refresh) }
  }, [])
  const evidence = useMemo(() => mergeExamEvidence(local, remote, ms => fmtDate(new Date(ms))), [local, remote])
  return { ...evidence, unavailable }
}
