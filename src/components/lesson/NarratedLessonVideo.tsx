import { useEffect, useRef, useState } from 'react'
import type { LessonVideo } from '../../data/lessonVideos'
import CreatorSignature from '../CreatorSignature'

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
  const [rate, setRate] = useState(1)
  const [voice, setVoice] = useState('original')
  const [mediaError, setMediaError] = useState(false)
  const [ended, setEnded] = useState(false)

  useEffect(() => {
    const element = player.current
    return () => element?.pause()
  }, [])

  useEffect(() => {
    if (player.current) player.current.muted = voice === 'silent'
  }, [voice])

  const retry = () => {
    const element = player.current
    if (!element) return
    setMediaError(false)
    setEnded(false)
    element.load()
    void element.play().catch(() => setMediaError(true))
  }

  return <section className="lesson-narrated-video" aria-label={`${title} · 中文配音视频`} data-testid="narrated-lesson-video">
    <div className="lesson-video-heading"><div><div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="lesson-eyebrow">中文配音 · 视频讲解</span><span className="text-xs text-slate-600"><CreatorSignature /></span></div><h2>先听讲解，再自己做一遍</h2></div><div className="flex flex-wrap items-center gap-3"><label className="lesson-video-speed">讲解声音<select aria-label="讲解声音" value={voice} onChange={event => setVoice(event.target.value)}><option value="original">原声配音</option><option value="silent">静音 · 只看字幕</option></select></label><label className="lesson-video-speed">播放速度<select aria-label="视频播放速度" value={rate} onChange={event => {
      const next = Number(event.target.value)
      setRate(next)
      if (player.current) player.current.playbackRate = next
    }}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></label></div></div>
    <video
      ref={player}
      aria-label={title}
      controls
      playsInline
      preload="none"
      poster={video.poster}
      onLoadedMetadata={event => { event.currentTarget.playbackRate = rate; setMediaError(false) }}
      onEnded={() => setEnded(true)}
      onPlay={() => setEnded(false)}
      onError={() => setMediaError(true)}
    >
      <source src={video.src} type="video/mp4" onError={() => setMediaError(true)} />
      <track kind="captions" src={video.captions} srcLang="zh-CN" label="中文字幕文本" />
      <track kind="chapters" src={video.chapters} srcLang="zh-CN" label="讲解章节" />
      你的浏览器暂不支持视频播放，可使用下面的图文练习。
    </video>
    {mediaError && <div role="alert" className="lesson-video-error"><p>视频暂时没有加载成功，可以重新播放，或先使用图文练习。</p><div><button type="button" onClick={retry}>重试播放</button><button type="button" disabled={busy} onClick={onOpenSteps}>打开图文练习</button></div></div>}
    <div className="lesson-video-footer"><div><p role="status">{ended ? '讲解结束，接下来用新题检验理解。' : '可以暂停思考、拖动回看，或切换倍速。'}</p><span>完成独立练习后才记录本轮结果。</span></div><button data-testid="video-start-independent" type="button" disabled={busy} onClick={onContinue}>{continueLabel} →</button></div>
  </section>
}
