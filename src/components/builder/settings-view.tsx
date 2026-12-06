'use client'
import { buildDependencyGraph, topoOrder } from '@/domain/graphs/dependency'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { useConfigStore } from '@/stores/config-store'

export function SettingsView({ machine, part }: { machine: Machine; part?: MachinePart }) {
  const { session, version, revisions } = useConfigStore()
  const d = session!.draft
  const order = topoOrder(buildDependencyGraph(d))
  const row = (k: string, v: React.ReactNode) => <div className="flex border-t border-line py-2 first:border-0"><dt className="w-44 text-muted">{k}</dt><dd className="font-mono text-xs">{v}</dd></div>
  return (
    <div className="max-w-2xl space-y-6 p-6">
      <section className="card p-4"><h2 className="mb-2 font-semibold">Machine</h2>
        <dl>{row('Machine ID', machine.id)}{row('Part (main)', part ? `${part.name} (${part.id})` : '-')}{row('Status', machine.status)}{row('Config version', `v${version} · ${revisions.length} revisions`)}
          {row('Resources', `${d.components.length} components, ${d.services.length} services, ${d.modules.length} modules`)}</dl></section>
      <section className="card p-4"><h2 className="mb-1 font-semibold">초기화 순서</h2>
        <p className="mb-2 text-xs text-muted">Dependency Graph를 위상 정렬한 결과: 앞의 리소스가 준비되어야 뒤의 리소스가 시작됩니다. (Mock Runtime이 Phase 3에서 이 순서를 사용합니다)</p>
        {order === null ? <p className="text-err">의존성 순환이 있어 순서를 계산할 수 없습니다.</p>
          : order.length === 0 ? <p className="text-muted">리소스 없음</p>
          : <ol className="list-decimal pl-5 font-mono text-xs">{order.map((n) => <li key={n}>{n}</li>)}</ol>}
      </section>
    </div>
  )
}
