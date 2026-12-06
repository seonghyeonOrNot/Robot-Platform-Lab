'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { ResizablePanels } from '@/components/layout/resizable-panels'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { useConfigStore } from '@/stores/config-store'
import { DependencyGraph } from './dependency-graph'
import { DetailsPanel } from './details-panel'
import { HistoryView } from './history-view'
import { JsonEditor } from './json-editor'
import { ResourceList } from './resource-list'
import { SemanticsView } from './semantics-view'
import { CapabilitiesView } from './capabilities-view'
import { SettingsView } from './settings-view'
import { UnsavedBar } from './unsaved-bar'
import { ValidationPanel } from './validation-panel'

const VIEWS = [{ id: 'builder', label: 'Builder' }, { id: 'json', label: 'JSON' }, { id: 'semantics', label: 'Semantics' }, { id: 'capabilities', label: 'Capabilities' }, { id: 'history', label: 'History' }, { id: 'settings', label: 'Settings' }] as const

export function ConfigureView({ machine, part }: { machine: Machine; part: MachinePart | undefined }) {
  const view = useSearchParams().get('view') ?? 'builder'
  const { load, session, loading } = useConfigStore()
  useEffect(() => { if (part) void load(part.id) }, [part, load])
  if (!part) return <div className="p-6 text-muted">이 Machine에 Part가 없습니다.</div>
  if (loading || !session) return <div className="p-6 text-muted" role="status">설정 불러오는 중…</div>
  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-1 border-b border-line bg-bg px-4 pt-2" role="tablist" aria-label="Configure 보기">
        {VIEWS.map((v) => (
          <Link key={v.id} replace role="tab" aria-selected={view === v.id} href={`/machines/${machine.id}/configure?view=${v.id}`}
            className={clsx('rounded-t border border-b-0 px-3 py-1.5 text-sm font-medium', view === v.id ? 'border-line bg-panel text-accent' : 'border-transparent text-muted hover:text-ink')}>{v.label}</Link>
        ))}
      </div>
      {(view === 'builder' || view === 'json' || view === 'semantics' || view === 'capabilities') && <UnsavedBar source={view === 'json' ? 'json' : 'builder'} />}
      <div className="flex min-h-0 flex-1 flex-col">
        {view === 'builder' && (
          <ResizablePanels storageKey="cfg" left={<ResourceList />} right={<DetailsPanel />}>
            <div className="flex h-full flex-col">
              <div className="relative min-h-0 flex-1"><DependencyGraph /></div>
              <div className="border-t border-line bg-panel"><ValidationPanel /></div>
            </div>
          </ResizablePanels>
        )}
        {view === 'json' && <JsonEditor machineName={machine.name} />}
        {view === 'semantics' && <SemanticsView />}
        {view === 'capabilities' && <CapabilitiesView machineId={machine.id} online={machine.status === 'online'} />}
        {view === 'history' && <HistoryView />}
        {view === 'settings' && <SettingsView machine={machine} part={part} />}
      </div>
    </div>
  )
}
