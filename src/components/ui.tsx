import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useId, useRef } from 'react'
import clsx from 'clsx'
import { isUiMotionReduced, subscribeUiMotion } from '../utils/uiMotion'

const dialogStack: HTMLElement[] = []
let dialogScrollState: { overflow: string; paddingRight: string } | null = null
const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Card({
  children,
  className,
  title,
  action,
  bodyClassName,
  variant = 'default',
  padding = 'default',
}: {
  children: React.ReactNode
  className?: string
  title?: React.ReactNode
  action?: React.ReactNode
  bodyClassName?: string
  variant?: 'default' | 'subtle' | 'interactive' | 'danger'
  padding?: 'none' | 'compact' | 'default'
}) {
  const variants = {
    default: 'border-slate-200 bg-white shadow-[var(--shadow-card)]',
    subtle: 'border-slate-200 bg-slate-50/70',
    interactive: 'ui-card-interactive border-slate-200 bg-white shadow-[var(--shadow-card)] hover:border-slate-300',
    danger: 'border-rose-200 bg-rose-50/50',
  }
  const paddings = { none: '', compact: 'px-4 pb-4', default: 'px-5 pb-5' }
  return (
    <div className={clsx('ui-card rounded-xl border', variants[variant], className)}>
      {(title || action) && (
        <div className="ui-card-header flex items-center justify-between px-5 pt-4 pb-2">
          <h3 className="font-semibold text-slate-800 text-sm">{title}</h3>
          {action}
        </div>
      )}
      <div className={clsx(paddings[padding], bodyClassName)}>{children}</div>
    </div>
  )
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  to,
  color = 'blue',
}: {
  label: string
  value: React.ReactNode
  sub?: string
  icon: string
  to?: string
  color?: 'blue' | 'green' | 'amber' | 'red' | 'violet'
}) {
  const colors: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
    violet: 'bg-violet-50 text-violet-600',
  }
  const inner = (
    <div className={clsx('ui-card ui-stat-card rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-4 shadow-[var(--shadow-card)]', to && 'ui-card-interactive hover:border-slate-300')}>
      <div className={clsx('w-11 h-11 rounded-lg flex items-center justify-center text-xl shrink-0', colors[color])}>
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="text-xl font-bold text-slate-800 truncate">{value}</div>
        {sub && <div className="text-xs text-slate-400">{sub}</div>}
      </div>
    </div>
  )
  return to ? <Link to={to} className="ui-stat-link block rounded-xl">{inner}</Link> : inner
}

export function ProgressBar({
  value,
  max,
  color = 'bg-blue-500',
}: {
  value: number
  max: number
  color?: string
}) {
  const safeMax = Number.isFinite(max) ? Math.max(0, max) : 0
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(safeMax, value)) : 0
  const fraction = safeMax > 0 ? safeValue / safeMax : 0
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={safeValue} className="ui-progress w-full h-2 bg-slate-100 rounded-full overflow-hidden">
      <div className={clsx('ui-progress-fill h-full w-full origin-left rounded-full', color)} style={{ transform: `scaleX(${fraction})` }} />
    </div>
  )
}

export function EmptyState({ icon, text, to }: { icon: string; text: string; to?: string }) {
  return (
    <div className="ui-empty-state text-center py-12 text-slate-500">
      <div className="text-4xl mb-3">{icon}</div>
      <div className="text-sm">{text}</div>
      {to && (
        <Link to={to} className="inline-block mt-4 text-sm text-blue-600 hover:underline">
          去开始 →
        </Link>
      )}
    </div>
  )
}

export function Badge({ children, color = 'bg-slate-100 text-slate-600' }: { children: React.ReactNode; color?: string }) {
  return <span className={clsx('ui-badge inline-block px-2 py-0.5 rounded-md text-xs', color)}>{children}</span>
}

export function Page({ children, width = 'wide', className }: { children: React.ReactNode; width?: 'wide' | 'standard' | 'reading'; className?: string }) {
  const widths = { wide: 'max-w-[1200px]', standard: 'max-w-[960px]', reading: 'max-w-[760px]' }
  return <div className={clsx('ui-page mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 lg:px-8', widths[width], className)}>{children}</div>
}

export function PageHeader({ title, description, eyebrow, actions }: { title: React.ReactNode; description?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="ui-page-header flex min-h-16 flex-col items-start justify-between gap-4 sm:flex-row sm:gap-6">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-600">{eyebrow}</div>}
        <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-slate-950">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Button({ variant = 'primary', size = 'md', className, type = 'button', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'success' | 'danger'; size?: 'sm' | 'md' | 'lg' }) {
  const variants = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700',
    secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
    quiet: 'bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-4 text-sm', lg: 'h-11 px-5 text-sm' }
  return <button type={type} className={clsx('ui-button inline-flex items-center justify-center gap-2 rounded-lg font-medium disabled:pointer-events-none disabled:opacity-45', variants[variant], sizes[size], className)} {...props} />
}

