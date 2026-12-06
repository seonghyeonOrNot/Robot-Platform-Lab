'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

function useWidth(key: string, initial: number, min: number, max: number) {
  const [w, setW] = useState(initial)
  useEffect(() => { const v = Number(localStorage.getItem(key)); if (v >= min && v <= max) setW(v) }, [key, min, max])
  useEffect(() => { localStorage.setItem(key, String(w)) }, [key, w])
  return [w, setW] as const
}

function Handle({ onDrag, onKey, label }: { onDrag: (clientX: number) => void; onKey: (dir: -1 | 1) => void; label: string }) {
  const dragging = useRef(false)
  useEffect(() => {
    const move = (e: PointerEvent) => dragging.current && onDrag(e.clientX)
    const up = () => { dragging.current = false }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [onDrag])
  return <div role="separator" aria-orientation="vertical" tabIndex={0} aria-label={label}
    onPointerDown={() => { dragging.current = true }}
    onKeyDown={(e) => { if (e.key === 'ArrowLeft') onKey(-1); if (e.key === 'ArrowRight') onKey(1) }}
    className="w-1 shrink-0 cursor-col-resize bg-line hover:bg-accent" />
}

/** 좌(필수)·중앙·우(선택) 3-pane. 좌/우 폭은 드래그·방향키로 조절하고 localStorage에 기억한다. */
export function ResizablePanels({ storageKey, left, right, children, min = 180, max = 520, initial = 260, rightInitial = 340 }: {
  storageKey: string; left: ReactNode; right?: ReactNode; children: ReactNode
  min?: number; max?: number; initial?: number; rightInitial?: number
}) {
  const [lw, setLw] = useWidth(storageKey + ':l', initial, min, max)
  const [rw, setRw] = useWidth(storageKey + ':r', rightInitial, min, max + 80)
  const root = useRef<HTMLDivElement>(null)
  return (
    <div ref={root} className="flex min-h-0 flex-1">
      <aside style={{ width: lw }} className="shrink-0 overflow-auto border-r border-line bg-panel">{left}</aside>
      <Handle label="좌측 패널 크기 조절" onKey={(d) => setLw((x) => Math.min(max, Math.max(min, x + d * 16)))}
        onDrag={(x) => setLw(Math.min(max, Math.max(min, x - (root.current?.getBoundingClientRect().left ?? 0))))} />
      <main className="min-w-0 flex-1 overflow-auto">{children}</main>
      {right && <>
        <Handle label="우측 패널 크기 조절" onKey={(d) => setRw((x) => Math.min(max + 80, Math.max(min, x - d * 16)))}
          onDrag={(x) => setRw(Math.min(max + 80, Math.max(min, (root.current?.getBoundingClientRect().right ?? 0) - x)))} />
        <aside style={{ width: rw }} className="shrink-0 overflow-auto border-l border-line bg-panel">{right}</aside>
      </>}
    </div>
  )
}
