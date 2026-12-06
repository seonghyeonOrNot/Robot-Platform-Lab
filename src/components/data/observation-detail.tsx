'use client'
import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Annotation } from '@/domain/models/data'
import type { Observation } from '@/domain/models/runtime'
import { useDataStore } from '@/stores/data-store'

const COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed']
const colorOf = (label: string) => COLORS[[...label].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length]!

/** Observation 상세: 이미지 + 태그(이미지 전체 분류) + Bounding box(영역). 라벨은 Annotation으로 따로 저장된다. */
export function ObservationDetail({ obs, machineName, onClose }: { obs: Observation; machineName: string; onClose: () => void }) {
  const { annotations, setTags, setClassification, addBox, removeAnnotation } = useDataStore()
  const mine = annotations.filter((a) => a.observationId === obs.id)
  const cls = mine.find((a): a is Extract<Annotation, { type: 'classification' }> => a.type === 'classification')
  const boxes = mine.filter((a): a is Extract<Annotation, { type: 'bbox' }> => a.type === 'bbox')
  const [tag, setTag] = useState(''); const [label, setLabel] = useState(''); const [boxLabel, setBoxLabel] = useState('object')
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const isImage = obs.kind === 'image'
  const rel = (e: React.PointerEvent) => { const b = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) } }

  return (
    <aside className="flex h-full w-[360px] shrink-0 flex-col overflow-y-auto border-l border-line bg-panel" aria-label="Observation 상세">
      <div className="flex items-start justify-between border-b border-line p-3">
        <div><div className="text-xs uppercase text-muted">{obs.kind}</div><div className="font-semibold">{obs.source}</div>
          <div className="text-xs text-muted">{machineName} · {new Date(obs.capturedAt).toLocaleString()}</div></div>
        <button aria-label="닫기" onClick={onClose} className="text-muted hover:text-ink"><X size={16} /></button>
      </div>
      <div className="space-y-4 p-3">
        {isImage ? (
          <>
            <div ref={box} className="relative cursor-crosshair select-none overflow-hidden rounded border border-line" role="img" aria-label="이미지 — 드래그하면 bounding box"
              onPointerDown={(e) => { box.current!.setPointerCapture(e.pointerId); const p = rel(e); setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) }}
              onPointerMove={(e) => draft && setDraft({ ...draft, ...(() => { const p = rel(e); return { x1: p.x, y1: p.y } })() })}
              onPointerUp={() => { if (draft) { const b = { x: Math.min(draft.x0, draft.x1), y: Math.min(draft.y0, draft.y1), w: Math.abs(draft.x1 - draft.x0), h: Math.abs(draft.y1 - draft.y0) }; setDraft(null); if (b.w > 0.02 && b.h > 0.02) void addBox(obs.id, boxLabel || 'object', b) } }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={String(obs.value.dataUrl)} alt={`${obs.source} 이미지`} draggable={false} className="block w-full" />
              {boxes.map((b) => (
                <div key={b.id} className="pointer-events-none absolute border-2" style={{ left: `${b.box.x * 100}%`, top: `${b.box.y * 100}%`, width: `${b.box.w * 100}%`, height: `${b.box.h * 100}%`, borderColor: colorOf(b.label) }}>
                  <span className="absolute -top-4 left-0 whitespace-nowrap px-1 text-[10px] font-semibold text-white" style={{ background: colorOf(b.label) }}>{b.label}</span>
                </div>
              ))}
              {draft && <div className="pointer-events-none absolute border-2 border-dashed border-white" style={{ left: `${Math.min(draft.x0, draft.x1) * 100}%`, top: `${Math.min(draft.y0, draft.y1) * 100}%`, width: `${Math.abs(draft.x1 - draft.x0) * 100}%`, height: `${Math.abs(draft.y1 - draft.y0) * 100}%` }} />}
            </div>

            <section>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">분류 라벨 (이미지 전체)</h3>
              <div className="mb-2 flex items-center gap-2 text-sm">{cls ? <><span className="rounded-full bg-accent-soft px-2 py-0.5 text-accent" data-testid="classification">{cls.label}</span><button className="text-xs text-muted underline" onClick={() => removeAnnotation(cls.id)}>제거</button></> : <span className="text-muted">없음</span>}</div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (label.trim()) { void setClassification(obs.id, label); setLabel('') } }}>
                <input aria-label="분류 라벨" className="input" placeholder="예: cup" value={label} onChange={(e) => setLabel(e.target.value)} />
                <button className="btn" type="submit">설정</button>
              </form>
            </section>

            <section>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Bounding box ({boxes.length})</h3>
              <label className="mb-2 block text-xs text-muted">새 box 라벨<input aria-label="bbox 라벨" className="input mt-0.5" value={boxLabel} onChange={(e) => setBoxLabel(e.target.value)} /></label>
              <ul className="space-y-1 text-sm">{boxes.map((b) => (
                <li key={b.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(b.label) }} />{b.label}
                  <span className="text-xs text-muted">{Math.round(b.box.w * 100)}×{Math.round(b.box.h * 100)}%</span>
                  <button aria-label={`${b.label} box 삭제`} className="ml-auto text-xs text-muted underline" onClick={() => removeAnnotation(b.id)}>삭제</button></li>
              ))}</ul>
            </section>
          </>
        ) : (
          <table className="w-full text-sm"><tbody>{Object.entries(obs.value).map(([k, v]) => <tr key={k} className="border-b border-line"><td className="py-1 text-muted">{k}</td><td className="py-1 text-right font-mono">{String(v)}</td></tr>)}</tbody></table>
        )}

        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Tags (검색용 메타데이터)</h3>
          <div className="mb-2 flex flex-wrap gap-1.5">{obs.tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-bg px-2 py-0.5 text-xs">{t}
              <button aria-label={`${t} 태그 제거`} onClick={() => setTags(obs.id, obs.tags.filter((x) => x !== t))}><X size={11} /></button></span>
          ))}{obs.tags.length === 0 && <span className="text-xs text-muted">없음</span>}</div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) { void setTags(obs.id, [...obs.tags, tag]); setTag('') } }}>
            <input aria-label="태그 추가" className="input" placeholder="태그 추가" value={tag} onChange={(e) => setTag(e.target.value)} /><button className="btn" type="submit">추가</button>
          </form>
          <p className="mt-1 text-[11px] text-muted">Tag는 검색·분류용 메타데이터이고, 학습용 정답 라벨은 위의 분류 라벨/Bounding box입니다.</p>
        </section>
      </div>
    </aside>
  )
}
