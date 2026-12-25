import { useEffect, useRef, useState } from 'react'

export default function PersistentPad({
  initialImage,
  onSave,
  label,
  compact = false,
}: {
  initialImage?: string
  onSave: (dataUrl: string | null) => void
  label: string
  compact?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const history = useRef<string[]>([])
  const locallyEdited = useRef(false)
  const [hasInk, setHasInk] = useState(Boolean(initialImage))

  const configure = () => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return null
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = '#172033'
    context.lineWidth = 3
    return context
  }

  useEffect(() => {
    if (locallyEdited.current) return
    const canvas = canvasRef.current!
    const context = configure()
    if (!context) return
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    if (!initialImage) {
      setHasInk(false)
      history.current = []
      return
    }
    const image = new Image()
    image.onload = () => {
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      setHasInk(true)
    }
    image.src = initialImage
  }, [initialImage])

  const position = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height,
    }
  }

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    history.current.push(canvas.toDataURL('image/jpeg', 0.75))
    if (history.current.length > 12) history.current.shift()
    const context = configure()!
    const point = position(event)
    context.beginPath()
    context.arc(point.x, point.y, 1.5, 0, Math.PI * 2)
    context.fillStyle = '#172033'
    context.fill()
    context.beginPath()
    context.moveTo(point.x, point.y)
    drawing.current = true
    locallyEdited.current = true
    setHasInk(true)
    canvas.setPointerCapture(event.pointerId)
  }

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const context = configure()!
    const point = position(event)
    context.lineTo(point.x, point.y)
    context.stroke()
  }

  const finish = () => {
    if (!drawing.current) return
    drawing.current = false
    onSave(canvasRef.current!.toDataURL('image/jpeg', 0.82))
  }

  const restore = (dataUrl: string | undefined) => {
    const canvas = canvasRef.current!
    const context = configure()!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    if (!dataUrl) {
      setHasInk(false)
      onSave(null)
      return
    }
    const image = new Image()
    image.onload = () => {
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      setHasInk(true)
      onSave(canvas.toDataURL('image/jpeg', 0.82))
    }
    image.src = dataUrl
  }

  const undo = () => restore(history.current.pop())
  const clear = () => { history.current = []; restore(undefined) }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium text-slate-600">{label}</span><span className="text-[10px] text-slate-400">支持鼠标、触控笔</span></div>
      <canvas
        ref={canvasRef}
        width={1000}
        height={compact ? 300 : 620}
        aria-label={label}
        className="w-full touch-none cursor-crosshair rounded-md border border-slate-300 bg-white"
        onPointerDown={start}
        onPointerMove={draw}
        onPointerUp={finish}
        onPointerCancel={finish}
        onPointerLeave={finish}
      />
      <div className="mt-2 flex gap-2">
        <button onClick={undo} disabled={!hasInk || history.current.length === 0} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs disabled:opacity-40">撤销一笔</button>
        <button onClick={clear} disabled={!hasInk} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs disabled:opacity-40">清空画板</button>
        {hasInk && <span className="ml-auto self-center text-[10px] text-emerald-600">已自动保存</span>}
      </div>
    </div>
  )
}