export function SegmentedControl<T extends string | number>({ value, options, onChange }: { value: T; options: readonly { value: T; label: React.ReactNode }[]; onChange: (value: T) => void }) {
  return <div className="ui-segmented inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">{options.map((option) => <button key={String(option.value)} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={clsx('ui-segment h-8 rounded-md px-3 text-sm font-medium', value === option.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900')}>{option.label}</button>)}</div>
}

export function SelectionCard({ selected, icon, title, description, meta, onClick }: { selected: boolean; icon: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; meta?: React.ReactNode; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={clsx('ui-selection w-full rounded-xl border p-5 text-left', selected ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50')}><span className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-white text-xl shadow-sm">{icon}</span><span className="block font-semibold text-slate-900">{title}</span>{description && <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>}{meta && <span className="mt-3 block text-xs text-slate-500">{meta}</span>}</button>
}

export function Dialog({ title, description, children, footer, onClose }: { title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  // Capture before child autoFocus runs during commit, not in the passive effect.
  const previousFocusRef = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  const closing = useRef(false)
  const exitAnimations = useRef<Animation[]>([])
  const titleId = useId()
  const descriptionId = useId()

  const requestClose = useCallback(() => {
    if (closing.current) return
    const panel = panelRef.current
    const overlay = overlayRef.current
    if (!panel || !overlay || isUiMotionReduced() || document.hidden || !panel.animate) { closeRef.current(); return }
    closing.current = true
    panel.inert = true
    overlay.dataset.motionState = 'leaving'
    const finishImmediately = () => { if (isUiMotionReduced()) exitAnimations.current.forEach(animation => animation.cancel()) }
    const unsubscribePreference = subscribeUiMotion(finishImmediately)
    try {
      exitAnimations.current = [
        overlay.animate([{ opacity: getComputedStyle(overlay).opacity }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }),
        panel.animate([{ transform: getComputedStyle(panel).transform }, { transform: 'translateY(6px) scale(.99)' }], { duration: 140, easing: 'ease-out', fill: 'forwards' }),
      ]
      void Promise.all(exitAnimations.current.map(animation => animation.finished)).catch(() => {}).then(() => {
        unsubscribePreference()
        exitAnimations.current.forEach(animation => animation.cancel())
        exitAnimations.current = []
        closing.current = false
        panel.inert = false
        delete overlay.dataset.motionState
        if (panel.isConnected) closeRef.current()
      })
    } catch {
      unsubscribePreference()
      exitAnimations.current.forEach(animation => animation.cancel())
      closing.current = false
      panel.inert = false
      closeRef.current()
    }
  }, [])

  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const previousFocus = previousFocusRef.current
    if (dialogStack.length === 0) {
      dialogScrollState = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight }
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + scrollbarWidth}px`
      }
      document.body.style.overflow = 'hidden'
    }
    dialogStack.push(panel)
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogStack.at(-1) !== panel) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        requestClose()
        return
      }
      if (event.key !== 'Tab') return
      const controls = [...panel.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0)
      const first = controls[0]
      const last = controls.at(-1)
      if (!first || !last) {
        event.preventDefault()
        panel.focus({ preventScroll: true })
      } else if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement as HTMLElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement as HTMLElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      exitAnimations.current.forEach(animation => animation.cancel())
      document.removeEventListener('keydown', onKeyDown, true)
      const index = dialogStack.indexOf(panel)
      if (index >= 0) dialogStack.splice(index, 1)
      if (dialogStack.length === 0 && dialogScrollState) {
        document.body.style.overflow = dialogScrollState.overflow
        document.body.style.paddingRight = dialogScrollState.paddingRight
        dialogScrollState = null
      }
      const remainingDialog = dialogStack.at(-1)
      const canRestorePrevious = previousFocus?.isConnected && previousFocus.getClientRects().length > 0
        && getComputedStyle(previousFocus).visibility !== 'hidden' && !previousFocus.closest('[inert]')
        && (!remainingDialog || remainingDialog.contains(previousFocus))
      const focusTarget = canRestorePrevious ? previousFocus : remainingDialog || document.getElementById('app-main')
      if (focusTarget?.isConnected && focusTarget.getClientRects().length > 0 && !focusTarget.closest('[inert]')) {
        focusTarget.focus({ preventScroll: true })
      }
    }
  }, [requestClose])

  return createPortal(<div ref={overlayRef} className="ui-dialog-overlay adaptive-fullscreen fixed z-70 grid place-items-center bg-slate-950/35" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose() }}><div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} tabIndex={-1} className="ui-dialog-panel w-full max-w-md overscroll-contain rounded-[18px] border border-slate-200 bg-white shadow-[var(--shadow-dialog)]"><div className="ui-dialog-header border-b border-slate-200 px-5 py-5 sm:px-6"><div className="flex items-start justify-between gap-3"><h2 id={titleId} className="text-lg font-semibold text-slate-950">{title}</h2><button type="button" onClick={requestClose} aria-label="关闭对话框" className="ui-dialog-close -mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">✕</button></div>{description && <p id={descriptionId} className="mt-1 text-sm leading-6 text-slate-500">{description}</p>}</div><div className="ui-dialog-body px-5 py-5 sm:px-6">{children}</div>{footer && <div className="ui-dialog-footer flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">{footer}</div>}</div></div>, document.body)
}

export const fieldClass = 'ui-field h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:shadow-[var(--focus-ring)] disabled:bg-slate-100 disabled:text-slate-400'
export const textareaClass = 'ui-field ui-textarea w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:shadow-[var(--focus-ring)]'
export const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600'
