import { useEffect, useRef, useState } from 'react'

export default function MathPad({
  onImage,
}: {
  onImage: (dataUrl: string, mime: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const historyRef = useRef<string[]>([])
  const [hasInk, setHasInk] = useState(false)

  const ctx = () => canvasRef.current!.getContext('2d')!

  useEffect(() => {
    const c = canvasRef.current!
    const g = c.getContext('2d')!
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, c.width, c.height)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = '#1e293b'
    g.lineWidth = 3
  }, [])

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    }
  }

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true
    historyRef.current.push(canvasRef.current!.toDataURL())
    if (historyRef.current.length > 30) historyRef.current.shift()
    const g = ctx()
    const { x, y } = getPos(e)
    g.beginPath()
    g.moveTo(x, y)
    canvasRef.current!.setPointerCapture(e.pointerId)
  }

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const g = ctx()
    const { x, y } = getPos(e)
    g.lineTo(x, y)
    g.stroke()
    setHasInk(true)
  }

  const endDraw = () => {
    drawing.current = false
  }

  const undo = () => {
    const prev = historyRef.current.pop()
    if (!prev) return
    const img = new Image()
    img.onload = () => {
      const c = canvasRef.current!
      const g = ctx()
      g.clearRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0)
      setHasInk(historyRef.current.length > 0)
    }
    img.src = prev
  }

  const clear = () => {
    const c = canvasRef.current!
    const g = ctx()
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, c.width, c.height)
    historyRef.current = []
    setHasInk(false)
  }

  const submit = () => {
    const dataUrl = canvasRef.current!.toDataURL('image/png')
    onImage(dataUrl, 'image/png')
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={800}
        height={420}
        className="w-full bg-white rounded-lg border border-slate-200 touch-none cursor-crosshair"
        onPointerDown={startDraw}
        onPointerMove={draw}
        onPointerUp={endDraw}
        onPointerLeave={endDraw}
        onPointerCancel={endDraw}
      />
      <div className="flex items-center gap-2 mt-2">
        <button
          onClick={undo}
          disabled={!hasInk}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm text-slate-500 hover:bg-slate-50 disabled:opacity-40"
        >
          ↩ 撤销
        </button>
        <button
          onClick={clear}
          disabled={!hasInk}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm text-slate-500 hover:bg-slate-50 disabled:opacity-40"
        >
          🗑️ 清空
        </button>
        <button
          onClick={submit}
          disabled={!hasInk}
          className="ml-auto px-4 py-1.5 rounded-lg bg-slate-800 text-white text-sm hover:bg-slate-700 disabled:opacity-40"
        >
          ✍️ 生成图片并批改
        </button>
        <span className="text-xs text-slate-400">鼠标/触控笔直接书写</span>
      </div>
    </div>
  )
}
