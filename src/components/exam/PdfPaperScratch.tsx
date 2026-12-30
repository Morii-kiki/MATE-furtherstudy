import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { db } from '../../db/db'
import { openAnnotatedPaperPrintWindow } from '../../utils/pdfScratchPrint'

const BASE_WIDTH = 1200
const PEN_COLORS = [
  { value: '#dc2626', label: '红笔' },
  { value: '#2563eb', label: '蓝笔' },
  { value: '#111827', label: '黑笔' },
]
const PEN_WIDTH = 6

type LayerKey = 'all' | number
type Stroke = { layer: LayerKey; page: number; color: string; width: number; points: [number, number][] }
type PageDim = { pageNumber: number; width: number; height: number }
export type PdfScratchFocus = { questionNo: number; signal: number }

type PdfPageHandle = { toDataURL: () => string }

type PdfPageProps = {
  pdfDoc: any
  dim: PageDim
  totalPages: number
  strokes: Stroke[]
  visibleKey: string
  interactive: boolean
  layer: LayerKey
  color: string
  onAddStroke: (stroke: Stroke) => void
}

const PdfPageView = forwardRef<PdfPageHandle, PdfPageProps>(function PdfPageView({
  pdfDoc, dim, totalPages, strokes, visibleKey, interactive, layer, color, onAddStroke,
}, ref) {
  const pdfRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const pointsRef = useRef<[number, number][]>([])
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    let cancelled = false
    let task: any = null
    ;(async () => {
      const canvas = pdfRef.current
      if (!canvas || !pdfDoc) return
      try {
        const page = await pdfDoc.getPage(dim.pageNumber)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: dim.width / base.width })
        const ctx = canvas.getContext('2d')
        if (!ctx || cancelled) return
        task = page.render({ canvasContext: ctx, viewport, canvas })
        await task.promise
        if (!cancelled) setRendered(true)
      } catch {
        // PDF 渲染失败时保留空白页，不影响其他页批注
      }
    })()
    return () => {
      cancelled = true
      try { task?.cancel?.() } catch { /* noop */ }
    }
  }, [pdfDoc, dim.pageNumber, dim.width])

  useEffect(() => {
    const canvas = inkRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const stroke of strokes) {
      if (stroke.page !== dim.pageNumber) continue
      if (!visibleKey.split(',').includes(String(stroke.layer))) continue
      const points = stroke.points
      if (!points.length) continue
      ctx.strokeStyle = stroke.color
      ctx.fillStyle = stroke.color
      ctx.lineWidth = Math.max(1, stroke.width * (canvas.width / BASE_WIDTH))
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (points.length === 1) {
        ctx.beginPath()
        ctx.arc(points[0][0] * canvas.width, points[0][1] * canvas.height, ctx.lineWidth / 2, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      ctx.beginPath()
      ctx.moveTo(points[0][0] * canvas.width, points[0][1] * canvas.height)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0] * canvas.width, points[i][1] * canvas.height)
      ctx.stroke()
    }
  }, [strokes, visibleKey, dim.pageNumber, dim.width])

  useImperativeHandle(ref, () => ({
    toDataURL: () => {
      const pdfCanvas = pdfRef.current
      const inkCanvas = inkRef.current
      if (!pdfCanvas || !inkCanvas) return ''
      const out = document.createElement('canvas')
      out.width = pdfCanvas.width
      out.height = pdfCanvas.height
      const ctx = out.getContext('2d')
      if (!ctx) return ''
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.drawImage(pdfCanvas, 0, 0)
      ctx.drawImage(inkCanvas, 0, 0)
      return out.toDataURL('image/jpeg', 0.86)
    },
  }))

  const pointOf = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = inkRef.current!
    const rect = canvas.getBoundingClientRect()
    return [
      Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    ]
  }

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    const canvas = inkRef.current
    if (!canvas) return
    try { canvas.setPointerCapture(event.pointerId) } catch { /* noop */ }
    drawing.current = true
    const p = pointOf(event)
    pointsRef.current = [p]
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(p[0] * canvas.width, p[1] * canvas.height, PEN_WIDTH / 2, 0, Math.PI * 2)
    ctx.fill()
  }

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    event.preventDefault()
    const canvas = inkRef.current
    if (!canvas) return
    const p = pointOf(event)
    const points = pointsRef.current
    const last = points[points.length - 1]
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.0012) return
    points.push(p)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.strokeStyle = color
    ctx.lineWidth = PEN_WIDTH
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(last[0] * canvas.width, last[1] * canvas.height)
    ctx.lineTo(p[0] * canvas.width, p[1] * canvas.height)
    ctx.stroke()
  }

  const finish = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    drawing.current = false
    try { inkRef.current?.releasePointerCapture(event.pointerId) } catch { /* noop */ }
    const points = pointsRef.current
    pointsRef.current = []
    if (!points.length) return
    onAddStroke({ layer, page: dim.pageNumber, color, width: PEN_WIDTH, points })
  }

  return <div data-pdf-page={dim.pageNumber} className="relative mx-auto w-full max-w-[900px] overflow-hidden rounded-xl bg-white shadow-[0_2px_12px_rgba(24,44,69,0.14)]">
    <canvas ref={pdfRef} width={dim.width} height={dim.height} className="block h-auto w-full" aria-label={`原卷第 ${dim.pageNumber} 页`} />
    {!rendered && <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-slate-400">第 {dim.pageNumber} 页加载中…</div>}
    <canvas
      ref={inkRef}
      width={dim.width}
      height={dim.height}
      aria-label={`第 ${dim.pageNumber} 页草稿批注层`}
      className="absolute inset-0 h-full w-full touch-none"
      style={{ cursor: interactive ? 'crosshair' : 'default', pointerEvents: interactive ? 'auto' : 'none' }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
    />
    <span className="pointer-events-none absolute bottom-2 right-2 rounded bg-slate-900/55 px-1.5 py-0.5 text-[10px] text-white">第 {dim.pageNumber} / {totalPages} 页</span>
  </div>
})

