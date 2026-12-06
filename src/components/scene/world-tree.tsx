'use client'
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Box, Globe, Plus } from 'lucide-react'
import { WORLD, buildFrameGraph } from '@/domain/graphs/frame'
import { typeOfApi, type MachineConfig } from '@/domain/models/config'
import { findResource } from '@/domain/models/config-ops'
import { validateFrames } from '@/domain/validation/config'
import { semanticsOf, subsystemTree, type SubsystemNode } from '@/domain/graphs/semantic'

/** World Panel: Frame Graph(공간 부모-자식)를 트리로 보여 준다. Dependency Graph(Configure)와 다른 구조임에 주의. */
export function WorldTree({ config, selected, onSelect, editable, onAddFrame }: {
  config: MachineConfig; selected: string | null; onSelect: (n: string) => void; editable: boolean; onAddFrame: (n: string) => void
}) {
  const [by, setBy] = useState<'frame' | 'subsystem'>('frame')
  const g = useMemo(() => buildFrameGraph(config), [config])
  const hasGroups = semanticsOf(config).groups.length > 0
  const sub = useMemo(() => subsystemTree(config), [config])
  const bad = useMemo(() => new Set(validateFrames(config).filter((i) => i.severity === 'error').map((i) => i.resource)), [config])
  const kids = (p: string) => g.nodes.filter((n) => n.parent === p)
  // world에서 도달 가능한 노드(순환·고아 구분). 렌더 순서에 의존하지 않도록 미리 계산한다.
  const reachable = useMemo(() => {
    const seen = new Set<string>(); const q = [WORLD]
    while (q.length) { const p = q.shift()!; for (const c of g.nodes) if (c.parent === p && !seen.has(c.name)) { seen.add(c.name); q.push(c.name) } }
    return seen
  }, [g])

  const Row = ({ name, depth }: { name: string; depth: number }) => {
    const r = findResource(config, name)
    return (
      <>
        <button onClick={() => onSelect(name)} aria-current={selected === name} style={{ paddingLeft: 8 + depth * 14 }}
          className={clsx('flex w-full items-center gap-1.5 py-1 pr-2 text-left text-sm hover:bg-bg', selected === name && 'bg-accent-soft text-accent')}>
          <Box size={13} className="shrink-0 text-muted" />
          <span className="truncate">{name}</span>
          <span className="ml-auto text-[10px] uppercase text-muted">{r ? typeOfApi(r.api) : ''}</span>
          {bad.has(name) && <span title="Frame 오류" className="text-err">!</span>}
        </button>
        {kids(name).map((c) => <Row key={c.name} name={c.name} depth={depth + 1} />)}
      </>
    )
  }
  const orphans = g.nodes.filter((n) => !reachable.has(n.name))
  const SubRow = ({ node, depth }: { node: SubsystemNode; depth: number }) => (
    <>
      {node.kind === 'group'
        ? <div style={{ paddingLeft: 8 + depth * 14 }} className="py-1 pr-2 text-sm font-semibold text-accent">{node.name}</div>
        : <button onClick={() => onSelect(node.name)} aria-current={selected === node.name} style={{ paddingLeft: 8 + depth * 14 }}
            className={clsx('flex w-full items-center gap-1.5 py-1 pr-2 text-left text-sm hover:bg-bg', selected === node.name && 'bg-accent-soft text-accent')}><Box size={13} className="shrink-0 text-muted" /><span className="truncate">{node.name}</span></button>}
      {node.children.map((c) => <SubRow key={c.name} node={c} depth={depth + 1} />)}
    </>
  )

  return (
    <div className="py-2" aria-label="World 패널">
      <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted"><Globe size={13} />World
        {hasGroups && <span className="ml-auto flex gap-0.5 normal-case" role="group" aria-label="트리 보기 기준">
          {([['frame', '공간'], ['subsystem', '하위 시스템']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={by === k} onClick={() => setBy(k)} className={clsx('rounded border px-1.5 py-0.5 text-[10px]', by === k ? 'border-accent bg-accent-soft text-accent' : 'border-line')}>{l}</button>))}
        </span>}
      </div>
      {by === 'subsystem' && hasGroups ? (
        <>
          {sub.roots.map((n) => <SubRow key={n.name} node={n} depth={1} />)}
          {sub.ungrouped.length > 0 && <div className="mt-2 border-t border-line pt-2"><div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">그룹 없음</div>
            {sub.ungrouped.map((n) => <button key={n} onClick={() => onSelect(n)} className={clsx('block w-full px-3 py-1 text-left text-sm hover:bg-bg', selected === n && 'bg-accent-soft text-accent')}>{n}</button>)}</div>}
        </>
      ) : kids(WORLD).map((c) => <Row key={c.name} name={c.name} depth={1} />)}
      {g.nodes.length === 0 && <p className="px-3 py-2 text-xs text-muted">frame이 있는 리소스가 없습니다.</p>}
      {by === 'frame' && orphans.length > 0 && <div className="mt-2 border-t border-line pt-2">
        <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-err">World에 연결되지 않음</div>
        {orphans.map((c) => <button key={c.name} onClick={() => onSelect(c.name)} className="block w-full px-3 py-1 text-left text-sm text-err hover:bg-bg">{c.name} → {c.parent}</button>)}
      </div>}
      <div className="mt-3 border-t border-line pt-2">
        <div className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Frameless components</div>
        {g.frameless.length === 0 && <p className="px-3 py-1 text-xs text-muted">없음</p>}
        {g.frameless.map((n) => (
          <div key={n} className="flex items-center gap-1 px-2 py-1 text-sm">
            <button className="min-w-0 flex-1 truncate text-left text-muted hover:text-ink" onClick={() => onSelect(n)}>{n}</button>
            {editable && <button className="btn !px-1.5 !py-0.5 text-xs" aria-label={`${n}에 frame 추가`} onClick={() => onAddFrame(n)}><Plus size={12} />frame</button>}
          </div>
        ))}
      </div>
    </div>
  )
}
