import { useEffect, useRef, useState } from 'react'
import { DEFAULT_LESSON_VOICE, LESSON_VOICE_OPTIONS, type LessonVoiceId } from '../../data/lessonVideos'
import type { LessonVideo } from '../../data/lessonVideos'
import CreatorSignature from '../CreatorSignature'

const VOICE_STORAGE_KEY = 'mate_lesson_voice'
const savedVoice = (): LessonVoiceId => {
  try {
    const value = localStorage.getItem(VOICE_STORAGE_KEY)
    if (LESSON_VOICE_OPTIONS.some(option => option.id === value)) return value as LessonVoiceId
  } catch { /* storage may be unavailable */ }
  return DEFAULT_LESSON_VOICE
}

export default function NarratedLessonVideo({
  video,
  title,
  busy,
  continueLabel,
  onContinue,
  onOpenSteps,
}: {
  video: LessonVideo
  title: string
  busy: boolean
  continueLabel: string
  onContinue: () => void
  onOpenSteps: () => void
}) {
  const player = useRef<HTMLVideoElement>(null)
  const restore = useRef<{ time: number; playing: boolean } | null>(null)
  const mounted = useRef(false)
  const [rate, setRate] = useState(1)
  const [voice, setVoice] = useState<LessonVoiceId>(savedVoice)
  const [mediaError, setMediaError] = useState(false)
  const [ended, setEnded] = useState(false)

  useEffect(() => {
    const element = player.current
    return () => element?.pause()
  }, [])

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return }
    player.current?.load()
  }, [voice])

  const retry = () => {
    const element = player.current
    if (!element) return
    setMediaError(false)
    setEnded(false)
    element.load()
    void element.play().catch(() => setMediaError(true))
  }

  const changeVoice = (next: LessonVoiceId) => {
    if (next === voice) return
    const element = player.current
    if (element) restore.current = { time: element.currentTime, playing: !element.paused }
    setMediaError(false)
    setEnded(false)
    setVoice(next)
    try { localStorage.setItem(VOICE_STORAGE_KEY, next) } catch { /* storage may be unavailable */ }
  }

  return <section className="lesson-narrated-video" aria-label={`${title} · 中文配音视频`} data-testid="narrated-lesson-video">
    <div className="lesson-video-heading"><div><div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="lesson-eyebrow">中文配音 · 视频讲解</span><span className="text-xs text-slate-600"><CreatorSignature /></span></div><h2>先听讲解，再自己做一遍</h2></div><div className="lesson-video-controls">
      <label className="lesson-video-speed">配音声音<select aria-label="讲解配音声音" value={voice} onChange={event => changeVoice(event.target.value as LessonVoiceId)}>
        {LESSON_VOICE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
      <label className="lesson-video-speed">播放速度<select aria-label="视频播放速度" value={rate} onChange={event => {
        const next = Number(event.target.value)
        setRate(next)
        if (player.current) player.current.playbackRate = next
      }}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></label>
    </div></div>
    <video
      ref={player}
      aria-label={title}
      controls
      playsInline
      preload="none"
      poster={video.poster}
      onLoadedMetadata={event => {
        const element = event.currentTarget
        element.playbackRate = rate
        setMediaError(false)
        const pending = restore.current
        if (pending) {
          restore.current = null
          if (Number.isFinite(pending.time) && pending.time > 0) element.currentTime = pending.time
          if (pending.playing) void element.play().catch(() => setMediaError(true))
        }
      }}
      onEnded={() => setEnded(true)}
      onPlay={() => setEnded(false)}
      onError={() => setMediaError(true)}
    >
      <source src={video.voices[voice] ?? video.src} type="video/mp4" onError={() => setMediaError(true)} />
      <track kind="captions" src={video.captions} srcLang="zh-CN" label="中文字幕文本" />
      <track kind="chapters" src={video.chapters} srcLang="zh-CN" label="讲解章节" />
      你的浏览器暂不支持视频播放，可使用下面的图文练习。
    </video>
    {mediaError && <div role="alert" className="lesson-video-error"><p>视频暂时没有加载成功，可以重新播放，或先使用图文练习。</p><div><button type="button" onClick={retry}>重试播放</button><button type="button" disabled={busy} onClick={onOpenSteps}>打开图文练习</button></div></div>}
    <div className="lesson-video-footer"><div><p role="status">{ended ? '讲解结束，接下来用新题检验理解。' : '可以暂停思考、拖动回看，或切换配音与倍速。'}</p><span>完成独立练习后才记录本轮结果。</span></div><button data-testid="video-start-independent" type="button" disabled={busy} onClick={onContinue}>{continueLabel} →</button></div>
  </section>
}
