'use client'
import { useState } from 'react'
import clsx from 'clsx'
import Link from 'next/link'
import { Plus, Trash2, Rocket } from 'lucide-react'
import { dataService } from '@/application/container'
import { EmptyState } from '@/components/common/ui'
import { ConfirmDialog } from '@/components/fleet/dialogs'
import { MIN_CLASSES, MIN_IMAGES, trainabilityError } from '@/domain/models/data'
import type { Observation } from '@/domain/models/runtime'
import { statsOf, useDataStore } from '@/stores/data-store'
import { NewDatasetDialog, TrainDialog } from './dialogs'
import { useEffect } from 'react'

export function DatasetsTab() {
  const { datasets, stats, annotations, observations, removeFromDataset, deleteDataset, jobs } = useDataStore()
  const [selId, setSelId] = useState<string | null>(null)
  const [dlg, setDlg] = useState<'new' | 'train' | 'delete' | null>(null)
  const [items, setItems] = useState<Observation[]>([])
  const ds = datasets.find((d) => d.id === selId) ?? datasets[0]
  const st = ds ? statsOf(stats, ds.id) : null
  // items는 stats/observations가 바뀔 때 다시 읽는다 (서비스가 사라진 원본을 정리해 준다)
  useEffect(() => { let on = true; if (ds) void dataService.items(ds.id).then((r) => on && setItems(r.map((x) => x.observation))); else setItems([]); return () => { on = false } }, [ds, stats, observations])
  const why = ds && st ? trainabilityError(ds.kind, st.images, st.labels, st.boxes) : null
  const active = ds ? jobs.some((j) => j.datasetId === ds.id && (j.status === 'pending' || j.status === 'running')) : false

  return (
    <div className="grid h-full grid-cols-[260px_1fr]">
      <div className="overflow-y-auto border-r border-line bg-panel">
        <div className="flex items-center justify-between border-b border-line px-3 py-2"><span className="text-xs font-semibold uppercase tracking-wide text-muted">Datasets</span>
          <button className="btn !px-2 !py-1" onClick={() => setDlg('new')}><Plus size={13} />새 Dataset</button></div>
        <ul aria-label="Dataset 목록">{datasets.map((d) => (
          <li key={d.id}><button onClick={() => setSelId(d.id)} className={clsx('flex w-full flex-col px-3 py-2 text-left hover:bg-bg', ds?.id === d.id && 'bg-accent-soft')}>
            <span className="font-medium">{d.name}</span><span className="text-xs text-muted">{d.kind} · {statsOf(stats, d.id).images}장</span></button></li>
        ))}</ul>
        {datasets.length === 0 && <p className="p-3 text-xs text-muted">Dataset이 없습니다. Observations에서 이미지를 선택해 만드세요.</p>}
      </div>
      <div className="overflow-y-auto p-4">
        {!ds || !st ? <EmptyState title="Dataset을 선택하세요" /> : (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div><h2 className="text-base font-semibold">{ds.name}</h2><div className="text-xs text-muted">{ds.kind} · 생성 {new Date(ds.createdAt).toLocaleString()}</div></div>
              <div className="ml-auto flex gap-2">
                <button className="btn btn-primary" disabled={!!why || active} title={why ?? (active ? '진행 중인 학습이 있습니다' : '')} onClick={() => setDlg('train')}><Rocket size={14} />모델 학습 (Mock)</button>
                <button className="btn btn-danger" aria-label="Dataset 삭제" onClick={() => setDlg('delete')}><Trash2 size={14} /></button>
              </div>
            </div>
            <dl className="grid grid-cols-4 gap-3 text-sm" aria-label="Dataset 통계">
              {[['이미지', st.images], ['라벨 종류', st.labels.length], ['bbox', st.boxes], ['라벨 없음', st.unlabeled]].map(([k, v]) => (
                <div key={String(k)} className="card p-3"><dt className="text-xs text-muted">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>))}
            </dl>
            <p className={clsx('text-xs', why ? 'text-amber-700' : 'text-green-700')} role="status">{why ?? `학습 가능합니다. 라벨: ${st.labels.join(', ')}`} <span className="text-muted">(기준: 이미지 ≥{MIN_IMAGES}장{ds.kind === 'classification' ? `, 라벨 ≥${MIN_CLASSES}종` : ', bbox ≥1'})</span></p>
            {items.length === 0 ? <EmptyState title="이미지가 없습니다" hint="Data > Observations에서 이미지를 선택해 추가하세요." /> : (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3" aria-label="Dataset 이미지">
                {items.map((o) => {
                  const mine = annotations.filter((a) => a.observationId === o.id && (ds.kind === 'detection' ? a.type === 'bbox' : a.type === 'classification'))
                  return (
                    <li key={o.id} className="overflow-hidden rounded border border-line bg-panel">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={String(o.value.dataUrl)} alt="" className="block aspect-[4/3] w-full object-cover" />
                      <div className="flex items-center gap-1 p-1.5 text-xs">
                        <span className={clsx('truncate', mine.length ? 'text-accent' : 'text-err')}>{mine.length ? [...new Set(mine.map((a) => a.label))].join(', ') : '라벨 없음'}</span>
                        <button aria-label="Dataset에서 제외" className="ml-auto text-muted underline" onClick={() => removeFromDataset(ds.id, o.id)}>제외</button></div>
                    </li>)
                })}
              </ul>)}
            <p className="text-xs text-muted">라벨은 <Link className="underline" href="/data?tab=observations">Observations</Link>의 상세 패널에서 달 수 있습니다.</p>
          </div>)}
      </div>
      {dlg === 'new' && <NewDatasetDialog onClose={() => setDlg(null)} />}
      {dlg === 'train' && ds && <TrainDialog datasetId={ds.id} defaultName={`${ds.name}-model`.replace(/[^A-Za-z0-9_-]/g, '-')} onClose={() => setDlg(null)} />}
      {dlg === 'delete' && ds && <ConfirmDialog title="Dataset 삭제" message={`"${ds.name}"을(를) 삭제할까요? 이미지(Observation)와 라벨은 삭제되지 않고, 이미 만든 모델도 유지됩니다.`} onClose={() => setDlg(null)} onConfirm={async () => { await deleteDataset(ds.id); setSelId(null); return true }} />}
    </div>
  )
}
