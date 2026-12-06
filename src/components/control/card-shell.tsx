'use client'
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Zap } from 'lucide-react'
import type { ResourceConfig } from '@/domain/models/config'
import { typeOfApi } from '@/domain/models/config'
import type { RuntimeState } from '@/domain/models/runtime'
import { useRuntimeStore } from '@/stores/runtime-store'

export interface CardProps { machineId: string; resource: ResourceConfig; state: RuntimeState | undefined; disabled: boolean }

const STATUS = {
  ready: 'bg-green-100 text-green-800', error: 'bg-red-100 text-red-800', unavailable: 'bg-amber-100 text-amber-800', pending: 'bg-gray-200 text-gray-700',
} as const

/** 모든 리소스 카드의 공통 틀: 이름/유형/상태, Mock 오류 주입, 오류 메시지. */
export function CardShell({ machineId, resource, state, disabled, children }: CardProps & { children: ReactNode }) {
  const setFault = useRuntimeStore((s) => s.setFault)
  const status = state?.status ?? 'pending'
  const blocked = disabled || status !== 'ready'
  return (
    <section className="card flex flex-col" aria-label={`${resource.name} 제어 카드`}>
      <header className="flex items-center gap-2 border-b border-line px-4 py-2">
        <div className="min-w-0 flex-1"><div className="truncate font-semibold">{resource.name}</div><div className="text-[11px] uppercase tracking-wide text-muted">{typeOfApi(resource.api)}</div></div>
        <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[status])}>{status === 'pending' ? 'not running' : status}</span>
        <button className="btn !px-1.5 !py-1" title="Mock 오류 주입/해제 (의존 리소스까지 영향)" aria-label={`${resource.name} 오류 주입`} aria-pressed={status === 'error'} disabled={disabled || !state}
          onClick={() => setFault(machineId, resource.name, status !== 'error')}><Zap size={13} /></button>
      </header>
      {state?.error && <div className="border-b border-line bg-red-50 px-4 py-1.5 text-xs text-err">{state.error}</div>}
      <div className={clsx('space-y-3 p-4', blocked && 'pointer-events-none opacity-50')} aria-disabled={blocked}>{children}</div>
    </section>
  )
}

export const Readout = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded bg-bg p-2 font-mono text-xs">
    {items.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}
  </dl>
)

export function useRun(machineId: string, resource: string) {
  const exec = useRuntimeStore((s) => s.execute)
  return (method: string, args: Record<string, unknown> = {}) => exec(machineId, resource, method, args)
}
