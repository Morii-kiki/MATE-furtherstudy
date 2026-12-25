import { useState } from 'react'
import clsx from 'clsx'
import { getSchoolCrest } from '../data/schoolCrests'

/** A local official asset, never an invented crest or a remote hotlink. */
export function SchoolCrest({ school, className }: { school?: string; className?: string }) {
  const name = school?.trim() || ''
  const crest = getSchoolCrest(name)
  const [failedSrc, setFailedSrc] = useState<string>()
  const showImage = Boolean(crest && crest.src !== failedSrc)

  return <div
    className={clsx('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-sm sm:h-16 sm:w-16', className)}
    data-school={name}
    data-school-crest={showImage ? 'image' : 'fallback'}
    style={showImage && crest?.background ? { backgroundColor: crest.background } : undefined}
  >
    {showImage && crest ? <span className="relative block h-full w-full overflow-hidden"><img
      key={crest.src}
      src={crest.src}
      alt={`${name}校徽`}
      width={48}
      height={48}
      decoding="async"
      className={crest.crop ? 'absolute max-w-none' : 'h-full w-full object-contain'}
      style={crest.crop ? {
        width: `${100 / crest.crop.width}%`,
        height: `${100 / crest.crop.height}%`,
        left: `${-100 * crest.crop.x / crest.crop.width}%`,
        top: `${-100 * crest.crop.y / crest.crop.height}%`,
      } : undefined}
      onError={() => setFailedSrc(crest.src)}
    /></span> : <span
      role="img"
      aria-label={name ? `${name}校徽暂不可用` : '尚未选择目标院校'}
      className="text-center text-[11px] font-medium leading-4 text-slate-500"
    >{name ? <>校徽<br />待补</> : <>目标<br />院校</>}</span>}
  </div>
}