function buildPageMap(texts: string[], numbers: number[]): Record<number, number> {
  const ordered = [...numbers].sort((a, b) => a - b)
  const all = texts.join('\n')
  let cursor = 0
  const found: Record<number, number> = {}
  for (const n of ordered) {
    const re = new RegExp(`(?:^|[^0-9])${n}[.．、]`, 'g')
    re.lastIndex = cursor
    const match = re.exec(all)
    if (!match) continue
    let acc = 0
    let page = 1
    for (let i = 0; i < texts.length; i++) {
      if (match.index < acc + texts[i].length + 1) { page = i + 1; break }
      acc += texts[i].length + 1
    }
    found[n] = page
    cursor = match.index + match[0].length
  }
  const map: Record<number, number> = {}
  let last = 1
  for (const n of ordered) {
    if (found[n]) last = found[n]
    map[n] = last
  }
  return map
}

export default function PdfPaperScratch({
  url,
  attemptId,
  title,
  subtitle,
  questionNumbers,
  currentQuestion,
  focusRequest,
  readOnly = false,
  reviewQuestion = null,
}: {
  url: string
  attemptId: string
  title: string
  subtitle?: string
  questionNumbers: number[]
  currentQuestion?: number
  focusRequest?: PdfScratchFocus
  readOnly?: boolean
  reviewQuestion?: number | null
}) {
  const [pdfDoc, setPdfDoc] = useState<any>(null)
  const [dims, setDims] = useState<PageDim[]>([])
  const [pageMap, setPageMap] = useState<Record<number, number>>({})
  const [error, setError] = useState('')
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [strokesLoaded, setStrokesLoaded] = useState(false)
  const [layer, setLayer] = useState<LayerKey>(readOnly ? (reviewQuestion ?? 'all') : (currentQuestion ?? 1))
  const [layerMode, setLayerMode] = useState<'all' | 'question'>('question')
  const [color, setColor] = useState(PEN_COLORS[0].value)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [currentPage, setCurrentPage] = useState(1)
  const [printMessage, setPrintMessage] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({})
  const pageHandles = useRef<Record<number, PdfPageHandle | null>>({})
  const saveChains = useRef<Record<string, Promise<void>>>({})
  const questionNumbersRef = useRef(questionNumbers)
  questionNumbersRef.current = questionNumbers
  const handledSignal = useRef(0)

  // 加载原卷 PDF，并把题号映射到页码
  useEffect(() => {
    let cancelled = false
    let task: any = null
    setPdfDoc(null)
    setDims([])
    setPageMap({})
    setError('')
    ;(async () => {
      try {
        const pdfjs: any = await import('pdfjs-dist')
        const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default || worker
        task = pdfjs.getDocument({ url })
        const doc = await task.promise
        if (cancelled) { void doc.destroy?.(); return }
        const pageDims: PageDim[] = []
        const pageTexts: string[] = []
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i)
          const vp = page.getViewport({ scale: 1 })
          pageDims.push({ pageNumber: i, width: BASE_WIDTH, height: Math.round(vp.height * (BASE_WIDTH / vp.width)) })
          const tc = await page.getTextContent()
          pageTexts.push(tc.items.map((item: any) => String(item.str || '')).join('').replace(/\s+/g, ''))
        }
        if (cancelled) return
        setPdfDoc(doc)
        setDims(pageDims)
        setPageMap(buildPageMap(pageTexts, questionNumbersRef.current))
      } catch (err: any) {
        if (!cancelled) setError(err?.message ? `原卷加载失败：${err.message}` : '原卷加载失败，请点新窗口打开')
      }
    })()
    return () => {
      cancelled = true
      try { task?.destroy?.() } catch { /* noop */ }
    }
  }, [url])

  // 读取本答卷的原卷草稿笔迹
  useEffect(() => {
    let cancelled = false
    setStrokes([])
    setStrokesLoaded(false)
    setSaveState('idle')
    saveChains.current = {}
    ;(async () => {
      try {
        const records = await db.examAssets.where('attemptId').equals(attemptId).filter(asset => asset.role === 'pdf-scratch').toArray()
        const list: Stroke[] = []
        for (const record of records) {
          try {
            const parsed = JSON.parse(record.text || '[]')
            if (Array.isArray(parsed)) {
              for (const item of parsed) {
                if (item && typeof item.page === 'number' && Array.isArray(item.points)) list.push(item as Stroke)
              }
            }
          } catch { /* 跳过损坏记录 */ }
        }
        if (!cancelled) { setStrokes(list); setStrokesLoaded(true) }
      } catch {
        if (!cancelled) setStrokesLoaded(true)
      }
    })()
    return () => { cancelled = true }
  }, [attemptId])

  // 切换题目时，本题草稿层跟随当前题；整卷层保持不动
  useEffect(() => {
    if (readOnly) return
    if (layerMode === 'question' && typeof currentQuestion === 'number') setLayer(currentQuestion)
  }, [currentQuestion, layerMode, readOnly])

  useEffect(() => {
    if (readOnly) setLayer(reviewQuestion ?? 'all')
  }, [readOnly, reviewQuestion])

  const scrollToPage = (page: number) => {
    const container = scrollRef.current
    const el = pageRefs.current[page]
    if (!container || !el) return
    const top = container.scrollTop + (el.getBoundingClientRect().top - container.getBoundingClientRect().top) - 10
    container.scrollTo({ top, behavior: 'smooth' })
  }

  // 点题目右上角“草稿 / 思路”时，切到本题草稿层并滚到对应原卷页
  useEffect(() => {
    if (readOnly || !focusRequest || !focusRequest.signal) return
    if (handledSignal.current === focusRequest.signal) return
    handledSignal.current = focusRequest.signal
    setLayerMode('question')
    setLayer(focusRequest.questionNo)
    const page = pageMap[focusRequest.questionNo] ?? 1
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(page)))
  }, [focusRequest, pageMap, readOnly])

  const persistLayer = (layerKey: LayerKey, allStrokes: Stroke[]) => {
    const list = allStrokes.filter(stroke => stroke.layer === layerKey)
    const questionNo = layerKey === 'all' ? 0 : layerKey
    const id = `${attemptId}:${questionNo}:pdf-scratch`
    const key = String(layerKey)
    setSaveState('saving')
    const run = async () => {
      try {
        if (list.length) {
          await db.examAssets.put({
            id, attemptId, questionNo, role: 'pdf-scratch', dataUrl: '', mime: 'application/json',
            updatedAt: Date.now(), text: JSON.stringify(list),
          })
        } else {
          await db.examAssets.delete(id)
        }
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    }
    const prev = saveChains.current[key] ?? Promise.resolve()
    saveChains.current[key] = prev.then(run, run)
    return saveChains.current[key]
  }

  const addStroke = (stroke: Stroke) => {
    setStrokes(prev => {
      const next = [...prev, stroke]
      void persistLayer(stroke.layer, next)
      return next
    })
  }

  const layerStrokes = strokes.filter(stroke => stroke.layer === layer)
  const undo = () => {
    if (readOnly || !layerStrokes.length) return
    const last = layerStrokes[layerStrokes.length - 1]
    const next = strokes.filter(stroke => stroke !== last)
    setStrokes(next)
    void persistLayer(layer, next)
  }
  const clearLayer = () => {
    if (readOnly || !layerStrokes.length) return
    const scope = layer === 'all' ? '整卷' : `第 ${layer} 题`
    if (!window.confirm(`清空${scope}的原卷草稿？`)) return
    const next = strokes.filter(stroke => stroke.layer !== layer)
    setStrokes(next)
    void persistLayer(layer, next)
  }

  const visibleLayers: LayerKey[] = layer === 'all' ? ['all'] : ['all', layer]
  const visibleKey = visibleLayers.map(String).join(',')
  const questionLayers = Array.from(new Set(strokes.map(stroke => stroke.layer).filter((key): key is number => typeof key === 'number')))
    .sort((a, b) => a - b)
  if (typeof reviewQuestion === 'number' && !questionLayers.includes(reviewQuestion)) questionLayers.push(reviewQuestion)

  const printAnnotated = () => {
    const images = dims.map(dim => pageHandles.current[dim.pageNumber]?.toDataURL() || '').filter(Boolean)
    if (!images.length) { setPrintMessage('原卷还在加载，请稍后再打印'); return }
    const ok = openAnnotatedPaperPrintWindow(`${title} 原卷草稿`, subtitle || (readOnly ? '交卷回顾' : '作答中'), images)
    setPrintMessage(ok ? '' : '浏览器拦截了打印窗口，请允许弹出窗口后重试')
  }

  const onScroll = () => {
    const container = scrollRef.current
    if (!container) return
    const top = container.getBoundingClientRect().top
    let page = 1
    for (const dim of dims) {
      const el = pageRefs.current[dim.pageNumber]
      if (!el) continue
      if (el.getBoundingClientRect().top - top <= 90) page = dim.pageNumber
    }
    setCurrentPage(page)
  }

  const switchAll = () => { setLayerMode('all'); setLayer('all') }
  const switchQuestion = (questionNo: number) => {
    setLayerMode('question')
    setLayer(questionNo)
    const page = pageMap[questionNo] ?? 1
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(page)))
  }

  return <div className="flex h-full min-h-0 flex-1 flex-col bg-slate-200/70">
    <div className="border-b border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="mr-0.5 shrink-0 font-semibold text-[#245476]">原卷草稿</span>
        {readOnly ? <>
          <button type="button" aria-pressed={layer === 'all'} onClick={() => setLayer('all')}
            className={`min-h-8 rounded-lg px-2 py-1 font-medium ${layer === 'all' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white hover:border-blue-300'}`}>整卷</button>
          {questionLayers.map(n => <button key={n} type="button" aria-pressed={layer === n} onClick={() => setLayer(n)}
            className={`min-h-8 rounded-lg px-2 py-1 font-medium ${layer === n ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white hover:border-blue-300'}`}>第 {n} 题</button>)}
        </> : <>
          <button type="button" aria-pressed={layer === 'all'} onClick={switchAll}
            className={`min-h-8 rounded-lg px-2 py-1 font-medium ${layer === 'all' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white hover:border-blue-300'}`}>整卷草稿</button>
          <button type="button" aria-pressed={layer !== 'all'} onClick={() => typeof currentQuestion === 'number' && switchQuestion(currentQuestion)}
            className={`min-h-8 rounded-lg px-2 py-1 font-medium ${layer !== 'all' ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white hover:border-blue-300'}`}>本题草稿{typeof currentQuestion === 'number' ? ` · 第 ${currentQuestion} 题` : ''}</button>
          <span className="mx-0.5 h-4 w-px bg-slate-200" />
          {PEN_COLORS.map(item => <button key={item.value} type="button" aria-label={item.label} title={item.label} onClick={() => setColor(item.value)}
            className={`h-5 w-5 rounded-full border-2 ${color === item.value ? 'border-blue-500 ring-2 ring-blue-100' : 'border-white shadow-[0_0_0_1px_#cbd5e1]'}`}
            style={{ backgroundColor: item.value }} />)}
          <button type="button" onClick={undo} disabled={!layerStrokes.length} className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 py-1 disabled:opacity-40">撤销</button>
          <button type="button" onClick={clearLayer} disabled={!layerStrokes.length} className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 py-1 disabled:opacity-40">清空{layer === 'all' ? '整卷' : '本题'}</button>
          {saveState !== 'idle' && <span className={`shrink-0 ${saveState === 'error' ? 'text-rose-600' : 'text-emerald-600'}`}>{saveState === 'saving' ? '保存中…' : saveState === 'error' ? '保存失败' : '已自动保存'}</span>}
        </>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => scrollToPage(Math.max(1, currentPage - 1))} disabled={currentPage <= 1} className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 py-1 disabled:opacity-40">上一页</button>
          <span className="tabular-nums">{dims.length ? `${currentPage}/${dims.length}` : '…'}</span>
          <button type="button" onClick={() => scrollToPage(Math.min(dims.length || 1, currentPage + 1))} disabled={!dims.length || currentPage >= dims.length} className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 py-1 disabled:opacity-40">下一页</button>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={printAnnotated} disabled={!dims.length} className="min-h-8 rounded-lg border border-[#b9d1dd] bg-white px-2 py-1 font-medium text-[#245476] disabled:opacity-40">打印原卷草稿</button>
          <a href={url} target="_blank" rel="noreferrer" className="px-1 font-medium text-blue-600">新窗口</a>
        </div>
      </div>
    </div>
    {printMessage && <p role="status" className="border-b border-rose-100 bg-rose-50 px-3 py-1 text-[11px] text-rose-700">{printMessage}</p>}
    <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-2">
      {error && <div className="mx-auto max-w-md rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-6 text-rose-700">{error}</div>}
      {!error && !dims.length && <div role="status" className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-500">
        <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />正在加载原卷…
      </div>}
      {!readOnly && strokesLoaded && strokes.length === 0 && dims.length > 0 && <div className="pointer-events-none mx-auto w-fit rounded-full bg-slate-900/70 px-3 py-1 text-[11px] text-white">在原卷页面上直接手写或圈画，草稿会按题和整卷自动保存</div>}
      {dims.map(dim => <div key={dim.pageNumber} ref={el => { pageRefs.current[dim.pageNumber] = el }}>
        <PdfPageView
          ref={handle => { pageHandles.current[dim.pageNumber] = handle }}
          pdfDoc={pdfDoc}
          dim={dim}
          totalPages={dims.length}
          strokes={strokes}
          visibleKey={visibleKey}
          interactive={!readOnly && strokesLoaded && Boolean(pdfDoc)}
          layer={layer}
          color={color}
          onAddStroke={addStroke}
        />
      </div>)}
    </div>
  </div>
}