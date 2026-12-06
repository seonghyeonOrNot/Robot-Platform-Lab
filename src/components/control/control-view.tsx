'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { WifiOff } from 'lucide-react'
import { MockBadge, EmptyState } from '@/components/common/ui'
import { typeOfApi } from '@/domain/models/config'
import type { CommandRecord } from '@/domain/models/runtime'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { useExpanded, useConfigStore, selectDirty } from '@/stores/config-store'
import { useFleetStore } from '@/stores/fleet-store'
import { useRuntimeStore } from '@/stores/runtime-store'
import { CARD_REGISTRY } from './cards'
import { CodeSandbox } from './code-sandbox'
import { ActionsPanel } from './actions-panel'
import { ControlScenePanel } from './scene-panel'

const NO_COMMANDS: CommandRecord[] = [] // 셀렉터는 안정적인 참조를 반환해야 한다(매번 [] 생성 시 무한 렌더)

export function ControlView({ machine, part }: { machine: Machine; part: MachinePart | undefined }) {
  const tab = useSearchParams().get('tab') ?? 'resources'
  const { load, session } = useConfigStore()
  const dirty = useConfigStore(selectDirty)
  const states = useRuntimeStore((s) => s.states[machine.id])
  const commands = useRuntimeStore((s) => s.commands[machine.id] ?? NO_COMMANDS)
  const sync = useRuntimeStore((s) => s.sync)
  const setStatus = useFleetStore((s) => s.setStatus)
  const online = machine.status === 'online'
  const expanded = useExpanded(session?.saved)
  const [focused, setFocused] = useState<string | null>(null)

  useEffect(() => { if (part) void load(part.id) }, [part, load])
  useEffect(() => { if (online) void sync(machine.id) }, [online, machine.id, sync])

  if (!session) return <div className="p-6 text-muted" role="status">불러오는 중…</div>
  // Control은 "실행 중인(저장된) 설정"을 보여준다. Builder의 저장 전 draft는 반영되지 않는다.
  const comps = expanded.config.components
  const cards = comps.filter((c) => CARD_REGISTRY[typeOfApi(c.api)])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line bg-bg px-4 pt-2" role="tablist">
        {[['resources', 'Resources'], ['actions', 'Actions'], ['sandbox', 'Code sandbox']].map(([id, label]) => (
          <Link key={id} replace role="tab" aria-selected={tab === id} href={`/machines/${machine.id}/control?tab=${id}`}
            className={clsx('rounded-t border border-b-0 px-3 py-1.5 text-sm font-medium', tab === id ? 'border-line bg-panel text-accent' : 'border-transparent text-muted hover:text-ink')}>{label}</Link>
        ))}
        <span className="ml-auto pb-1.5"><MockBadge>Mock runtime</MockBadge></span>
      </div>
      {!online && (
        <div className="flex items-center gap-3 border-b border-line bg-amber-50 px-4 py-2 text-sm text-amber-900" role="status">
          <WifiOff size={15} />Machine이 {machine.status === 'offline' ? 'Offline' : 'Awaiting setup'} 상태라 제어할 수 없습니다.
          <button className="btn ml-auto" onClick={() => setStatus(machine.id, 'online')}>Go online (mock)</button>
        </div>
      )}
      {dirty && <div className="border-b border-line bg-blue-50 px-4 py-1.5 text-xs text-blue-900">Configure에 저장하지 않은 변경이 있습니다. Control에는 <b>저장된 설정</b>만 반영됩니다.</div>}
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'actions' ? <ActionsPanel machineId={machine.id} config={expanded.config} disabled={!online} /> : tab === 'sandbox' ? <CodeSandbox machineId={machine.id} resources={cards} disabled={!online} /> : cards.length === 0 ? (
          <EmptyState title="제어할 컴포넌트가 없습니다" hint="Configure에서 컴포넌트를 추가하고 Save하면 여기에 제어 카드가 자동으로 생성됩니다."
            action={<Link className="btn btn-primary" href={`/machines/${machine.id}/configure`}>Configure로 이동</Link>} />
        ) : (
          <div className="flex items-start">
          <div className="min-w-0 flex-1 p-5">
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
              {cards.map((c) => { const Card = CARD_REGISTRY[typeOfApi(c.api)]!; return (
                <div key={c.name} onPointerDownCapture={() => setFocused(c.name)} onFocusCapture={() => setFocused(c.name)}
                  className={clsx('rounded-lg', focused === c.name && 'ring-2 ring-accent')}>
                  <Card machineId={machine.id} resource={c} state={states?.[c.name]} disabled={!online} /></div>) })}
            </div>
            {comps.length > cards.length && <p className="mt-3 text-xs text-muted">제어 카드가 없는 유형 {comps.length - cards.length}개는 표시하지 않았습니다.</p>}
            <section className="card mt-6" aria-label="최근 명령">
              <h2 className="border-b border-line px-4 py-2 text-sm font-semibold">최근 명령</h2>
              {commands.length === 0 ? <p className="p-4 text-xs text-muted">아직 보낸 명령이 없습니다.</p> : (
                <ul className="divide-y divide-line text-xs">{commands.slice(0, 8).map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-1.5">
                    <span className="font-mono text-muted">{new Date(c.issuedAt).toLocaleTimeString()}</span>
                    <b>{c.resource}</b><span>{c.method}</span><span className="truncate font-mono text-muted">{JSON.stringify(c.args)}</span>
                    <span className={clsx('ml-auto', c.status === 'failed' ? 'text-err' : 'text-ok')}>{c.status}</span>
                  </li>))}</ul>
              )}
            </section>
          </div>
          <ControlScenePanel partId={part?.id} config={expanded.config} states={states} focused={focused} onFocus={setFocused} />
          </div>
        )}
      </div>
    </div>
  )
}
