import { useEffect, useMemo, useRef, useState } from 'react'
import type { LessonUnit } from '../../data/lessonUnits'
import type { LessonVideo } from '../../data/lessonVideos'
import CreatorSignature from '../CreatorSignature'
import SceneVisual from './SceneVisual'

const VOICE_STORAGE_KEY = 'mate-lesson-voice'

const splitCaptions = (narration: string): string[] => {
  const parts = narration.split(/(?<=[。！？；：!?;])/).map((part) => part.trim()).filter(Boolean)
  const merged: string[] = []
  for (const part of parts) {
    if (merged.length && merged[merged.length - 1].length + part.length < 18) merged[merged.length - 1] += part
    else merged.push(part)
  }
  return merged.length ? merged : [narration]
}

const estimateDuration = (text: string) => Math.max(6, Math.round((text.length / 4.2) * 10) / 10)

const formatTime = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export default function VideoLessonStudio({
  lesson,
  video,
  busy,
  continueLabel,
  onContinue,
  onOpenSteps,
}: {
  lesson: LessonUnit
  video: LessonVideo
  busy: boolean
  continueLabel: string
  onContinue: () => void
  onOpenSteps: () => void
}) {
  const studio = video.studio!
  const audio = useRef<HTMLAudioElement>(null)
  const pendingSeek = useRef<number | null>(null)
  const [voice, setVoice] = useState(() => {
    try { return localStorage.getItem(VOICE_STORAGE_KEY) || 'xiaoxiao' } catch { return 'xiaoxiao' }
  })
  const [speed, setSpeed] = useState(1)
  const [sceneIndex, setSceneIndex] = useState(0)
  const [sceneTime, setSceneTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [mediaError, setMediaError] = useState(false)
  const [durations, setDurations] = useState(() => lesson.scenes.map((scene) => estimateDuration(scene.narration)))

  const captionsByScene = useMemo(() => lesson.scenes.map((scene) => splitCaptions(scene.narration)), [lesson.scenes])
  const scene = lesson.scenes[sceneIndex]
  const captions = captionsByScene[sceneIndex]
  const sceneDuration = durations[sceneIndex] || estimateDuration(scene.narration)
  const totalDuration = durations.reduce((sum, value) => sum + value, 0)
  const elapsed = durations.slice(0, sceneIndex).reduce((sum, value) => sum + value, 0) + Math.min(sceneTime, sceneDuration)
  const captionIndex = Math.min(captions.length - 1, Math.floor((sceneTime / Math.max(0.1, sceneDuration)) * captions.length))
  const caption = captions[captionIndex] || scene.narration
  const audioSrc = `/lesson-voices/2026/${studio.lessonId}/${sceneIndex}-${voice}.mp3`
  const silent = voice === 'silent'

  useEffect(() => {
    const element = audio.current
    if (!element || silent) return
    setMediaError(false)
    element.src = audioSrc
    element.load()
  }, [audioSrc, silent])

  useEffect(() => {
    const element = audio.current
    if (!element || silent) return
    element.playbackRate = speed
    if (playing) void element.play().catch(() => setMediaError(true))
    else element.pause()
  }, [playing, silent, speed])

  useEffect(() => {
    if (!playing || !silent) return
    const timer = window.setInterval(() => {
      setSceneTime((current) => {
        const next = current + 0.1 * speed
        if (next >= sceneDuration) {
          if (sceneIndex + 1 < lesson.scenes.length) {
            setSceneIndex(sceneIndex + 1)
            return 0
          }
          setPlaying(false)
          return sceneDuration
        }
        return next
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [playing, silent, speed, sceneDuration, sceneIndex, lesson.scenes.length])

  useEffect(() => () => audio.current?.pause(), [])

  const selectVoice = (next: string) => {
    pendingSeek.current = sceneTime
    setVoice(next)
    try { localStorage.setItem(VOICE_STORAGE_KEY, next) } catch { /* ignore */ }
  }

  const seekToScene = (index: number, offset = 0) => {
    const clamped = Math.max(0, Math.min(lesson.scenes.length - 1, index))
    setSceneIndex(clamped)
    setSceneTime(offset)
    pendingSeek.current = offset
    if (audio.current) {
      audio.current.pause()
      if (!silent) {
        audio.current.src = `/lesson-voices/2026/${studio.lessonId}/${clamped}-${voice}.mp3`
        audio.current.load()
      }
    }
  }

  const advance = () => {
    if (sceneIndex + 1 < lesson.scenes.length) {
      setPlaying(true)
      seekToScene(sceneIndex + 1)
    } else {
      setPlaying(false)
    }
  }

  const togglePlay = () => {
    if (playing) {
      setPlaying(false)
      audio.current?.pause()
      return
    }
    if (sceneTime >= sceneDuration - 0.05) seekToScene(0)
    setPlaying(true)
    if (!silent && audio.current) {
      audio.current.playbackRate = speed
      void audio.current.play().catch(() => setMediaError(true))
    }
  }

  const seekOnTimeline = (value: number) => {
    const target = Math.max(0, Math.min(totalDuration, value))
    let cursor = 0
    for (let index = 0; index < durations.length; index += 1) {
      if (target <= cursor + durations[index] || index === durations.length - 1) {
        seekToScene(index, Math.max(0, Math.min(durations[index], target - cursor)))
        return
      }
      cursor += durations[index]
    }
  }

  return <section className="lesson-video-studio" aria-label={`${lesson.title} · 视频教学`} data-testid="video-lesson-studio">
    <div className="lesson-video-heading">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="lesson-eyebrow">视频讲解 · 中文配音</span>
          <span className="text-xs text-slate-600"><CreatorSignature /></span>
        </div>
        <h2>先听讲解，再自己做一遍</h2>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="lesson-video-speed">讲解声音
          <select aria-label="讲解声音" value={voice} onChange={(event) => selectVoice(event.target.value)}>
            {studio.voices.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label className="lesson-video-speed">播放速度
          <select aria-label="视频播放速度" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            <option value="0.75">0.75×</option>
            <option value="1">1×</option>
            <option value="1.25">1.25×</option>
            <option value="1.5">1.5×</option>
          </select>
        </label>
      </div>
    </div>

    <div className="lesson-video-screen">
      <div className="lesson-video-screen-top">
        <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
          {lesson.moduleCode || '数学'} · 场景 {sceneIndex + 1} / {lesson.scenes.length}
        </span>
        <b className="min-w-0 truncate text-sm text-slate-800">{scene.title}</b>
        <span className="ml-auto shrink-0 text-[11px] text-slate-500">{formatTime(elapsed)} / {formatTime(totalDuration)}</span>
      </div>
      <div className="lesson-video-screen-canvas">
        <SceneVisual
          kind={scene.visual.kind}
          step={scene.visual.step}
          progress={Math.min(1, sceneTime / Math.max(0.1, sceneDuration))}
          reducedMotion={false}
          data={scene.visual.data}
        />
      </div>
      <div className="lesson-video-screen-caption" role="status" aria-live="polite">{caption}</div>
    </div>

    <div className="lesson-video-controls">
      <button type="button" onClick={togglePlay} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">{playing ? '暂停' : '播放讲解'}</button>
      <button type="button" onClick={() => { setPlaying(false); seekToScene(sceneIndex - 1) }} disabled={sceneIndex === 0} className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 disabled:opacity-40">上一段</button>
      <button type="button" onClick={() => { setPlaying(false); seekToScene(sceneIndex + 1) }} disabled={sceneIndex + 1 >= lesson.scenes.length} className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 disabled:opacity-40">下一段</button>
      <input type="range" min="0" max={Math.max(1, Math.round(totalDuration * 10))} value={Math.round(elapsed * 10)}
        onChange={(event) => seekOnTimeline(Number(event.target.value) / 10)} aria-label="视频播放进度"
        className="min-w-[100px] flex-1 accent-blue-600" />
      <span className="text-[11px] text-slate-500">{silent ? '静音字幕模式' : studio.voices.find((item) => item.id === voice)?.label}</span>
    </div>

    {mediaError && <div role="alert" className="lesson-video-error"><p>配音暂时没有加载成功，可以重试，或切换声音 / 静音后继续看字幕讲解。</p><div>
      <button type="button" onClick={() => { setMediaError(false); if (audio.current) { audio.current.load(); if (playing) void audio.current.play().catch(() => setMediaError(true)) } }}>重试播放</button>
      <button type="button" onClick={() => selectVoice('silent')}>切换静音字幕</button>
    </div></div>}

    <div className="lesson-video-footer">
      <div><p role="status">{sceneIndex + 1 === lesson.scenes.length && sceneTime >= sceneDuration - 0.05 ? '讲解结束，接下来用新题检验理解。' : '可以暂停思考、拖动回看，或选择喜欢的讲解声音。'}</p><span>完成独立练习后才记录本轮结果。</span></div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onOpenSteps} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50">切到图文讲解</button>
        <button data-testid="video-start-independent" type="button" disabled={busy} onClick={onContinue}>{continueLabel} →</button>
      </div>
    </div>
    {!silent && <audio ref={audio} preload="metadata"
      onLoadedMetadata={(event) => {
        const element = event.currentTarget
        if (Number.isFinite(element.duration) && element.duration > 0) {
          setDurations((current) => current.map((value, index) => index === sceneIndex ? element.duration : value))
        }
        if (pendingSeek.current !== null) {
          element.currentTime = Math.min(pendingSeek.current, element.duration || pendingSeek.current)
          pendingSeek.current = null
        }
        element.playbackRate = speed
        setMediaError(false)
        if (playing) void element.play().catch(() => setMediaError(true))
      }}
      onTimeUpdate={(event) => setSceneTime(event.currentTarget.currentTime)}
      onEnded={advance}
      onError={() => setMediaError(true)}
    />}
  </section>
}
