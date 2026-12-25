import clsx from 'clsx'
import { DICTATION_MODES, type DictationMode } from '../data/dictationModes'
import DictationModeIcon from './DictationModeIcon'

export default function DictationModePicker({ mode, onChange }: { mode: DictationMode; onChange: (mode: DictationMode) => void }) {
  const current = DICTATION_MODES.find((option) => option.value === mode) || DICTATION_MODES[0]
  return <div>
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-semibold text-slate-950">选择训练方式</h2>
        <p className="mt-1 text-xs text-slate-400">从你最需要强化的记忆路径开始。</p>
      </div>
      <span className="hidden text-xs text-slate-400 sm:block">当前：{current.shortLabel}</span>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      {DICTATION_MODES.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={mode === option.value}
          onClick={() => onChange(option.value)}
          className={clsx(
            'group rounded-2xl border p-5 text-left transition',
            mode === option.value
              ? 'border-blue-300 bg-blue-50 shadow-[0_0_0_3px_rgb(37_99_235/0.08)]'
              : 'border-slate-200 bg-white hover:-translate-y-px hover:border-slate-300 hover:shadow-[var(--shadow-card-hover)]',
          )}
        >
          <span className={clsx('flex h-10 w-10 items-center justify-center rounded-xl transition', mode === option.value ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200')}><DictationModeIcon mode={option.value} /></span>
          <span className="mt-5 flex items-center justify-between gap-2"><strong className="text-sm text-slate-950">{option.label}</strong><span className="text-[11px] font-medium text-slate-400">{option.shortLabel}</span></span>
          <span className="mt-2 block text-xs leading-5 text-slate-500">{option.desc}</span>
        </button>
      ))}
    </div>
  </div>
}
