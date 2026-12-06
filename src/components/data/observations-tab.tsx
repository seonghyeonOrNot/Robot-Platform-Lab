'use client'
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { ImagePlus } from 'lucide-react'
import { MockBadge, EmptyState } from '@/components/common/ui'
import { filterObservations, type ObsFilter } from '@/domain/data-filter'
import { useFleetStore } from '@/stores/fleet-store'
import { useDataStore } from '@/stores/data-store'
import { AddToDatasetDialog } from './dialogs'
import { ObservationDetail } from './observation-detail'

const RANGES = [{ v: 0, l: '전체 기간' }, { v: 5 * 60_000, l: '최근 5분' }, { v: 3600_000, l: '최근 1시간' }, { v: 86_400_000, l: '최근 24시간' }]

export function ObservationsTab() {
  const { observations, annotations } = useDataStore()
  const machines = useFleetStore((s) => s.machines)
  const [f, setF] = useState<ObsFilter>({})
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [dialog, setDialog] = useState(false)
  const nameOf = (id: string) => machines.find((m) => m.id === id)?.name ?? '(삭제된 Machine)'
  const labeled = useMemo(() => new Set(annotations.map((a) => a.observationId)), [annotations])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => filterObservations(observations, f, Date.now(), labeled), [observations, f, labeled])
  const sources = [...new Set(observations.filter((o) => !f.machineId || o.machineId === f.machineId).map((o) => o.source))].sort()
  const current = open ? observations.find((o) => o.id === open) : undefined
  const sel1 = (k: keyof ObsFilter, v: unknown) => setF({ ...f, [k]: v || undefined })
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const selectedImages = rows.filter((o) => sel.has(o.id) && o.kind === 'image')

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2" role="search" aria-label="Observation 필터">
          <select aria-label="Machine 필터" className="input !w-auto" value={f.machineId ?? ''} onChange={(e) => setF({ ...f, machineId: e.target.value || undefined, source: undefined })}>
            <option value="">모든 Machine</option>{machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select aria-label="Component 필터" className="input !w-auto" value={f.source ?? ''} onChange={(e) => sel1('source', e.target.value)}>
            <option value="">모든 Component</option>{sources.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="종류 필터" className="input !w-auto" value={f.kind ?? ''} onChange={(e) => sel1('kind', e.target.value)}>
            <option value="">이미지+센서</option><option value="image">이미지</option><option value="reading">센서 값</option>
          </select>
          <select aria-label="기간 필터" className="input !w-auto" value={f.withinMs ?? 0} onChange={(e) => sel1('withinMs', Number(e.target.value))}>
            {RANGES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
          </select>
          <select aria-label="라벨 필터" className="input !w-auto" value={f.labeled ?? ''} onChange={(e) => sel1('labeled', e.target.value)}>
            <option value="">라벨 무관</option><option value="yes">라벨 있음</option><option value="no">라벨 없음</option>
          </select>
          <input aria-label="태그 필터" className="input !w-36" placeholder="태그 검색" value={f.tag ?? ''} onChange={(e) => sel1('tag', e.target.value)} />
          <span className="ml-auto text-xs text-muted" aria-live="polite">{rows.length} / {observations.length}</span>
          <button className="btn btn-primary" disabled={selectedImages.length === 0} onClick={() => setDialog(true)}><ImagePlus size={14} />Dataset에 추가 ({selectedImages.length})</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {observations.length === 0 ? <EmptyState title="아직 수집된 데이터가 없습니다" hint="Machine을 Online으로 바꾸고 Control 탭에서 카메라 GetImage 또는 센서 GetReadings를 실행하면 Observation이 쌓입니다." /> :
           rows.length === 0 ? <EmptyState title="조건에 맞는 데이터가 없습니다" hint="필터를 바꿔 보세요." /> : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3" aria-label="Observation 갤러리">
              {rows.map((o) => (
                <li key={o.id} className={clsx('overflow-hidden rounded border bg-panel', open === o.id ? 'border-accent ring-1 ring-accent' : 'border-line')}>
                  <div className="relative">
                    {o.kind === 'image'
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <button className="block w-full" onClick={() => setOpen(o.id)} aria-label={`${o.source} 이미지 열기`}><img src={String(o.value.dataUrl)} alt="" className="block aspect-[4/3] w-full object-cover" /></button>
                      : <button className="block aspect-[4/3] w-full bg-bg p-2 text-left font-mono text-[11px] text-muted" onClick={() => setOpen(o.id)} aria-label={`${o.source} 센서 값 열기`}>{Object.entries(o.value).slice(0, 3).map(([k, v]) => <div key={k}>{k}: {String(v)}</div>)}</button>}
                    {o.kind === 'image' && <input type="checkbox" aria-label="선택" checked={sel.has(o.id)} onChange={() => toggle(o.id)} className="absolute left-1.5 top-1.5 h-4 w-4" />}
                    {labeled.has(o.id) && <span className="absolute right-1.5 top-1.5 rounded bg-green-600 px-1 text-[10px] text-white">labeled</span>}
                  </div>
                  <div className="space-y-0.5 p-1.5 text-xs"><div className="flex justify-between"><b>{o.source}</b><MockBadge /></div>
                    <div className="truncate text-muted">{nameOf(o.machineId)} · {new Date(o.capturedAt).toLocaleTimeString()}</div>
                    {o.tags.length > 0 && <div className="truncate text-accent">#{o.tags.join(' #')}</div>}</div>
                </li>
              ))}
            </ul>)}
        </div>
      </div>
      {current && <ObservationDetail key={current.id} obs={current} machineName={nameOf(current.machineId)} onClose={() => setOpen(null)} />}
      {dialog && <AddToDatasetDialog ids={selectedImages.map((o) => o.id)} onClose={() => setDialog(false)} onDone={() => setSel(new Set())} />}
    </div>
  )
}
