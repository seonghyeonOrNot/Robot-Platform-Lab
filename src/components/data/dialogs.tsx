'use client'
import { useState } from 'react'
import { Dialog, Field } from '@/components/common/ui'
import type { DatasetKind } from '@/domain/models/data'
import { useDataStore } from '@/stores/data-store'
import { useUiStore } from '@/stores/ui-store'

export function AddToDatasetDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { datasets, createDataset, addToDataset } = useDataStore()
  const toast = useUiStore((s) => s.toast)
  const [target, setTarget] = useState(datasets[0]?.id ?? '__new')
  const [name, setName] = useState(''); const [kind, setKind] = useState<DatasetKind>('classification')
  const creating = target === '__new'
  return (
    <Dialog title="Dataset에 추가" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" onClick={async () => {
        let id = target
        if (creating) { const d = await createDataset(name, kind); if (!d) return; id = d.id }
        const r = await addToDataset(id, ids)
        if (r) { toast('success', `${r.added}장 추가${r.skipped ? `, ${r.skipped}장 건너뜀(이미 있음)` : ''}`); onDone(); onClose() }
      }}>추가</button></>}>
      <p className="text-sm text-muted">선택한 이미지 {ids.length}장을 Dataset에 추가합니다. Dataset은 이미지를 복사하지 않고 참조합니다.</p>
      <Field label="Dataset">
        <select className="input" aria-label="대상 Dataset" value={target} onChange={(e) => setTarget(e.target.value)}>
          {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.kind})</option>)}<option value="__new">+ 새 Dataset…</option>
        </select>
      </Field>
      {creating && <>
        <Field label="새 Dataset 이름"><input className="input" aria-label="새 Dataset 이름" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="종류"><select className="input" aria-label="Dataset 종류" value={kind} onChange={(e) => setKind(e.target.value as DatasetKind)}>
          <option value="classification">classification (이미지 전체 분류)</option><option value="detection">detection (bounding box)</option></select></Field>
      </>}
    </Dialog>
  )
}

export function TrainDialog({ datasetId, defaultName, onClose }: { datasetId: string; defaultName: string; onClose: () => void }) {
  const { train } = useDataStore()
  const [name, setName] = useState(defaultName); const [fail, setFail] = useState(false)
  return (
    <Dialog title="학습 시작 (Mock)" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" onClick={async () => { if (await train(datasetId, name, fail)) onClose() }}>학습 시작</button></>}>
      <p className="text-sm text-muted">실제 학습은 하지 않습니다. 시간이 지나면 가상 지표와 함께 Registry에 모델이 등록됩니다.</p>
      <Field label="모델 이름"><input className="input" aria-label="모델 이름" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fail} onChange={(e) => setFail(e.target.checked)} />오류 주입 (학습 중간에 실패시키기)</label>
    </Dialog>
  )
}

export function NewDatasetDialog({ onClose }: { onClose: () => void }) {
  const { createDataset } = useDataStore()
  const [name, setName] = useState(''); const [kind, setKind] = useState<DatasetKind>('classification')
  return (
    <Dialog title="새 Dataset" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" onClick={async () => { if (await createDataset(name, kind)) onClose() }}>만들기</button></>}>
      <Field label="이름"><input className="input" aria-label="Dataset 이름" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="종류"><select className="input" aria-label="종류" value={kind} onChange={(e) => setKind(e.target.value as DatasetKind)}>
        <option value="classification">classification</option><option value="detection">detection</option></select></Field>
    </Dialog>
  )
}
