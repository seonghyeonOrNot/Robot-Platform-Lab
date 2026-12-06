'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { useDataStore } from '@/stores/data-store'
import { useFleetStore } from '@/stores/fleet-store'
import { DatasetsTab } from './datasets-tab'
import { ObservationsTab } from './observations-tab'
import { TrainingTab } from './training-tab'

const TABS = [{ id: 'observations', label: 'Observations' }, { id: 'datasets', label: 'Datasets' }, { id: 'training', label: 'Training' }] as const

/** Data: 수집된 Observation → Dataset(라벨) → Mock Training. 파이프라인 순서대로 탭을 배치했다. */
export function DataView() {
  const tab = useSearchParams().get('tab') ?? 'observations'
  const { init, ready, jobs } = useDataStore()
  const fleetInit = useFleetStore((s) => s.init)
  useEffect(() => { void fleetInit(); void init() }, [init, fleetInit])
  const running = jobs.filter((j) => j.status === 'pending' || j.status === 'running').length
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line bg-bg px-4 pt-2" role="tablist" aria-label="Data 보기">
        {TABS.map((t) => (
          <Link key={t.id} replace role="tab" aria-selected={tab === t.id} href={`/data?tab=${t.id}`}
            className={clsx('rounded-t border border-b-0 px-3 py-1.5 text-sm font-medium', tab === t.id ? 'border-line bg-panel text-accent' : 'border-transparent text-muted hover:text-ink')}>
            {t.label}{t.id === 'training' && running > 0 && <span className="ml-1.5 rounded-full bg-blue-100 px-1.5 text-xs text-blue-800">{running}</span>}</Link>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {!ready ? <div className="p-6 text-muted" role="status">불러오는 중…</div>
          : tab === 'datasets' ? <DatasetsTab /> : tab === 'training' ? <div className="h-full overflow-y-auto"><TrainingTab /></div> : <ObservationsTab />}
      </div>
    </div>
  )
}
