'use client'
import Link from 'next/link'
import clsx from 'clsx'
import { MockBadge, EmptyState } from '@/components/common/ui'
import type { JobStatus, TrainingJob } from '@/domain/models/data'
import { useDataStore } from '@/stores/data-store'

const BADGE: Record<JobStatus, string> = { pending: 'bg-gray-200 text-gray-700', running: 'bg-blue-100 text-blue-800', completed: 'bg-green-100 text-green-800', failed: 'bg-red-100 text-red-800' }
const LABEL: Record<JobStatus, string> = { pending: 'Pending', running: 'Running', completed: 'Completed', failed: 'Failed' }

function Metrics({ j }: { j: TrainingJob }) {
  const m = j.metrics
  if (!m) return <span className="text-muted">—</span>
  return <span className="font-mono text-xs">{m.accuracy !== undefined ? `accuracy ${m.accuracy}` : `mAP ${m.map}`} · loss {m.finalLoss} · {m.epochs} epochs <MockBadge /></span>
}

export function TrainingTab() {
  const jobs = useDataStore((s) => s.jobs)
  if (jobs.length === 0) return <EmptyState title="학습 작업이 없습니다" hint="Datasets 탭에서 라벨이 충분한 Dataset을 골라 '모델 학습 (Mock)'을 실행하세요." />
  return (
    <div className="p-4">
      <div className="mb-2 flex items-center gap-2 text-xs text-muted"><MockBadge>Mock Training</MockBadge>실제 학습을 하지 않으며 모든 지표는 가상입니다.</div>
      <table className="w-full text-sm" aria-label="학습 작업">
        <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-1">모델</th><th>Dataset</th><th>상태</th><th className="w-44">진행</th><th>지표</th><th /></tr></thead>
        <tbody>{jobs.map((j) => (
          <tr key={j.id} className="border-t border-line align-top">
            <td className="py-2"><b>{j.modelName}</b> <span className="text-xs text-muted">v{j.version}</span></td>
            <td>{j.datasetName}<div className="text-xs text-muted">{j.snapshot.images}장 · {j.kind}</div></td>
            <td><span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', BADGE[j.status])} data-testid="job-status">{LABEL[j.status]}</span>{j.error && <div className="mt-1 max-w-xs text-xs text-err">{j.error}</div>}</td>
            <td><div className="h-1.5 overflow-hidden rounded bg-bg" role="progressbar" aria-valuenow={Math.round(j.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className={clsx('h-full', j.status === 'failed' ? 'bg-red-500' : 'bg-accent')} style={{ width: `${j.progress * 100}%` }} /></div><div className="mt-0.5 text-xs text-muted">{Math.round(j.progress * 100)}%</div></td>
            <td><Metrics j={j} /></td>
            <td>{j.modelId && <Link className="text-accent underline" href={`/registry?item=model:${j.modelName}`}>Registry</Link>}</td>
          </tr>))}</tbody>
      </table>
    </div>
  )
}
