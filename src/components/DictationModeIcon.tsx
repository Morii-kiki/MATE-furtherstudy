import type { DictationMode } from '../data/dictationModes'
import SpeakerIcon from './SpeakerIcon'

export default function DictationModeIcon({ mode }: { mode: DictationMode }) {
  if (mode === 'listen') return <SpeakerIcon />
  if (mode === 'en2cn') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-none stroke-current stroke-[1.8]">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21V5.5Zm16 0A2.5 2.5 0 0 0 17.5 3H13v16h4.5A2.5 2.5 0 0 1 20 21V5.5Z" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-none stroke-current stroke-[1.8]">
      <path strokeLinecap="round" strokeLinejoin="round" d="m4 20 4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z" />
      <path strokeLinecap="round" d="m14.5 6.7 2.8 2.8M4 20h6" />
    </svg>
  )
}
