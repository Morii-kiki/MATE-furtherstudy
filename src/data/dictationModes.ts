export type DictationMode = 'cn2en' | 'en2cn' | 'listen'

export interface DictationModeOption {
  value: DictationMode
  label: string
  shortLabel: string
  desc: string
  instruction: string
}

export const DICTATION_COUNTS = [10, 20, 30] as const

export const DICTATION_MODES: DictationModeOption[] = [
  {
    value: 'cn2en',
    label: '看义拼词',
    shortLabel: '中 → 英',
    desc: '从中文释义主动回忆英文拼写，适合日常巩固。',
    instruction: '根据中文释义，完整拼写英文单词',
  },
  {
    value: 'en2cn',
    label: '看词写义',
    shortLabel: '英 → 中',
    desc: '看到英文后写出中文释义，再由你对照自评。',
    instruction: '写出你理解的中文释义，提交后自评',
  },
  {
    value: 'listen',
    label: '听音写词',
    shortLabel: '听 → 写',
    desc: '隐藏词形，只凭发音完成拼写，强化听辨能力。',
    instruction: '仔细听发音，然后写出完整单词',
  },
]
