import { useToastStore } from '../store/toastStore'

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts)
  return (
    <div aria-live="polite" aria-relevant="additions" className="ui-toast-stack fixed bottom-5 right-4 z-[100] w-[min(20rem,calc(100vw-2rem))] space-y-2 sm:right-5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="ui-toast bg-white rounded-xl shadow-[var(--shadow-card-hover)] border border-slate-200 p-3.5 flex items-start gap-3"
        >
          <span aria-hidden="true" className="text-xl shrink-0">{t.icon}</span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-slate-800">{t.title}</div>
            {t.desc && <div className="mt-0.5 break-words text-xs leading-5 text-slate-600">{t.desc}</div>}
          </div>
          <button
            onClick={() => useToastStore.getState().remove(t.id)}
            type="button"
            aria-label="关闭通知"
            className="ui-toast-close -mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
