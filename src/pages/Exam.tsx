import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { ExamResult, Question, Subject } from '../db/types'
import { HISTORICAL_PAPERS, papersBySubject, type HistoricalPaper } from '../data/papers'
import { examResponse, QUESTION_KIND_LABELS, responseText, type ExamQuestionKind, type ExamQuestionSpec, type ExamResponse, type MathResponse } from '../data/examResponses'
import { ENGLISH_PAPER_STRUCTURES } from '../data/englishPaperStructure'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { draftReceipt, pendingServerDraft, attemptQuestionMap, defaultQuestionMap, elapsedExamMinutes, ensureAssetQuestions, legacyChoiceNumbersForAttempt, mergeSubmittedFeedback, optionsForKind, optionsForQuestion, questionKindsForSubject, questionResponseAnswered, remainingSeconds, shouldUpgradeLegacyEnglish, unansweredQuestions, type ExamAttempt } from '../utils/examAttempt'
import { initXp } from '../store/appStore'
import { XP } from '../utils/xp'
import { unlockAchievement } from '../utils/achievements'
import { getSyncStatus, isLoggedIn, SYNC_CHANGED_EVENT, syncQuiet } from '../utils/sync'
import { isUiMotionReduced } from '../utils/uiMotion'
import { todayStr } from '../utils/date'
import { ALL_QUESTIONS } from '../data/questions'
import { recordWrongAnswer } from '../utils/wrongbook'
import { pushToast } from '../store/toastStore'
import AnswerEditor from '../components/exam/AnswerEditor'
import { Dialog } from '../components/ui'
import QuestionMapEditor from '../components/exam/QuestionMapEditor'
import GradingReport from '../components/exam/GradingReport'
import { openDraftPrintWindow } from '../utils/draftPrint'
import './examMapToggle.css'
import { fetchExamCatalog, fetchExamHistory, fetchServerExam, saveServerExam, startServerExam, type ServerExamAttempt, type ServerExamHistory, type ServerExamProfile, type FormalExamAsset } from '../utils/examServer'

type Phase = 'library' | 'briefing' | 'doing' | 'review' | 'result'
type PracticeCheck = 'correct' | 'wrong'
const subjectName = (subject: Subject) => subject === 'english' ? '英语' : '高等数学'
const formatTime = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':')
const button = 'min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:border-blue-300 disabled:opacity-40'
const primary = 'min-h-11 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40'

type PdfState = 'checking' | 'ready' | 'missing'
type PaperStatus =
  | { kind: 'new' }
  | { kind: 'doing'; attempt: ExamAttempt; answered: number; total: number; remaining: number }
  | { kind: 'submitted'; attempt: ExamAttempt }
  | { kind: 'scored'; attempt?: ExamAttempt; result: ExamResult }

const probePdf = async (url: string): Promise<boolean> => {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    return res.ok && /pdf/i.test(res.headers.get('content-type') || '')
  } catch { return false }
}

const paperStatusOf = (paper: HistoricalPaper, attempts: ExamAttempt[], history: ExamResult[]): PaperStatus => {
  const mine = attempts.filter(attempt => attempt.paperId === paper.id)
  const ongoing = mine.filter(attempt => !attempt.submittedAt).sort((a, b) => (b.updatedAt || b.startedAt) - (a.updatedAt || a.startedAt))[0]
  if (ongoing) {
    const map = attemptQuestionMap(paper, ongoing)
    return { kind: 'doing', attempt: ongoing, answered: map.filter(question => questionResponseAnswered(question, ongoing.answers?.[String(question.number)])).length, total: map.length, remaining: remainingSeconds(ongoing.endsAt) }
  }
  const submitted = mine.filter(attempt => attempt.submittedAt).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))[0]
  const results = history.filter(result => result.subject === paper.subject && (result.attemptId ? mine.some(attempt => attempt.id === result.attemptId) || result.attemptId === submitted?.id : result.title === paper.title)).sort((a, b) => b.createdAt - a.createdAt)
  const result = submitted ? results.find(item => item.attemptId === submitted.id) || results.find(item => !item.attemptId) : results[0]
  if (submitted) return result ? { kind: 'scored', attempt: submitted, result } : { kind: 'submitted', attempt: submitted }
  return results[0] ? { kind: 'scored', result: results[0] } : { kind: 'new' }
}

