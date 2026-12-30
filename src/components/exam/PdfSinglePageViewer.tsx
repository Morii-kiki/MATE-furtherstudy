import { useEffect, useRef, useState } from 'react'

/**
 * [语文B区] 原卷默认单页阅读器：每次进入固定只渲染一页，不依赖浏览器 PDF 查看器记忆的“双页/连续”布局。
 * 桌面端整页适配视口，窄屏适配宽度并在当前页内滚动；底部提供上一页 / 下一页。
 */
export default function PdfSinglePageViewer({ url, title }: { url: string; title?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pdfDoc, setPdfDoc] = useState<any>(null)
  const [totalPages, setTotalPages] = useState(0)
  const [pageNo, setPageNo] = useState(1)
  const [stage, setStage] = useState({ w: 0, h: 0 })
  const [loading, setLoading] = useState(true)
  const [renderedPage, setRenderedPage] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let task: any = null
    setPdfDoc(null)
    setTotalPages(0)
    setPageNo(1)
    setRenderedPage(0)
    setError('')
    setLoading(true)
    ;(async () => {
      try {
        const pdfjs: any = await import('pdfjs-dist')
        const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default || worker
        task = pdfjs.getDocument({ url })
        const doc = await task.promise
        if (cancelled) { void doc.destroy?.(); return }
        setPdfDoc(doc)
        setTotalPages(doc.numPages)
        setLoading(false)
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message ? `原卷加载失败：${err.message}` : '原卷加载失败，请点新窗口打开')
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
      try { task?.destroy?.() } catch { /* noop */ }
    }
  }, [url])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      setStage(prev => (Math.abs(prev.w - rect.width) > 1 || Math.abs(prev.h - rect.height) > 1 ? { w: rect.width, h: rect.height } : prev))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useEffect(() => {
    if (!pdfDoc || !totalPages || stage.w < 80) return
    let cancelled = false
    let task: any = null
    ;(async () => {
      try {
        const page = await pdfDoc.getPage(pageNo)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        const narrow = stage.w < 640
        const pad = narrow ? 10 : 18
        const availW = Math.max(100, stage.w - pad * 2)
        // 以容器宽度适配页面，和数学/英语原生查看器一样大字可读；只挂载当前一页，页内滚动到底不会露出下一页
        const scale = availW / base.width
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale: scale * dpr })
        const canvas = canvasRef.current
        if (!canvas) return
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.save()
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.restore()
        task = page.render({ canvasContext: ctx, viewport, canvas })
        await task.promise
        if (!cancelled) setRenderedPage(pageNo)
      } catch (err: any) {
        if (cancelled || err?.name === 'RenderingCancelledException') return
      }
    })()
    return () => {
      cancelled = true
      try { task?.cancel?.() } catch { /* noop */ }
    }
  }, [pdfDoc, totalPages, pageNo, stage.w, stage.h])

  const narrow = stage.w > 0 && stage.w < 640
  const pad = narrow ? 10 : 18
  const bottomReserve = 54

  return <div ref={wrapRef} data-testid="zh-pdf-single" className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-200/70">
    {loading && !error && <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-slate-500">
      <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />正在加载原卷…
    </div>}
    {error && <div className="mx-auto my-auto max-w-md rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-6 text-rose-700">{error}</div>}
    {!error && totalPages > 0 && <>
      <div data-testid="zh-pdf-single-scroll" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain" style={{ padding: `${pad}px ${pad}px ${bottomReserve}px` }}>
        <div className="flex w-full items-start justify-center" style={{ minHeight: Math.max(120, stage.h - pad * 2 - bottomReserve) }}>
          <canvas ref={canvasRef} role="img" aria-label={`${title || '原卷'} 第 ${pageNo} 页`} className="block shrink-0 rounded-[2px] bg-white shadow-[0_2px_14px_rgba(24,44,69,0.18)]" />
        </div>
      </div>
      {renderedPage !== pageNo && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-white/35">
        <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
      </div>}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-2">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-1.5 py-1 text-xs text-slate-600 shadow-[0_4px_16px_rgba(24,44,69,0.16)] backdrop-blur">
          <button type="button" aria-label="上一页" disabled={pageNo <= 1} onClick={() => setPageNo(n => Math.max(1, n - 1))} className="grid h-8 w-8 place-items-center rounded-full text-base leading-none transition hover:bg-slate-100 disabled:opacity-30">‹</button>
          <span className="min-w-[52px] text-center tabular-nums">{pageNo} / {totalPages}</span>
          <button type="button" aria-label="下一页" disabled={pageNo >= totalPages} onClick={() => setPageNo(n => Math.min(totalPages, n + 1))} className="grid h-8 w-8 place-items-center rounded-full text-base leading-none transition hover:bg-slate-100 disabled:opacity-30">›</button>
        </div>
      </div>
    </>}
  </div>
}