export default function Exam() {
  const [params] = useSearchParams()
  const [subject, setSubject] = useState<Subject>(params.get('subject') === 'math' ? 'math' : 'english')
  const [selectedPaper, setSelectedPaper] = useState<HistoricalPaper>(() => papersBySubject(subject)[0])
  const [phase, setPhase] = useState<Phase>('library')
  const [attemptId, setAttemptId] = useState('')
  const [answers, setAnswers] = useState<Record<string, ExamResponse>>({})
  const [questionMap, setQuestionMap] = useState<ExamQuestionSpec[]>(() => defaultQuestionMap(selectedPaper))
  const [paperStructureVersion, setPaperStructureVersion] = useState<string>()
  const [legacyChoiceNumbers, setLegacyChoiceNumbers] = useState<number[]>([])
  const [marks, setMarks] = useState<Set<string>>(new Set())
  const [current, setCurrent] = useState(1)
  const [startedAt, setStartedAt] = useState(0)
  const [endsAt, setEndsAt] = useState(0)
  const [submittedAt, setSubmittedAt] = useState<number>()
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [syncStatus, setSyncStatus] = useState(getSyncStatus)
  const [mobileTab, setMobileTab] = useState<'paper' | 'answer'>('paper')
  const [wideAnswer, setWideAnswer] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [navFilter, setNavFilter] = useState<'all' | 'unanswered' | 'marked'>('all')
  const [scoreInput, setScoreInput] = useState('')
  const [savedResult, setSavedResult] = useState(false)
  const [error, setError] = useState('')
  const [submitBusy, setSubmitBusy] = useState(false), [assetBusy, setAssetBusy] = useState(false)
  const assetOperations = useRef(0)
  const assetActivity = useCallback((delta: 1 | -1) => { assetOperations.current = Math.max(0, assetOperations.current + delta); setAssetBusy(assetOperations.current > 0) }, [])
  const [gradeMode, setGradeMode] = useState<'self' | 'server'>('self')
  // 练习模式：公布逐题参考答案后自主核分，代替整卷交卷后的 AI 批分。
  const [practiceMode, setPracticeMode] = useState(false)
  const [practiceChecks, setPracticeChecks] = useState<Record<string, PracticeCheck>>({})
  const [revealedPractice, setRevealedPractice] = useState<number[]>([])
  const recordedPractice = useRef<Set<string>>(new Set())
  const [catalog, setCatalog] = useState<ServerExamProfile[]>([]), [catalogError, setCatalogError] = useState('')
  const [serverHistory, setServerHistory] = useState<ServerExamHistory[]>([]), [historyError, setHistoryError] = useState('')
  const [serverAttempt, setServerAttempt] = useState<ServerExamAttempt | null>(null)
  const serverAttemptRef = useRef(serverAttempt)
  serverAttemptRef.current = serverAttempt
  const [serverSave, setServerSave] = useState<'saved' | 'saving' | 'error'>('saved')
  const [paperPdfStates, setPaperPdfStates] = useState<Record<string, PdfState>>({})
  const [readingPdfState, setReadingPdfState] = useState<PdfState>('checking')
  const [pdfCheckNonce, setPdfCheckNonce] = useState(0)
  const serverSession = useRef<{ id: string; revision: number } | null>(null)
  const serverChain = useRef<Promise<unknown>>(Promise.resolve())
  const lastTimeoutSubmit = useRef(0)
  const enqueueServer = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const next = serverChain.current.catch(() => {}).then(operation)
    serverChain.current = next
    return next
  }, [])
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const submitting = useRef(false)
  const beginning = useRef(false)
  const scoring = useRef(false)
  const choiceCardRef = useRef<HTMLDivElement>(null)
  const choiceMotion = useRef<{ animations: Animation[]; pending?: () => void }>({ animations: [] })
  const saveSequence = useRef(0)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const draft = useRef<ExamAttempt | null>(null)
  draft.current = { id: attemptId, attemptId, paperId: selectedPaper.id, startedAt, endsAt, answers, marks: [...marks], current, submittedAt, answerSchema: 2, questionMap, paperStructureVersion, legacyChoiceNumbers,
    ...(practiceMode ? { practiceMode, practiceChecks } : {}),
    ...(serverSession.current ? { serverExamId: serverSession.current.id, serverRevision: serverSession.current.revision } : {}) }
  const attempts = useLiveQuery(() => db.table('examAttempts').toArray() as Promise<ExamAttempt[]>, [], [])
  const history = useLiveQuery(() => db.examResults.toArray(), [], [])
  const attemptAssets = useLiveQuery(() => attemptId ? db.examAssets.where('attemptId').equals(attemptId).toArray() : [], [attemptId], [])
  const unfinishedAttempts = [...attempts].filter(attempt => !attempt.submittedAt).sort((a, b) => b.startedAt - a.startedAt)
  const resumeAttempt = unfinishedAttempts[0]
  const activeQuestion = questionMap.find(question => question.number === current) || questionMap[0]
  const formalAssetNumbers = attemptAssets.filter(asset => asset.role === 'answer-photo' || asset.role === 'answer-drawing').map(asset => asset.questionNo)
  const questionAnswered = (number: number) => {
    const question = questionMap.find(question => question.number === number)
    return question ? questionResponseAnswered(question, answers[String(number)], formalAssetNumbers.includes(number), legacyChoiceNumbers.includes(number)) : false
  }
  const unanswered = unansweredQuestions(questionMap, answers, formalAssetNumbers, legacyChoiceNumbers)
  const answeredCount = questionMap.length - unanswered.length
  const elapsedMinutes = elapsedExamMinutes(startedAt, endsAt, submittedAt)
  const papers = papersBySubject(subject)
  const checkedPaperCount = papers.filter(paper => paperPdfStates[paper.id] === 'ready').length
  const pdfProbeDone = papers.every(paper => paperPdfStates[paper.id] && paperPdfStates[paper.id] !== 'checking')
  const selectedPdfState = paperPdfStates[selectedPaper.id] || 'checking'
  const paperCountLabel = !pdfProbeDone ? `${papers.length} 套 · 正在检查原卷…` : checkedPaperCount === papers.length ? `${papers.length} 套 · 含解析 PDF` : checkedPaperCount === 0 ? `${papers.length} 套 · 暂无可打开原卷（0 / ${papers.length}）` : `${papers.length} 套 · 原卷可打开 ${checkedPaperCount} / ${papers.length}`
  const recentHistory = [...history].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8)
  const availableProfile = catalog.find(profile => profile.paperId === selectedPaper.id)
  // 练习模式只使用逐题核验过的真题数据（当前为 2025 高数），其他年份继续整卷考。
  const practiceReference = useMemo(() => {
    const map = new Map<number, Question>()
    if (selectedPaper.subject !== 'math') return map
    for (const item of ALL_QUESTIONS) {
      if (item.subject !== 'math' || item.source !== 'historical' || item.sourceYear !== selectedPaper.year || !item.sourceQuestionNo) continue
      const number = Number(item.sourceQuestionNo)
      if (Number.isInteger(number) && number > 0 && item.answer.trim()) map.set(number, item)
    }
    return map
  }, [selectedPaper.subject, selectedPaper.year])
  const practiceReady = practiceReference.size > 0
  const practiceOn = practiceMode && practiceReady
  const practiceChecked = Object.keys(practiceChecks).length
  const practiceCorrect = Object.values(practiceChecks).filter(result => result === 'correct').length
  const isLibrary = phase === 'library'
  const formalAssets = async (id: string): Promise<FormalExamAsset[]> => (await db.examAssets.where('attemptId').equals(id).toArray())
    .filter(asset => asset.role === 'answer-photo' || asset.role === 'answer-drawing')
    .map(asset => ({ questionNo: asset.questionNo, role: asset.role as FormalExamAsset['role'], dataUrl: asset.dataUrl }))

  // 练习模式的错题实时进错题本，与随机练习保持一致。
  const recordPracticeMistake = useCallback(async (reference: Question, wrongAnswer: string) => {
    try {
      const result = await recordWrongAnswer(reference, wrongAnswer)
      const before = Number((await db.settings.get('wrongTotal'))?.value) || 0
      await db.settings.put({ key: 'wrongTotal', value: String(before + 1) })
      pushToast({ icon: '📕', title: result.added ? '已即时加入错题本' : '错题本已更新', desc: `${reference.sourceYear} 第 ${reference.sourceQuestionNo} 题` })
      void syncQuiet()
    } catch {
      pushToast({ icon: '!', title: '错题本保存失败', desc: '请稍后到错题本手动添加。' })
    }
  }, [])
  const markPractice = useCallback((number: number, result: PracticeCheck) => {
    setPracticeChecks(previous => ({ ...previous, [String(number)]: result }))
    if (result !== 'wrong') return
    const reference = practiceReference.get(number)
    if (!reference || recordedPractice.current.has(`${attemptId}:${number}`)) return
    recordedPractice.current.add(`${attemptId}:${number}`)
    void recordPracticeMistake(reference, String(examResponse(answers[String(number)]).choice || responseText(answers[String(number)]) || ''))
  }, [practiceReference, attemptId, answers, recordPracticeMistake])
  useEffect(() => {
    if (!practiceOn || (phase !== 'doing' && phase !== 'review')) return
    const reference = practiceReference.get(current)
    if (!reference || !optionsForQuestion(activeQuestion)) return
    const choice = examResponse(answers[String(current)], activeQuestion.kind).choice?.trim().toUpperCase()
    if (!choice) return
    const result: PracticeCheck = choice === reference.answer.trim().toUpperCase() ? 'correct' : 'wrong'
    if (practiceChecks[String(current)] === result) return
    markPractice(current, result)
  }, [answers, current, practiceOn, phase, activeQuestion, practiceReference, practiceChecks, attemptId, markPractice])

  useEffect(() => {
    let active = true
    void fetchExamCatalog().then(items => { if (active) { setCatalog(items); setCatalogError('') } }).catch(() => { if (active) setCatalogError('服务器阅卷目录暂不可用，自主核分不受影响') })
    if (isLoggedIn()) void fetchExamHistory().then(items => { if (active) { setServerHistory(items); setHistoryError('') } }).catch(cause => { if (active) setHistoryError((cause as Error).message) })
    return () => { active = false }
  }, [isLibrary])
  useEffect(() => {
    if (phase !== 'result' || !serverAttempt?.submittedAt) return
    let stopped = false, timer: ReturnType<typeof setTimeout>, delay = 5000, version = serverAttemptRef.current?.report?.version
    const update = async () => {
      try {
        const value = await fetchServerExam(serverAttempt.id)
        if (stopped || serverSession.current?.id !== value.id) return
        setServerAttempt(value)
        delay = value.report?.version === version ? Math.min(delay * 1.5, 30000) : 5000
        version = value.report?.version
        if (value.report?.complete && !value.report.rows.some(row => row.appealPending)) return
      } catch { if (!stopped) delay = Math.min(delay * 2, 30000) }
      if (!stopped) timer = setTimeout(() => void update(), document.hidden ? 30000 : delay)
    }
    timer = setTimeout(() => void update(), delay)
    return () => { stopped = true; clearTimeout(timer) }
  }, [phase, serverAttempt?.id, serverAttempt?.submittedAt])

  useEffect(() => {
    const changed = () => setSyncStatus(getSyncStatus())
    window.addEventListener(SYNC_CHANGED_EVENT, changed)
    return () => window.removeEventListener(SYNC_CHANGED_EVENT, changed)
  }, [])
  const inWorkspace = phase === 'doing' || phase === 'review' || phase === 'result'
  const shownPdfUrl = phase === 'result' ? selectedPaper.answerUrl : selectedPaper.paperUrl
  useEffect(() => {
    let cancelled = false
    const list = papersBySubject(subject)
    setPaperPdfStates(Object.fromEntries(list.map(paper => [paper.id, 'checking' as PdfState])))
    for (const paper of list) void probePdf(paper.paperUrl).then(ready => {
      if (!cancelled) setPaperPdfStates(prev => ({ ...prev, [paper.id]: ready ? 'ready' : 'missing' }))
    })
    return () => { cancelled = true }
  }, [subject])
  useEffect(() => {
    if (!inWorkspace) return
    let cancelled = false
    setReadingPdfState('checking')
    void probePdf(shownPdfUrl).then(ready => { if (!cancelled) setReadingPdfState(ready ? 'ready' : 'missing') })
    return () => { cancelled = true }
  }, [inWorkspace, shownPdfUrl, pdfCheckNonce])
  useEffect(() => {
    if (phase === 'library') return
    const motion = choiceMotion.current
    motion.animations.forEach(animation => animation.cancel())
    motion.animations = []
    const pending = motion.pending
    motion.pending = undefined
    pending?.()
  }, [phase])
  useEffect(() => () => {
    const motion = choiceMotion.current
    motion.animations.forEach(animation => animation.cancel())
    motion.animations = []
    motion.pending = undefined
  }, [])
  useEffect(() => {
    if (!attemptId || !['doing', 'review', 'result'].includes(phase)) return
    // A server attempt is bound to its frozen profile. Unrelated local scratch
    // attachments stay in storage, but cannot create ungradable new questions.
    if (serverSession.current) return
    setQuestionMap(map => ensureAssetQuestions(map, attemptAssets.map(asset => asset.questionNo)))
  }, [attemptAssets, attemptId, phase])
  const writeAttempt = useCallback(async (reason?: 'manual' | 'timeout') => {
    const value = draft.current
    if (!value?.id) return
    const sequence = ++saveSequence.current
    const updatedAt = Date.now()
    setSaveState('saving')
    try {
      let finalized: ExamAttempt | undefined
      const token = value.serverExamId && !value.submittedAt ? crypto.randomUUID() : undefined
      let assets: FormalExamAsset[] = []
      await db.transaction('rw', db.table('examAttempts'), db.examAssets, async () => {
        const old = await db.table('examAttempts').get(value.id) as ExamAttempt | undefined
        if (old?.submittedAt) {
          finalized = { ...old, answers: value.submittedAt ? mergeSubmittedFeedback(old.answers, value.answers, old.questionMap || value.questionMap) : old.answers }
          // A stale active tab cannot modify already-submitted raw answers or
          // marks/map/current. The result screen can append feedback only.
          if (value.submittedAt) await db.table('examAttempts').put({ ...finalized, updatedAt })
          return
        }
        if (token) assets = await formalAssets(value.id)
        await db.table('examAttempts').put({ ...old, ...value, updatedAt,
          ...(token ? { draftToken: token, serverRevision: old?.serverRevision ?? value.serverRevision } : {}),
          submittedAt: old?.submittedAt || value.submittedAt || (reason ? updatedAt : undefined),
          submissionReason: old?.submissionReason || reason,
        })
      })
      if (finalized && !value.submittedAt) {
        const paper = HISTORICAL_PAPERS.find(paper => paper.id === finalized?.paperId) || HISTORICAL_PAPERS[0]
        setAnswers(finalized.answers); setQuestionMap(attemptQuestionMap(paper, finalized)); setMarks(new Set(finalized.marks))
        setPaperStructureVersion(finalized.paperStructureVersion); setLegacyChoiceNumbers(finalized.legacyChoiceNumbers || [])
        setSubmittedAt(finalized.submittedAt); setScoreInput(finalized.score === undefined ? '' : String(finalized.score)); setSavedResult(finalized.score !== undefined)
        setMobileTab('answer'); setPhase('result'); setError('此答卷已在另一标签页交卷，当前页面已切换为只读。')
      }
      if (sequence === saveSequence.current) setSaveState('saved')
      syncQuiet()
      const remote = serverSession.current
      if (remote && remote.id === value.id && token && !finalized && !reason) {
        setServerSave('saving')
        try {
          await enqueueServer(async () => {
            if (serverSession.current?.id !== remote.id) return
            const base = serverSession.current.revision
            const saved = await saveServerExam(remote.id, { baseRevision: base, answers: value.answers, assets, current: value.current, marks: value.marks })
            if (serverSession.current?.id !== saved.id) return
            serverSession.current.revision = saved.revision
            const confirmed = await db.transaction('rw', db.table('examAttempts'), async () => {
              const table = db.table('examAttempts')
              const receipt = draftReceipt(await table.get(value.id), saved.id, token, base, saved.revision)
              if (receipt) await table.update(value.id, receipt)
              return receipt?.confirmedToken === token
            })
            if (sequence !== saveSequence.current) return
            if (!confirmed) { setServerSave('error'); return }
            setServerSave('saved')
            setError(old => /服务器尚未确认交卷|服务器暂未确认保存|答卷保存过于频繁/.test(old) ? '' : old)
          })
        } catch (cause) { if (sequence === saveSequence.current) { setServerSave('error'); setError((cause as Error).message) } }
      }
    } catch (cause) { setSaveState('error'); throw cause }
  }, [enqueueServer])
  const flush = useCallback(async () => { if (saveTimer.current) clearTimeout(saveTimer.current); await writeAttempt() }, [writeAttempt])
  useEffect(() => () => {
    // SPA navigation must not discard the final debounced edit. Hard process
    // termination is still not guaranteed; visible save confirmation matters.
    if (['doing', 'review', 'result'].includes(phaseRef.current)) {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      void writeAttempt().catch(() => {})
    }
  }, [writeAttempt])
  useEffect(() => {
    if (phase !== 'doing' && phase !== 'review') return
    const finalized = attempts.find(attempt => attempt.id === attemptId && attempt.submittedAt)
    if (!finalized) return
    setAnswers(finalized.answers); setQuestionMap(attemptQuestionMap(selectedPaper, finalized)); setMarks(new Set(finalized.marks))
    setPaperStructureVersion(finalized.paperStructureVersion); setLegacyChoiceNumbers(finalized.legacyChoiceNumbers || [])
    setSubmittedAt(finalized.submittedAt); setScoreInput(finalized.score === undefined ? '' : String(finalized.score)); setSavedResult(finalized.score !== undefined)
    setPhase('result'); setMobileTab('answer')
  }, [attempts, attemptId, phase, selectedPaper])
  const submit = useCallback(async (reason: 'manual' | 'timeout' = 'manual') => {
    if (submitting.current) return
    if (assetOperations.current) { setError('正式图片／画板仍在保存，请稍候再交卷；当前答案不会被丢弃。'); return }
    if (reason === 'timeout' && serverSession.current) {
      if (Date.now() - lastTimeoutSubmit.current < 15000) return
      lastTimeoutSubmit.current = Date.now()
    }
    submitting.current = true; setSubmitBusy(true); setError('')
    try {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      if (serverSession.current) {
        await flush()
        const value = draft.current!, id = serverSession.current.id
        const saved = await enqueueServer(async () => {
          if (serverSession.current?.id !== id) throw new Error('当前答卷已切换，旧交卷请求已取消')
          return saveServerExam(id, { baseRevision: serverSession.current.revision, answers: value.answers, assets: await formalAssets(value.id), marks: value.marks, current: value.current }, true)
        })
        serverSession.current = { id: saved.id, revision: saved.revision }
        setServerAttempt(saved); setServerSave('saved'); setSubmittedAt(saved.submittedAt!); setPhase('result'); setMobileTab('answer')
        try { await db.table('examAttempts').put({ ...value, submittedAt: saved.submittedAt, serverExamId: saved.id, serverRevision: saved.revision, serverSavedAt: Date.now(), submissionReason: reason, updatedAt: Date.now() }); syncQuiet() }
        catch { setError('服务器已确认交卷；本机缓存更新失败，可以从服务器答卷列表重新打开。') }
      } else {
        await writeAttempt(reason)
        setSubmittedAt(Date.now()); setPhase('result'); setMobileTab('answer')
      }
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      if (reason === 'timeout') void unlockAchievement('overtime_exam')
    } catch (cause) { setError(serverSession.current ? `服务器尚未确认交卷，本机答案保留。${(cause as Error).message}` : '答卷未能保存，尚未交卷。请勿关闭页面，检查存储状态后重试。'); if (serverSession.current) setServerSave('error') }
    finally { submitting.current = false; setSubmitBusy(false) }
  }, [writeAttempt, flush, enqueueServer])
  useEffect(() => {
    if (phase !== 'doing' && phase !== 'review') return
    // 练习模式不计时，也不自动交卷；退出时只保留进度。
    if (practiceOn) { setSecondsLeft(remainingSeconds(endsAt)); return }
    const update = () => { const remaining = remainingSeconds(endsAt); setSecondsLeft(remaining); if (!remaining) void submit('timeout') }
    update(); const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [endsAt, phase, submit, practiceOn])
  useEffect(() => {
    if (!attemptId || !['doing', 'review', 'result'].includes(phase)) return
    saveSequence.current++
    setSaveState('saving')
    saveTimer.current = setTimeout(() => { void writeAttempt().catch(() => setError('自动保存失败，请不要关闭页面；可点击重试保存。')) }, serverSession.current ? 650 : 200)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [answers, attemptId, current, endsAt, marks, phase, selectedPaper.id, startedAt, questionMap, paperStructureVersion, legacyChoiceNumbers, submittedAt, practiceChecks, writeAttempt])
  useEffect(() => {
    if (phase !== 'doing' && phase !== 'review') return
    const persist = () => { if (document.hidden) void flush().catch(() => {}) }
    const beforeUnload = (event: BeforeUnloadEvent) => { void flush().catch(() => {}); event.preventDefault(); event.returnValue = '' }
    const pageHide = () => { void flush().catch(() => {}) }
    document.addEventListener('visibilitychange', persist); window.addEventListener('pagehide', pageHide); window.addEventListener('beforeunload', beforeUnload)
    return () => { document.removeEventListener('visibilitychange', persist); window.removeEventListener('pagehide', pageHide); window.removeEventListener('beforeunload', beforeUnload) }
  }, [phase, flush])

  const cancelChoiceMotion = (commitPending: 'flush' | 'async' | false = false) => {
    const motion = choiceMotion.current
    const pending = motion.pending
    motion.pending = undefined
    motion.animations.forEach(animation => animation.cancel())
    motion.animations = []
    if (choiceCardRef.current?.parentElement) choiceCardRef.current.parentElement.style.overflowX = ''
    if (pending) {
      if (commitPending === 'flush') flushSync(pending)
      else if (commitPending === 'async') pending()
    }
  }
  const choosePaper = (paper: HistoricalPaper) => {
    const commit = () => { setSelectedPaper(paper); setQuestionMap(defaultQuestionMap(paper)); setCurrent(1); setPracticeMode(false) }
    const card = choiceCardRef.current
    if (paper.id === selectedPaper.id) { cancelChoiceMotion(); commit(); return }
    cancelChoiceMotion('flush')
    if (!card || typeof card.animate !== 'function' || isUiMotionReduced() || document.hidden) { commit(); return }
    const host = card.parentElement
    if (host) host.style.overflowX = 'clip'
    // 与页面转场同款：离开 190ms；再从右侧 60px / 缩放 .925 / 透明度 .16 进入 380ms（UI 规范第 6 页）。
    const out = card.animate([
      { opacity: 1, transform: 'translateX(0) scale(1)' },
      { opacity: 0, transform: 'translateX(-28.8px) scale(.975)' },
    ], { duration: 190, easing: 'ease-in-out', fill: 'forwards' })
    choiceMotion.current = { animations: [out], pending: commit }
    out.finished.then(() => {
      if (choiceMotion.current.animations[0] !== out) return
      out.cancel()
      choiceMotion.current.pending = undefined
      flushSync(commit)
      const enter = card.animate([
        { opacity: .16, transform: 'translateX(60px) scale(.925)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' },
      ], { duration: 380, easing: 'cubic-bezier(.2,.76,.24,1)' })
      choiceMotion.current = { animations: [enter] }
      enter.finished.then(() => {
        if (choiceMotion.current.animations[0] !== enter) return
        choiceMotion.current = { animations: [] }
        if (host) host.style.overflowX = ''
      }, () => {})
    }, () => {})
  }
  const recheckPaperPdf = (paper: HistoricalPaper) => {
    setPaperPdfStates(prev => ({ ...prev, [paper.id]: 'checking' }))
    void probePdf(paper.paperUrl).then(ready => setPaperPdfStates(prev => ({ ...prev, [paper.id]: ready ? 'ready' : 'missing' })))
  }
  const resumeServer = async (id: string, cached?: ExamAttempt) => {
    if (submitting.current || beginning.current) return
    setError('')
    try {
      const remote = await fetchServerExam(id), local = (await db.table('examAttempts').get(id) as ExamAttempt | undefined) ?? cached
      const paper = HISTORICAL_PAPERS.find(p => p.id === remote.profile.paperId)
      if (!paper) throw new Error('服务器试卷不在当前目录中，请更新网页版本')
      const pendingLocal = local && pendingServerDraft(local)
      const keepLocal = pendingLocal && !remote.submittedAt && local.serverRevision === remote.revision
      const source = keepLocal ? local : remote
      const sourceAnswers = source.answers
      if (pendingLocal && !keepLocal) {
        const copyId = `${id}-recovery-${Date.now()}`, assets = await db.examAssets.where('attemptId').equals(id).toArray()
        await db.transaction('rw', db.table('examAttempts'), db.examAssets, async () => {
          await db.table('examAttempts').put({ ...local, id: copyId, attemptId: copyId, serverExamId: undefined, serverRevision: undefined, serverSavedAt: undefined, submittedAt: undefined })
          await db.examAssets.bulkPut(assets.map(asset => ({ ...asset, id: `${copyId}:${asset.questionNo}:${asset.role}`, attemptId: copyId })))
        })
        setError('较新服务器答卷已打开；此前本机未确认的内容已保留为独立恢复副本，可从未结束考试记录打开。')
      }
      const cacheAt = Date.now()
      await db.transaction('rw', db.table('examAttempts'), db.examAssets, async () => {
        await db.table('examAttempts').put({ id, attemptId: id, paperId: paper.id, startedAt: remote.startedAt, endsAt: remote.endsAt, answers: sourceAnswers, marks: source.marks, current: source.current,
          ...(keepLocal ? { draftToken: local.draftToken, confirmedToken: local.confirmedToken } : {}),
          submittedAt: remote.submittedAt || undefined, questionMap: remote.profile.questions, answerSchema: 2, serverExamId: id, serverRevision: remote.revision, serverSavedAt: keepLocal ? local.serverSavedAt : cacheAt, updatedAt: keepLocal ? local.updatedAt : cacheAt })
        if (!keepLocal) {
          await db.examAssets.where('attemptId').equals(id).filter(asset => asset.role === 'answer-photo' || asset.role === 'answer-drawing').delete()
          await db.examAssets.bulkPut(remote.assets.map(asset => ({ id: `${id}:${asset.questionNo}:${asset.role}`, attemptId: id, questionNo: asset.questionNo, role: asset.role, dataUrl: asset.dataUrl, mime: asset.dataUrl.slice(5, asset.dataUrl.indexOf(';')), updatedAt: Date.now() })))
        }
      })
      serverSession.current = { id, revision: remote.revision }; setServerAttempt(remote); setServerSave(keepLocal ? 'error' : 'saved'); setGradeMode('server')
      setPaperStructureVersion(undefined); setLegacyChoiceNumbers([])
      setSelectedPaper(paper); setSubject(paper.subject); setAnswers(sourceAnswers); setQuestionMap(remote.profile.questions); setAttemptId(id); setCurrent(source.current); setMarks(new Set(source.marks))
      setStartedAt(remote.startedAt); setEndsAt(remote.endsAt); setSubmittedAt(remote.submittedAt || undefined); setSecondsLeft(remainingSeconds(remote.endsAt)); setScoreInput(''); setSavedResult(false)
      setShowMap(false); setNavFilter('all'); setMobileTab(remote.submittedAt ? 'answer' : 'paper'); setPhase(remote.submittedAt ? 'result' : 'doing')
    } catch (cause) { setError((cause as Error).message) }
  }
  const begin = async () => {
    if (beginning.current) return
    if (selectedPdfState !== 'ready') { setError(selectedPdfState === 'checking' ? '正在检查原卷 PDF，请稍候再开始。' : '原卷 PDF 尚未挂载，暂时不能开始计时。补齐原卷后点「重新检测原卷」。'); return }
    beginning.current = true; setError('')
    const now = Date.now(), id = `${selectedPaper.id}-${now}-${crypto.randomUUID().slice(0, 8)}`, deadline = now + selectedPaper.durationMinutes * 60_000, first = questionMap[0].number
    // 练习模式固定自主核分、不计时，也不创建服务器考试。
    const practice = practiceMode && practiceReady
    try {
      const remote = !practice && gradeMode === 'server' && availableProfile ? await startServerExam(availableProfile) : null
      if (!practice && gradeMode === 'server' && !remote) throw new Error('此试卷尚无已发布评分档案，请刷新目录或选择自主核分')
      serverSession.current = remote ? { id: remote.id, revision: remote.revision } : null
      setServerAttempt(remote); setServerSave('saved')
      const actualId = remote?.id || id, actualStart = remote?.startedAt || now, actualEnd = remote?.endsAt || deadline, map = remote?.profile.questions || questionMap
      const structureVersion = !remote && selectedPaper.subject === 'english' ? map.every(question => question.verified) ? ENGLISH_PAPER_STRUCTURES[selectedPaper.year]?.version : 'custom-v1' : undefined
      await db.table('examAttempts').put({ id: actualId, attemptId: actualId, paperId: selectedPaper.id, startedAt: actualStart, endsAt: actualEnd, answers: {}, marks: [], current: first, questionMap: map, answerSchema: 2, paperStructureVersion: structureVersion, legacyChoiceNumbers: [], updatedAt: now, ...(practice ? { practiceMode: true, practiceChecks: {} } : {}), ...(remote ? { serverExamId: remote.id, serverRevision: remote.revision, serverSavedAt: Date.now() } : {}) })
      setPaperStructureVersion(structureVersion); setLegacyChoiceNumbers([])
      setPracticeChecks({}); setRevealedPractice([])
      recordedPractice.current = new Set()
      setAttemptId(actualId); setAnswers({}); setMarks(new Set()); setCurrent(map[0].number); setQuestionMap(map); setStartedAt(actualStart); setEndsAt(actualEnd)
      setSecondsLeft(selectedPaper.durationMinutes * 60); setSubmittedAt(undefined); setScoreInput(''); setSavedResult(false)
      setShowMap(false); setNavFilter('all'); setMobileTab('paper'); setPhase('doing'); syncQuiet()
    } catch (cause) { setError(serverSession.current ? '服务器考试已创建，但本机缓存失败，请从服务器答卷列表恢复。' : (cause as Error).message || '无法创建答卷，请检查存储状态后重试。尚未开始计时。') }
    finally { beginning.current = false }
  }
  const resume = (saved = resumeAttempt) => {
    if (!saved) return
    if (saved.serverExamId) { void resumeServer(saved.serverExamId, saved); return }
    serverSession.current = null; setServerAttempt(null); setGradeMode('self')
    const paper = HISTORICAL_PAPERS.find(item => item.id === saved.paperId)
    if (!paper) { setError('这份历史原卷已不在目录内，答卷仍保留，请联系管理员。'); return }
    const map = attemptQuestionMap(paper, saved)
    setPaperStructureVersion(shouldUpgradeLegacyEnglish(paper, saved) ? ENGLISH_PAPER_STRUCTURES[paper.year]?.version : saved.paperStructureVersion)
    setLegacyChoiceNumbers(legacyChoiceNumbersForAttempt(paper, saved))
    setSelectedPaper(paper); setSubject(paper.subject); setAnswers(saved.answers || {}); setQuestionMap(map)
    setAttemptId(saved.id || saved.attemptId || `${saved.paperId}-${saved.startedAt}`)
    setMarks(new Set(saved.marks || [])); setCurrent(map.some(question => question.number === saved.current) ? saved.current : map[0].number)
    setStartedAt(saved.startedAt); setEndsAt(saved.endsAt); setSubmittedAt(saved.submittedAt)
    setSecondsLeft(remainingSeconds(saved.endsAt)); setScoreInput(saved.score === undefined ? '' : String(saved.score)); setSavedResult(saved.score !== undefined)
    setNavFilter('all'); setShowMap(false); setError(''); setMobileTab(saved.submittedAt ? 'answer' : 'paper'); setPhase(saved.submittedAt ? 'result' : 'doing')
    setPracticeMode(Boolean(saved.practiceMode)); setPracticeChecks(saved.practiceChecks || {}); setRevealedPractice([]); recordedPractice.current = new Set()
  }
  const updateResponse = (number: number, value: MathResponse) => {
    // Keep ordinary English choices/text compatible with older string answers.
    // Optional AI/attachment metadata may use the already-supported object form.
    const simple = selectedPaper.subject === 'english' && !value.grade && !value.hasDrawing && !value.hasPhoto && !value.hasQuestionImage && !value.legacyNote && !value.steps?.length
    const stored: ExamResponse = simple && !(value.choice && value.text?.trim()) ? value.choice || value.text || '' : value
    setAnswers(previous => ({ ...previous, [String(number)]: stored }))
    setLegacyChoiceNumbers(previous => previous.includes(number) ? previous.filter(value => value !== number) : previous)
  }
  const toggleMark = (number: number) => setMarks(previous => { const next = new Set(previous), key = String(number); if (next.has(key)) next.delete(key); else next.add(key); return next })
  const changeWorkspaceTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'paper' : event.key === 'End' ? 'answer' : mobileTab === 'paper' ? 'answer' : 'paper'
    setMobileTab(next)
    document.getElementById(`exam-${next}-tab`)?.focus()
  }
  const scrollAnswerToTop = () => requestAnimationFrame(() => {
    document.querySelector('[data-testid="exam-answer-scroll"]')?.scrollTo({ top: 0 })
  })
  const changeQuestion = (number: number) => { setCurrent(number); setShowMap(false); scrollAnswerToTop() }
  const patchQuestion = (patch: Partial<ExamQuestionSpec>) => {
    setPaperStructureVersion('custom-v1')
    setQuestionMap(previous => previous.map(question => question.number === current ? { ...question, ...(patch.kind ? { maxWords: undefined, suggestedWords: undefined, note: undefined } : {}), ...patch, verified: false } : question))
  }
  const move = (delta: number) => { const index = questionMap.findIndex(question => question.number === current); setCurrent(questionMap[Math.max(0, Math.min(questionMap.length - 1, index + delta))].number); scrollAnswerToTop() }
  const printDrafts = () => {
    const items = questionMap.map(question => {
      const assets = attemptAssets.filter(asset => asset.questionNo === question.number)
      return {
        label: question.kind === 'writing' ? question.label : `第 ${question.label} 题`,
        section: question.section,
        answer: responseText(answers[String(question.number)], question.kind),
        note: assets.find(asset => asset.role === 'scratch-note')?.text || '',
        drawing: assets.find(asset => asset.role === 'scratch')?.dataUrl || null,
      }
    })
    if (!openDraftPrintWindow(`${selectedPaper.year} 年${subjectName(selectedPaper.subject)}真题 · 草稿与思路`, selectedPaper.title, items)) setError('浏览器拦截了打印窗口，请允许弹出窗口后重试。')
  }
  const exitExam = async () => {
    if (submitting.current) { setError('服务器正在接收交卷，请稍候再退出'); return }
    if (!window.confirm(practiceOn ? '结束练习？已作答与核分进度会保存，可随时从真题库继续，练习不计时。' : '退出前保存答卷。倒计时不会暂停，登录账号会自动同步服务器；离线时仅暂存。确定退出吗？')) return
    try { await flush(); setPracticeMode(false); setPhase('library'); if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}) }
    catch { setError('保存失败，未退出考场，请重试保存。') }
  }
  const saveScore = async () => {
    const score = Number(scoreInput)
    if (!scoreInput.trim() || !Number.isFinite(score) || score < 0 || score > selectedPaper.totalScore || savedResult || scoring.current) return
    scoring.current = true
    try {
      await flush(); let awarded = false
      await db.transaction('rw', db.examResults, db.settings, db.table('examAttempts'), async () => {
        const attempt = await db.table('examAttempts').get(attemptId)
        if (!attempt?.submittedAt) throw new Error('答卷未提交，请先交卷')
        if (attempt.score !== undefined) return
        await db.examResults.add({ attemptId, subject: selectedPaper.subject, title: selectedPaper.title, score, total: selectedPaper.totalScore, durationMinutes: elapsedMinutes, date: todayStr(), createdAt: Date.now(), scoreSource: 'self' })
        await db.table('examAttempts').update(attemptId, { score, scoreSource: 'self' })
        const xp = Number((await db.settings.get('xp'))?.value || 0)
        await db.settings.put({ key: 'xp', value: String(xp + XP.examTaken) }); awarded = true
      })
      setSavedResult(true); await initXp(); if (awarded && score >= selectedPaper.totalScore * .9) await unlockAchievement('exam_90'); syncQuiet()
    } catch (cause) { setError((cause as Error).message || '成绩保存失败，请重试。') }
    finally { scoring.current = false }
  }
  const addQuestion = () => { const number = Math.max(...questionMap.map(question => question.number)) + 1; setPaperStructureVersion('custom-v1'); setQuestionMap(previous => [...previous, { number, label: String(number), section: '补充答题记录', kind: 'unverified', verified: false }]); setCurrent(number) }
  const replaceQuestionMap = (map: ExamQuestionSpec[]) => { if (attemptId && phase !== 'briefing') setPaperStructureVersion('custom-v1'); setQuestionMap(map); if (!map.some(question => question.number === current)) setCurrent(map[0].number) }
  const saveLabel = serverSession.current ? submittedAt ? saveState === 'error' ? '服务器已接收交卷 · 本机缓存更新失败' : '服务器已接收交卷 · 报告自动更新' : saveState === 'error' ? '本机暂存失败，请保留页面重试' : serverSave === 'error' ? '本机已暂存 · 服务器尚未确认此答卷版本' : serverSave === 'saving' || saveState === 'saving' ? '本机暂存 · 正在保存服务器答卷…' : '服务器已确认保存答卷' : saveState === 'error' ? '答卷保存失败' : saveState === 'saving' ? '正在保存答卷…' : isLoggedIn()
    ? syncStatus.phase === 'saved' ? '答卷已保存到服务器' : `答卷已暂存 · ${syncStatus.message}` : '访客答卷已暂存本机 · 登录后可云存档'

  const renderNavigation = () => {
    const filtered = questionMap.filter(question => navFilter === 'all' || (navFilter === 'marked' ? marks.has(String(question.number)) : !questionAnswered(question.number)))
    const sections = [...new Set(filtered.map(question => question.section))]
    return <div data-testid="exam-navigation" className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3"><div className="mb-3 flex flex-wrap gap-1.5">{([['all', '全部'], ['unanswered', `未答 ${unanswered.length}`], ['marked', `标记 ${marks.size}`]] as const).map(([filter, label]) => <button key={filter} onClick={() => setNavFilter(filter)} className={`min-h-11 rounded-lg px-3 py-2 text-xs ${navFilter === filter ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}</div><div className="max-h-48 space-y-3 overflow-y-auto overscroll-contain">{sections.map(section => <div key={section}><div className="mb-2 text-[11px] text-slate-500">{section}</div><div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">{filtered.filter(question => question.section === section).map(question => { const answered = questionAnswered(question.number), marked = marks.has(String(question.number)); return <button key={question.number} data-testid={`exam-question-${question.number}`} aria-current={current === question.number ? 'true' : undefined} aria-label={`${question.kind === 'writing' ? question.label : `第 ${question.label} 题`}${answered ? '，已作答' : '，未作答'}${marked ? '，已标记' : ''}`} onClick={() => changeQuestion(question.number)} className={`relative min-h-11 rounded-lg border px-1 text-[11px] ${current === question.number ? 'border-blue-600 bg-blue-600 font-semibold text-white' : answered ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500'}`}>{question.label}{marked && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-white" />}</button> })}</div></div>)}{!filtered.length && <p className="py-3 text-center text-xs text-slate-400">此分类没有答题记录</p>}</div></div>
  }
  const mapControls = () => <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-semibold text-amber-900">按原卷调整答题卡，不改写原题</p><p className="mt-1 text-[11px] leading-5 text-amber-800">未核验年份的记录数仅供导航。更改题型不会清除已写答案；选词选项数量等请按原卷确认。</p><div className="mt-3 grid grid-cols-2 gap-3"><label className="text-xs text-amber-900">原卷题号<input aria-label="原卷题号" value={activeQuestion.label} onChange={event => patchQuestion({ label: event.target.value })} maxLength={20} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" /></label><label className="text-xs text-amber-900">题型<select aria-label="当前题型" value={activeQuestion.kind} onChange={event => { const kind = event.target.value as ExamQuestionKind; patchQuestion({ kind, options: optionsForKind(kind), section: QUESTION_KIND_LABELS[kind] }) }} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2">{questionKindsForSubject(selectedPaper.subject).map(kind => <option key={kind} value={kind}>{QUESTION_KIND_LABELS[kind]}</option>)}</select></label></div>{optionsForKind(activeQuestion.kind) && <label className="mt-3 block text-xs text-amber-900">选项字母 / 词库编号（逗号分隔）<input aria-label="选项范围" value={(activeQuestion.options || optionsForKind(activeQuestion.kind) || []).join(',')} onChange={event => patchQuestion({ options: [...new Set(event.target.value.toUpperCase().split(/[,，\s]+/).filter(Boolean))].slice(0, 26) })} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" /></label>}<button onClick={addQuestion} className="mt-3 text-xs font-medium text-blue-700">＋ 添加一个答题记录（保留已有答案）</button></div>

  // 练习模式逐题核分：选择题点选即判，填空与主观题公布参考答案后自评。
  const renderPracticePanel = () => {
    const reference = practiceReference.get(current), options = optionsForQuestion(activeQuestion), check = practiceChecks[String(current)]
    const revealed = revealedPractice.includes(current)
    // 真题数据里解析已带“参考答案：…”，避免与上方答案重复展示。
    const analysis = reference ? reference.analysis.replace(/^参考(?:答案|结果)[:：][^。]*。\s*/, '') : ''
    return <section data-testid="exam-practice-panel" className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-emerald-900">练习模式 · 自主核分</h3><span className="text-[11px] text-emerald-700">不计时 · 错题即时进错题本</span></div>
      {!reference ? <p className="mt-2 text-xs leading-6 text-emerald-800">本题暂无逐题参考答案，请对照左侧答案原卷核对。</p> : options ? <>
        <p className="mt-2 text-[11px] leading-5 text-emerald-800">点选选项后立即判分，结果只用于自己核对。</p>
        {check ? <div className="mt-3 rounded-xl bg-white p-3 text-xs leading-6"><p className={`font-semibold ${check === 'correct' ? 'text-emerald-700' : 'text-red-600'}`}>{check === 'correct' ? '✅ 回答正确' : '❌ 回答错误'} · 参考答案 {reference.answer}</p><p className="mt-1 break-words text-slate-600">{analysis}</p></div> : <p className="mt-2 text-xs text-emerald-800">尚未点选答案。</p>}
      </> : <>
        <p className="mt-2 text-[11px] leading-5 text-emerald-800">写完作答后点开参考答案自评；算错的题会即时加入错题本。</p>
        {!revealed && !check ? <button data-testid="exam-practice-reveal" onClick={() => setRevealedPractice(previous => [...previous, current])} className="mt-3 min-h-11 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-emerald-800">对照参考答案</button> : <div className="mt-3 rounded-xl bg-white p-3"><p className="text-xs font-semibold text-slate-700">参考答案</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">{reference.answer}</p><p className="mt-2 break-words text-xs leading-6 text-slate-500">{analysis}</p><div className="mt-3 flex gap-2"><button data-testid="exam-practice-correct" aria-pressed={check === 'correct'} onClick={() => markPractice(current, 'correct')} className={`min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${check === 'correct' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'}`}>算对</button><button data-testid="exam-practice-wrong" aria-pressed={check === 'wrong'} onClick={() => markPractice(current, 'wrong')} className={`min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${check === 'wrong' ? 'border-red-500 bg-red-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-red-300'}`}>算错</button></div>{check && <p className={`mt-2 text-[11px] ${check === 'correct' ? 'text-emerald-700' : 'text-red-600'}`}>{check === 'correct' ? '已记为答对，可随时改判。' : '已记为答错，并加入错题本。'}</p>}</div>}
      </>}
    </section>
  }

  if (phase === 'doing' || phase === 'review' || phase === 'result') {
    const result = phase === 'result', currentIndex = questionMap.findIndex(question => question.number === current), canEdit = !result && (practiceOn || secondsLeft > 0)
    const pdfKind = result ? '答案解析' : '原卷'
    return <div data-testid="exam-workspace" className="exam-workspace adaptive-fullscreen fixed inset-0 z-50 flex min-w-0 flex-col bg-slate-100 text-slate-900"><header className="exam-workspace-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-5"><div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto"><div className="min-w-0"><h1 className="truncate text-sm font-semibold">{selectedPaper.title}</h1><p className="exam-workspace-subtitle mt-1 text-[11px] text-slate-400">{result ? serverAttempt ? '服务器已交卷 · 规则判分 + AI 参考评分' : '已交卷 · 对照解析自主核分' : practiceOn ? '练习模式 · 不计时 · 逐题即时核分' : `${selectedPaper.durationMinutes} 分钟 · 原卷 + 电子答卷`}</p></div></div><div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2"><button data-testid="exam-print-drafts" onClick={printDrafts} className={`${button} inline-flex items-center gap-1.5 font-semibold text-slate-700`}>打印草稿</button>{result && <button data-testid="exam-back-library" onClick={() => setPhase('library')} className={`${primary} inline-flex items-center gap-1.5`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>返回真题库</button>}{!result && practiceOn && <span data-testid="exam-practice-badge" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">练习模式 · 不计时</span>}{!result && !practiceOn && <button data-testid="exam-save-exit" onClick={() => void exitExam()} className={`${button} inline-flex items-center gap-1.5 font-semibold text-slate-700`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>保存并退出</button>}{!result && !practiceOn && <span data-testid="exam-timer" aria-label="剩余时间" className={`inline-flex min-h-11 items-center rounded-xl px-3 py-2 font-mono text-sm tabular-nums ${secondsLeft <= 300 ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'}`}>{formatTime(secondsLeft)}</span>}{!result && (practiceOn ? <button data-testid="exam-practice-exit" onClick={() => void exitExam()} className={primary}>结束练习</button> : <button data-testid="exam-submit" onClick={() => setPhase('review')} className={primary}>检查并交卷</button>)}</div></header>
      <div className="exam-save-strip flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-[11px] sm:px-5"><span data-testid="exam-save-status" role="status" className={saveState === 'error' ? 'text-red-600' : 'text-slate-500'}>{saveLabel}</span><div className="flex flex-wrap gap-x-3 gap-y-1">{(saveState === 'error' || serverSave === 'error') && <button onClick={() => void flush().catch(() => {})} className="text-red-600 underline">重试保存</button>}<span className="text-slate-400">已答 {answeredCount}/{questionMap.length} · 标记 {marks.size}{practiceOn && ` · 已核分 ${practiceChecked}/${questionMap.length} · 自评正确 ${practiceCorrect}`}</span></div></div>{error && <div role="alert" className="shrink-0 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      <div className="exam-mobile-tabs flex shrink-0 gap-2 border-b border-slate-200 bg-white p-2 lg:hidden" role="group" aria-label="考试工作区" onKeyDown={changeWorkspaceTab}><button data-testid="exam-paper-tab" id="exam-paper-tab" aria-pressed={mobileTab === 'paper'} aria-controls="exam-paper-panel" onClick={() => setMobileTab('paper')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'paper' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>{result ? '答案解析' : '原卷 / 材料'}</button><button data-testid="exam-answer-tab" id="exam-answer-tab" aria-pressed={mobileTab === 'answer'} aria-controls="exam-answer-panel" onClick={() => setMobileTab('answer')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'answer' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>答题卡 · {activeQuestion.kind === 'writing' ? activeQuestion.label : `第 ${activeQuestion.label} 题`}</button></div>
      <div className="flex min-h-0 flex-1"><section id="exam-paper-panel" aria-label={result ? '答案解析' : '原卷与材料'} data-active={mobileTab === 'paper'} data-testid="exam-paper-pane" className={`${mobileTab === 'paper' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col bg-slate-200/70 p-2 lg:flex lg:p-3`}><div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs"><span className="text-slate-500">{result ? '原配答案解析 · 请按原评分标准核分' : '原卷 PDF · 阅读材料与题面保持原样'}</span><div className="flex flex-wrap gap-3">{readingPdfState === 'ready' ? <a href={result ? selectedPaper.answerUrl : selectedPaper.paperUrl} target="_blank" rel="noreferrer" className="flex min-h-11 items-center font-medium text-blue-600">新窗口打开 PDF</a> : readingPdfState === 'missing' ? <span className="flex min-h-11 items-center text-slate-500">{pdfKind}未挂载</span> : null}<button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="hidden min-h-11 text-slate-500 sm:block">专注全屏</button></div></div>{readingPdfState === 'ready' && <p className="exam-paper-help mb-2 shrink-0 px-2 text-[11px] leading-5 text-slate-500">分屏宽度改变后，如原卷横向裁切，请在 PDF 工具栏选择“适应宽度”或缩小；系统保留当前页，不强制重载。手机内嵌 PDF 无法翻页时，请使用“新窗口打开 PDF”；切换不会清空答案。</p>}{readingPdfState === 'checking' ? <div role="status" className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-white text-xs text-slate-500"><span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-[3px] border-slate-200 border-t-blue-600" />正在检查{pdfKind} PDF…</div> : readingPdfState === 'ready' ? <iframe title={`${selectedPaper.year} 年${subjectName(selectedPaper.subject)}${result ? '答案解析' : '真题原卷'}`} src={`${result ? selectedPaper.answerUrl : selectedPaper.paperUrl}#toolbar=1&navpanes=0&view=FitH`} className="min-h-0 w-full flex-1 rounded-xl border-0 bg-white" /> : <div data-testid="exam-pdf-missing" className="min-h-0 w-full flex-1 overflow-y-auto rounded-xl bg-white p-3"><div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"><span aria-hidden="true" className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-amber-500 text-[10px] font-bold text-white">!</span><span><strong className="font-semibold">{pdfKind} PDF 暂未加载成功</strong>　可能是资料还没挂载。{result ? '你仍然可以在右侧查看答卷并自主核分。' : '仍可先在右侧填写答案，系统会自动保存。'}</span></div><div className="mx-auto mt-4 flex max-w-xl flex-col items-center rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center"><div aria-hidden="true" className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-600"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3v4a1 1 0 0 0 1 1h4" /><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2Z" /><path d="M9 13h6" /><path d="M9 17h4" /></svg></div><h3 className="text-base font-semibold text-slate-900">这份{pdfKind} PDF 还没加载出来</h3><p className="mt-2 text-xs leading-6 text-slate-500">{selectedPaper.year} 年{subjectName(selectedPaper.subject)}{pdfKind} · 没有找到对应文件（404）</p><div className="mt-4 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => setPdfCheckNonce(value => value + 1)} className={primary}>重新检测</button></div><p className="mt-4 text-[11px] leading-5 text-slate-500">如果一直打不开，请联系管理员把{pdfKind}资料挂到资料目录；{result ? '不影响你查看答卷与核分。' : '不影响你先填写答案。'}</p></div><p className="mt-3 text-center text-[11px] text-slate-500">{result ? '✓ 缺卷不会影响查看答卷与自主核分' : '✓ 已填写的答案仍会自动保存'}</p></div>}</section>
        <aside id="exam-answer-panel" aria-label="电子答卷" data-active={mobileTab === 'answer'} data-testid="exam-answer-pane" className={`${mobileTab === 'answer' ? 'flex' : 'hidden'} min-h-0 w-full min-w-0 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex ${wideAnswer ? 'lg:w-[55%] xl:w-[600px]' : 'lg:w-[45%] xl:w-[480px]'}`}><div className="exam-answer-heading flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2"><h2 className="text-sm font-semibold">{result ? '我的电子答卷' : '电子答题工作台'}</h2><button onClick={() => setWideAnswer(!wideAnswer)} className="hidden min-h-11 text-xs text-blue-600 lg:block">{wideAnswer ? '标准宽度' : '加宽答题区'}</button></div><div data-testid="exam-answer-scroll" className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {result && serverAttempt && <><GradingReport key={current} attempt={serverAttempt} current={current} onChange={setServerAttempt} /><button onClick={() => void fetchServerExam(serverAttempt.id).then(setServerAttempt).catch(cause => setError((cause as Error).message))} className="text-xs text-blue-600">刷新服务器报告</button></>}
          {result && !serverAttempt && <section className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4"><h2 className="text-base font-semibold">自评成绩（非官方成绩）</h2><p className="mt-2 text-xs leading-6 text-slate-500">用时 {elapsedMinutes} 分钟。根据左侧解析与原卷评分标准核分；AI 建议不计入总分。</p><label htmlFor="exam-score" className="mt-3 block text-xs text-slate-600">本卷自评总分</label><div className="mt-2 flex items-center gap-2"><input id="exam-score" type="number" min="0" max={selectedPaper.totalScore} value={scoreInput} onChange={event => setScoreInput(event.target.value)} disabled={savedResult} placeholder={`0-${selectedPaper.totalScore}`} className="h-12 min-w-0 flex-1 rounded-xl border border-blue-100 bg-white px-3 text-xl font-semibold" /><span className="text-sm text-slate-400">/ {selectedPaper.totalScore}</span></div><button onClick={() => void saveScore()} disabled={savedResult || !scoreInput.trim() || Number(scoreInput) < 0 || Number(scoreInput) > selectedPaper.totalScore} className={`${primary} mt-3 w-full`}>{savedResult ? '成绩已保存' : '确认自评并保存成绩'}</button></section>}
          {renderNavigation()}<div><div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-[11px] text-slate-400">{activeQuestion.section}</div><h2 className="mt-1 text-xl font-semibold">{activeQuestion.kind === 'writing' ? activeQuestion.label : `第 ${activeQuestion.label} 题`}</h2></div>{!result && canEdit && <button onClick={() => toggleMark(current)} className={`rounded-lg border px-3 py-2 text-xs ${marks.has(String(current)) ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-500'}`}>{marks.has(String(current)) ? '取消标记' : '标记复查'}</button>}</div>{!result && !serverAttempt && canEdit && <button onClick={() => setShowMap(!showMap)} className="mt-2 text-xs text-blue-600">{showMap ? '收起调整' : activeQuestion.verified ? '题型有误？按原卷调整' : '确认 / 调整本题题型'}</button>}</div>{!result && canEdit && showMap && <>{mapControls()}<details className="mt-3"><summary className="cursor-pointer text-xs text-blue-600">批量配置题型 / 记录数量</summary><div className="mt-3"><QuestionMapEditor subject={selectedPaper.subject} map={questionMap} onChange={replaceQuestionMap} answers={answers} marks={[...marks]} protectedNumbers={attemptAssets.map(asset => asset.questionNo)} /></div></details></>}
          {practiceOn && !result && renderPracticePanel()}<AnswerEditor key={`${attemptId}:${current}:${result ? 'review' : 'answer'}`} paper={selectedPaper} attemptId={attemptId} question={activeQuestion} value={answers[String(current)]} legacyChoiceOnly={legacyChoiceNumbers.includes(current)} usedChoices={activeQuestion.kind === 'word-bank' ? questionMap.filter(question => question.number !== current && question.kind === 'word-bank' && question.section === activeQuestion.section).map(question => examResponse(answers[String(question.number)]).choice || '') : []} onChange={value => updateResponse(current, value)} allowGrading={result && !serverAttempt} readOnly={result || (!practiceOn && secondsLeft === 0) || submitBusy} submitted={result} onAssetActivity={assetActivity} />
        </div><footer className="exam-answer-footer flex shrink-0 items-center gap-2 border-t border-slate-100 bg-white p-3"><button disabled={currentIndex <= 0} onClick={() => move(-1)} className={`${button} flex-1`}>上一题</button><span className="text-xs tabular-nums text-slate-400">{currentIndex + 1}/{questionMap.length}</span><button disabled={currentIndex >= questionMap.length - 1} onClick={() => move(1)} className={`${primary} flex-1`}>下一题</button></footer></aside>
      </div>{phase === 'review' && <Dialog title="交卷前检查" description={`已记录 ${answeredCount}/${questionMap.length}，未答 ${unanswered.length}，标记 ${marks.size}。${serverAttempt ? '服务器确认后冻结原始答案并自动判分；未配置题保留待核验。' : '交卷后原始答案锁定，仅可核分与查看 AI 建议。'}`} onClose={() => { if (!submitting.current) setPhase('doing') }} footer={<><button disabled={submitBusy} onClick={() => setPhase('doing')} className={button}>返回继续检查</button><button data-testid="exam-confirm-submit" disabled={submitBusy || assetBusy} onClick={() => void submit()} className={primary}>{submitBusy ? '正在提交，等待服务器确认…' : assetBusy ? '附件仍在保存…' : '确认提交试卷'}</button></>}><p className="text-xs leading-6 text-slate-400">这里统计的是答题记录；请确认原卷每个小题都已完成。</p>{(unanswered.length > 0 || marks.size > 0) && <div className="mt-4 grid max-h-40 grid-cols-7 gap-2 overflow-y-auto">{questionMap.filter(question => !questionAnswered(question.number) || marks.has(String(question.number))).map(question => <button key={question.number} disabled={submitBusy} onClick={() => { setCurrent(question.number); setPhase('doing'); setMobileTab('answer') }} className="rounded-lg border border-amber-200 bg-amber-50 py-2 text-xs text-amber-800">{question.label}</button>)}</div>}</Dialog>}
    </div>
  }
  if (phase === 'briefing') return <div className="min-h-full bg-slate-50 p-5 md:p-9"><div className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-6 md:p-9"><button onClick={() => setPhase('library')} className="text-xs text-slate-500">← 返回真题库</button><p className="mt-7 text-xs font-semibold tracking-widest text-blue-600">电脑端模拟考试</p><h1 className="mt-3 text-2xl font-semibold md:text-3xl">{selectedPaper.title}</h1>{selectedPdfState === 'missing' && <div role="alert" data-testid="exam-missing-alert" className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-6 text-rose-800"><span aria-hidden="true" className="mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-bold text-white">!</span><div><p className="font-semibold text-rose-900">原卷 PDF 暂未挂载，暂时无法开始计时</p><p className="mt-0.5 text-rose-700">{selectedPaper.year} 年{subjectName(selectedPaper.subject)}原卷没有找到对应文件（404）。下面的考场须知可以先看；把原卷放进资料目录后，点右侧「重新检测原卷」即可开始——缺卷期间不会开始计时。</p></div></div>}<div className="mt-7 grid gap-7 md:grid-cols-[1fr_250px]"><section><h2 className="font-semibold">无需纸笔，也能完成整场考试</h2><div data-testid="exam-answer-mode" className="mt-4 space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4"><p className="text-xs font-semibold text-slate-700">选择作答方式</p><label className="flex items-start gap-2 text-xs leading-6 text-slate-600"><input data-testid="exam-practice-mode" type="radio" name="exam-answer-mode" value="practice" checked={practiceMode} disabled={!practiceReady} onChange={() => { setPracticeMode(true); setGradeMode('self') }} className="mt-1.5" />练习模式 · 选择即时判分，填空与主观题可对照参考答案自评</label><label className="flex items-start gap-2 text-xs leading-6 text-slate-600"><input type="radio" name="exam-answer-mode" value="exam" checked={!practiceMode} onChange={() => setPracticeMode(false)} className="mt-1.5" />考试模式 · 不即时判分，交卷后统一核对</label><p className="text-[11px] leading-6 text-slate-500">{practiceReady ? '练习模式不计时、不自动交卷，可随时保存退出并保留进度；算错的题实时加入错题本。' : '本卷暂无逐题参考答案，练习模式暂不可用；请先用考试模式完成整卷。'}</p></div><div className={`mt-4 space-y-3 rounded-2xl border border-blue-100 bg-blue-50/50 p-4 ${practiceMode ? 'hidden' : ''}`}><p className="text-xs font-semibold text-slate-700">选择成绩方式</p><label className="flex items-start gap-2 text-xs leading-6 text-slate-600"><input type="radio" name="exam-grade-mode" value="self" checked={gradeMode === 'self'} onChange={() => setGradeMode('self')} className="mt-1.5" />自主核分 · 保留原考场，按解析自评</label><label className="flex items-start gap-2 text-xs leading-6 text-slate-600"><input data-testid="exam-server-mode" type="radio" name="exam-grade-mode" value="server" checked={gradeMode === 'server'} disabled={!availableProfile || !isLoggedIn()} onChange={() => setGradeMode('server')} className="mt-1.5" />服务器参考评分 · {availableProfile ? `已发布 v${availableProfile.version}，选择题 ${availableProfile.choicePoints} 分、已配主观细则 ${availableProfile.rubricPoints} 分` : '本卷尚未发布审核评分档案'}</label><p className="text-[11px] leading-6 text-slate-500">{!isLoggedIn() ? '登录后可使用服务器阅卷。' : ''}在线开始，允许离线暂存后迟交参考；只有服务器回执才算交卷。图片／画板需要管理员开放视觉评分，缺细则或不支持的答案待核验，不计零分。</p><p className="text-[11px] leading-6 text-slate-500">选项题只按按钮所选字母判分，图片不替代点选。使用自动主观阅卷时，本题答案及正式图片将发送至网站配置的第三方模型，不发送个人 API 密钥；不希望使用 AI 时可选择自主核分。</p>{catalogError && <p className="text-[11px] text-amber-700">{catalogError}</p>}</div><ol className="mt-4 space-y-3 text-sm leading-7 text-slate-600"><li>01 · 左侧保留完整原卷与材料，右侧输入电子答案。</li><li>02 · {selectedPaper.subject === 'english' ? '选择、七选五、选词与完形可点选；短答、翻译与写作直接键入，自动统计英文词数。' : '选择题点选；填空、计算与综合题键入，支持分步过程、公式模板和常用符号。'}</li><li>03 · 每题可写文字思路与手绘草稿，按题号自动保存，交卷后可回顾、打印；草稿不参与判分，画板与照片仍为可选补充。</li><li>04 · 每次编辑自动暂存并同步账号服务器；已保存的答卷刷新可恢复，退出或断网不暂停计时。强制关闭前等待服务器保存状态。</li><li>05 · 有审核评分档案的试卷可选择服务器阅卷：选择题直判，主观题按细则参考评分；其他年份仍自主核分。</li></ol><div className="mt-5 rounded-2xl bg-amber-50 p-4 text-xs leading-6 text-amber-800">{questionMap.every(question => question.verified) ? '当前答题卡结构已逐页对照本地原卷核验，题干仍以原卷为准。' : '此年份尚未完成逐题结构核验。默认记录数不是已确认的真实题数；开始后可按原卷调整每题题型、原卷题号和添加记录。系统不会猜测题干或自动判分。'}</div>{selectedPaper.subject === 'english' && questionMap.every(question => question.verified) && <section data-testid="exam-structure-summary" className="mt-5 rounded-2xl border border-slate-200 p-4"><h3 className="text-sm font-semibold">完整答题卡 · {questionMap.length} 个答题项</h3><p className="mt-2 text-xs leading-6 text-slate-500">含独立作文；原卷未编号的作文也有专属入口。短答、两向翻译、写作可打字或手写，不使用选项框。</p><div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">{[...new Set(questionMap.map(question => question.section))].map(section => { const items = questionMap.filter(question => question.section === section); return <div key={section}><span className="font-medium">{items[0].kind === 'writing' ? '作文' : `${items[0].number}—${items.at(-1)!.number}`}</span> · {section}</div> })}</div></section>}{selectedPaper.subject === 'english' && [2016,2020,2022,2023,2024].includes(selectedPaper.year) && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">原卷资料提示：{selectedPaper.year === 2016 ? '七选五末空误印为24，答题卡按第5空记为25；短答未印词数要求。' : selectedPaper.year === 2020 ? '作文英文题目与中文提纲有矛盾，请按原卷核对，本系统不擅自补改题干。' : selectedPaper.year === 2022 ? '原PDF有重复页且部分重复页漏正文，相关完整材料在相邻前页。' : selectedPaper.year === 2023 ? '原PDF末页带参考范文，本卷仅作学习练习，不代表无答案的正式考卷。' : '原PDF部分题面带黄色答案提示，本卷仅作学习练习，不代表无答案的正式考卷。'}</p>}<details className="exam-map-toggle mt-5"><summary>调整答题卡（高级）</summary><div className="mt-3"><QuestionMapEditor subject={selectedPaper.subject} map={questionMap} onChange={replaceQuestionMap} /></div></details></section><aside className="rounded-2xl bg-slate-50 p-5"><p className="text-xs text-slate-400">试卷信息</p><p className="mt-4 text-lg font-semibold">{subjectName(selectedPaper.subject)}</p><p className="mt-3 text-sm text-slate-500">{selectedPaper.durationMinutes} 分钟 · 满分 {selectedPaper.totalScore}</p><p className="mt-3 text-xs leading-6 text-slate-500">建议电脑横屏使用，答题区可加宽。平板 / 手机可在原卷和答题卡之间切换。</p>{selectedPdfState === 'missing' ? <><p className="mt-4 rounded-xl border border-dashed border-rose-200 bg-white px-3 py-2 text-[11px] leading-5 text-rose-700">已暂停开始：原卷 PDF 未挂载，现在点不进去，也不会扣时间。</p><button data-testid="exam-start" type="button" disabled className="mt-3 min-h-11 w-full cursor-not-allowed rounded-xl bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white">原卷未就绪 · 暂时无法开始</button><button data-testid="exam-recheck-pdf" type="button" onClick={() => recheckPaperPdf(selectedPaper)} className={`${button} mt-2 w-full`}>重新检测原卷</button></> : selectedPdfState === 'checking' ? <button data-testid="exam-start" type="button" disabled className="mt-6 min-h-11 w-full cursor-wait rounded-xl bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white">正在检查原卷 PDF…</button> : <><button data-testid="exam-start" disabled={!practiceMode && gradeMode === 'server' && (!availableProfile || !isLoggedIn())} onClick={() => void begin()} className={`${primary} mt-6 w-full`}>{practiceMode ? '开始练习（不计时）' : '进入考场并开始计时'}</button></>}</aside></div>{error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}</div></div>

  const selectedStatus = paperStatusOf(selectedPaper, attempts, history)
  const recapAttempts = attempts.filter(attempt => attempt.submittedAt && !attempt.serverExamId).sort((a, b) => b.startedAt - a.startedAt).slice(0, 20)
  const renderPaper = (paper: HistoricalPaper) => {
    const status = paperStatusOf(paper, attempts, history)
    const pdfState = paperPdfStates[paper.id]
    const missing = pdfState === 'missing'
    const badge = status.kind === 'doing' ? { label: '进行中', tone: 'bg-blue-50 text-blue-700', dot: true }
      : status.kind === 'submitted' ? { label: '已交卷 · 待核分', tone: 'bg-amber-50 text-amber-700', dot: true }
      : status.kind === 'scored' ? { label: `已核分 ${status.result.score} / ${status.result.total}`, tone: 'bg-emerald-50 text-emerald-700', dot: true }
      : { label: '未开始', tone: 'bg-slate-100 text-slate-500', dot: true }
    const cardAction = status.kind === 'doing'
      ? { label: status.attempt.practiceMode ? '继续练习' : '继续考试', onClick: () => resume(status.attempt) }
      : status.kind === 'submitted'
        ? { label: '查看答卷', onClick: () => resume(status.attempt) }
        : status.kind === 'scored' && status.attempt
          ? { label: '查看答卷', onClick: () => resume(status.attempt) }
          : { label: '进入考场', onClick: () => { setPracticeMode(false); setGradeMode(availableProfile && isLoggedIn() ? 'server' : 'self'); setPhase('briefing') } }
    const pdfLabel = pdfState === 'checking' ? '正在检测原卷…'
      : missing ? status.kind === 'doing' ? '原卷 PDF 未挂载，仍可继续作答' : '原卷 PDF 未挂载，补齐后才能开始计时'
        : pdfState === 'ready' ? '原卷可打开' : ''
    return <div key={paper.id} data-testid={`exam-paper-${paper.id}`} className={`rounded-2xl border bg-white p-5 ${selectedPaper.id === paper.id ? 'border-blue-300 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-200'}`}>
      <button type="button" aria-pressed={selectedPaper.id === paper.id} onClick={() => choosePaper(paper)} className="block w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="text-3xl font-semibold">{paper.year}</div>
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-none ${badge.tone}`}>{badge.dot && <i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}{badge.label}</span>
        </div>
        <div className="mt-3 text-sm font-semibold">浙江专升本 · {subjectName(subject)}</div>
        <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">
          {status.kind === 'doing' && <div>
            <div>已答 {status.answered} / {status.total} 题 · 剩余 {formatTime(status.remaining)}</div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-500" style={{ width: `${status.total ? Math.round(status.answered / status.total * 100) : 0}%` }} /></div>
          </div>}
          {status.kind === 'submitted' && <div>答案已锁定 · 等待自主核分</div>}
          {status.kind === 'scored' && <div>{status.result.date} 记录成绩</div>}
          {pdfLabel && <div className={`${status.kind === 'new' || missing ? 'mt-2 ' : ''}${missing ? 'text-rose-600' : 'text-slate-400'}`}>{pdfLabel}</div>}
        </div>
      </button>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <button type="button" data-testid={`exam-paper-enter-${paper.id}`} onClick={cardAction.onClick} className={`${primary} min-w-0 flex-1`}>{cardAction.label}</button>
      </div>
    </div>
  }

  return <div className="min-h-full bg-slate-50 p-5 md:p-9"><div className="mx-auto max-w-6xl"><h2 className="text-2xl font-semibold text-slate-900">{subjectName(subject)}历年真题</h2>{error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
    {resumeAttempt && <div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center"><div><h2 className="text-sm font-semibold text-amber-900">{resumeAttempt.practiceMode ? '有一份未完成的练习' : '有一场未结束的考试'}</h2><p className="mt-1 text-xs text-amber-800">{resumeAttempt.practiceMode ? '作答与核分进度已保存，可随时继续；练习不计时，也不会自动交卷。' : '答卷已恢复，倒计时按最初截止时间继续；已超时的答卷将自动交卷。'}</p></div><button data-testid="exam-continue" onClick={() => resume()} className="rounded-xl bg-amber-900 px-5 py-2.5 text-sm text-white">{resumeAttempt.practiceMode ? '继续练习' : '继续考试'}</button></div>}
    {unfinishedAttempts.length > 1 && <details data-testid="exam-unfinished-list" className="mt-3 rounded-xl border border-amber-100 bg-white p-4"><summary className="cursor-pointer text-xs font-semibold text-amber-900">查看全部未结束答卷与恢复副本（{unfinishedAttempts.length}）</summary><div className="mt-2">{unfinishedAttempts.map(attempt => <button key={attempt.id} onClick={() => resume(attempt)} className="block w-full border-b border-slate-100 py-3 text-left text-xs text-blue-700 last:border-0">{HISTORICAL_PAPERS.find(paper => paper.id === attempt.paperId)?.title || attempt.paperId}<span className="mt-1 block text-slate-500">{new Date(attempt.updatedAt || attempt.startedAt).toLocaleString()} · {attempt.id.includes('-recovery-') ? '冲突恢复副本 · 自主核分，不覆盖服务器原卷' : attempt.serverExamId ? '服务器考试 · 打开时校对服务器版本' : '自主核分答卷'}</span></button>)}</div></details>}
    <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_300px]"><section><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">选择一套原卷</h2><span className={`text-xs ${pdfProbeDone && checkedPaperCount < papers.length ? 'text-amber-600' : 'text-slate-500'}`}>{paperCountLabel}</span></div><div className="grid gap-3 sm:grid-cols-2">{papers.map(paper => renderPaper(paper))}</div></section><aside><div ref={choiceCardRef} className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-6"><p className="text-xs font-semibold text-blue-600">当前选择</p><p className="mt-4 text-5xl font-semibold">{selectedPaper.year}</p><h2 className="mt-3 font-semibold">浙江专升本 · {subjectName(selectedPaper.subject)}</h2><p className="mt-5 text-sm leading-7 text-slate-500">{selectedPaper.durationMinutes} 分钟 · {selectedPaper.totalScore} 分<br />自动保存 · 题号导航 · 电子作答</p>{selectedStatus.kind === 'doing' && <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800"><div className="flex items-center justify-between"><span className="font-semibold">进行中</span><span className="tabular-nums">剩余 {formatTime(selectedStatus.remaining)}</span></div><div className="mt-1.5">已答 {selectedStatus.answered} / {selectedStatus.total} 题</div><div className="mt-2 h-1 overflow-hidden rounded-full bg-blue-100"><span className="block h-full rounded-full bg-blue-500" style={{ width: `${selectedStatus.total ? Math.round(selectedStatus.answered / selectedStatus.total * 100) : 0}%` }} /></div></div>}{selectedStatus.kind === 'submitted' && <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><span className="font-semibold">已交卷 · 待核分</span><p className="mt-1.5">答案已锁定，可对照解析自主核分。</p></div>}{selectedStatus.kind === 'scored' && <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-800"><div className="flex items-center justify-between"><span className="font-semibold">已核分</span><span>{selectedStatus.result.date}</span></div><div className="mt-1 text-2xl font-semibold text-emerald-900">{selectedStatus.result.score}<span className="ml-1 text-xs font-normal text-emerald-700">/ {selectedStatus.result.total}</span></div></div>}{selectedPdfState === 'missing' && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-600">{selectedStatus.kind === 'doing' ? '原卷 PDF 未挂载 · 仍可继续作答，阅读区会给出缺卷提示。' : selectedStatus.kind === 'new' ? '原卷 PDF 未挂载 · 可先看考场须知，补齐原卷后才能开始计时。' : '原卷 / 解析 PDF 未挂载 · 阅读区会给出缺卷提示。'}</p>}{selectedPdfState === 'checking' && <p className="mt-3 text-[11px] text-slate-500">正在检查原卷 PDF 是否可打开…</p>}{selectedStatus.kind === 'doing' ? <button onClick={() => resume(selectedStatus.attempt)} className={`${primary} mt-6 w-full`}>{selectedStatus.attempt.practiceMode ? '继续练习' : '继续考试'}</button> : selectedStatus.kind === 'submitted' ? <button onClick={() => resume(selectedStatus.attempt)} className={`${primary} mt-6 w-full`}>查看答卷 · 核分</button> : selectedStatus.kind === 'scored' && selectedStatus.attempt ? <button onClick={() => resume(selectedStatus.attempt)} className={`${primary} mt-6 w-full`}>查看答卷</button> : <>{practiceReady && <p className="mt-3 text-[11px] leading-5 text-emerald-700">练习模式：不计时，逐题选择即时判分、主观题对照参考答案自评，错题实时进错题本。</p>}{practiceReady && <button data-testid="exam-practice-start" onClick={() => { setPracticeMode(true); setGradeMode('self'); setPhase('briefing') }} className="mt-5 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">练习模式 · 逐题即时核分</button>}<button data-testid="exam-library-enter" onClick={() => { setPracticeMode(false); setGradeMode(availableProfile && isLoggedIn() ? 'server' : 'self'); setPhase('briefing') }} className={`${primary} mt-6 w-full`}>查看须知并进入考场</button></>}</div></aside></div>
    {serverHistory.length > 0 && <section data-testid="exam-server-history" className="mt-8 rounded-2xl border border-blue-100 bg-white p-5"><h2 className="font-semibold">服务器答卷 · 跨设备继续／查看报告</h2>{serverHistory.map(item => <button key={item.id} onClick={() => void resumeServer(item.id)} className="block w-full border-b border-slate-100 py-3 text-left text-sm text-blue-700 last:border-0">{item.title}<span className="mt-1 block text-xs text-slate-500">{new Date(item.startedAt).toLocaleString()} · {item.submittedAt ? item.report?.total === null ? '已交卷，部分题待判' : `参考总分 ${item.report?.total} / 150` : '继续考试（原截止时间不暂停）'}</span></button>)}</section>}{historyError && <p role="alert" className="mt-4 text-xs text-amber-700">服务器答卷列表未能读取：{historyError}。本机记录仍保留。</p>}
    {recapAttempts.length > 0 && <section data-testid="exam-recap" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">完整答卷 · 重新打开复盘</h2>
        <span className="text-xs text-slate-400">共 {recapAttempts.length} 份</span>
      </div>
      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        {recapAttempts.map(attempt => {
          const paper = HISTORICAL_PAPERS.find(item => item.id === attempt.paperId)
          const scored = attempt.score !== undefined
          const total = paper?.totalScore ?? 150
          return <article key={attempt.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 p-4 hover:border-blue-200 sm:p-[18px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[28px] font-semibold leading-none">{paper?.year ?? '—'}</span>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none ${scored ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}><i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{scored ? `已核分 · ${attempt.score} / ${total}` : '已交卷 · 待核分'}</span>
            </div>
            <h3 className="mt-3 text-sm font-semibold leading-relaxed">{paper?.title || attempt.paperId}</h3>
            <p className="mb-3.5 mt-1.5 text-xs leading-relaxed text-slate-400">{new Date(attempt.submittedAt || attempt.startedAt).toLocaleString()} 交卷 · {paper?.durationMinutes ?? 150} 分钟 · {scored ? '自评成绩（非官方）' : '等待自主核分'}</p>
            <button type="button" data-testid={`exam-recap-view-${attempt.id}`} onClick={() => resume(attempt)} className={`${primary} mt-auto flex w-full items-center justify-center gap-1.5`}>查看答卷<svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg></button>
          </article>
        })}
      </div>
    </section>}
    {!!recentHistory.length && <section className="mt-8"><h2 className="text-lg font-semibold">最近考试记录</h2><div className="mt-4 rounded-2xl border border-slate-200 bg-white">{recentHistory.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5 last:border-0"><div><p className="text-sm font-medium">{item.title}</p><p className="mt-1 text-xs text-slate-400">{item.date} · {item.durationMinutes} 分钟 · {item.scoreSource === 'self' ? '自评成绩（非官方）' : '历史成绩（来源未标注）'}</p></div><p className="text-xl font-semibold">{item.score}<span className="text-xs font-normal text-slate-400"> / {item.total}</span></p></div>)}</div></section>}
  </div></div>
}
