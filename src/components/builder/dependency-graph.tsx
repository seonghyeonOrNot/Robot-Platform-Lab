'use client'
import { useMemo } from 'react'
import { Background, Controls, MarkerType, Position, ReactFlow, type Connection, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { buildDependencyGraph, findCycle, layers } from '@/domain/graphs/dependency'
import { setDependsOn, findResource } from '@/domain/models/config-ops'
import { typeOfApi } from '@/domain/models/config'
import { useConfigStore, useExpanded, useValidation } from '@/stores/config-store'

const X = 230, Y = 84

/** ② Dependency Graph 시각화. 화살표 = "먼저 준비되어야 함 → 그것에 의존함". Frame 부모-자식 관계가 아니다. */
export function DependencyGraph() {
  const { session, selected, select, edit } = useConfigStore()
  const draft = session!.draft
  const ex = useExpanded(draft)
  const issues = useValidation(draft)

  const { nodes, edges } = useMemo(() => {
    const g = buildDependencyGraph(ex.config)
    const depth = layers(g)
    const row = new Map<number, number>()
    const bad = new Set(issues.filter((i) => i.severity === 'error').map((i) => i.resource))
    const cyc = findCycle(g)
    const cycEdges = new Set<string>()
    if (cyc) for (let i = 0; i < cyc.length - 1; i++) cycEdges.add(`${cyc[i]}>${cyc[i + 1]}`)
    const all = [...ex.config.components, ...ex.config.services]
    const nodes: Node[] = all.map((r) => {
      const d = depth.get(r.name) ?? 0
      const y = row.get(d) ?? 0; row.set(d, y + 1)
      return {
        id: r.name, position: { x: d * X, y: y * Y },
        data: { label: <div><div className="font-medium">{r.name || '(이름 없음)'}</div><div className="text-[11px] opacity-70">{typeOfApi(r.api)}{ex.provenance[r.name] ? ` · ${ex.provenance[r.name]!.fragmentName}` : ''}</div></div> },
        selected: r.name === selected,
        className: `!rounded-lg !border !text-xs !text-ink ${bad.has(r.name) ? '!border-red-500 !bg-red-50' : r.name === selected ? '!border-accent !bg-accent-soft' : ex.provenance[r.name] ? '!border-dashed !border-accent !bg-white' : '!border-line !bg-white'}`,
        draggable: false, sourcePosition: Position.Right, targetPosition: Position.Left,
      }
    })
    const names = new Set(g.nodes)
    const edges: Edge[] = g.edges.filter((e) => names.has(e.from) && names.has(e.to)).map((e) => {
      const id = `${e.from}>${e.to}`
      const isCyc = cycEdges.has(id)
      return {
        id, source: e.from, target: e.to, deletable: e.kind === 'depends_on', animated: isCyc,
        label: e.kind === 'attribute' ? `attr: ${e.via}` : undefined,
        style: { stroke: isCyc ? '#dc2626' : '#6366f1', strokeDasharray: e.kind === 'attribute' ? '5 4' : undefined },
        markerEnd: { type: MarkerType.ArrowClosed, color: isCyc ? '#dc2626' : '#6366f1' },
      }
    })
    return { nodes, edges }
  }, [ex, issues, selected])

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return
    const t = findResource(draft, c.target)
    if (!t || (t.depends_on ?? []).includes(c.source)) return
    edit((cfg) => setDependsOn(cfg, c.target!, [...(t.depends_on ?? []), c.source!]))
  }
  const onEdgesDelete = (del: Edge[]) => {
    for (const e of del) {
      const t = findResource(draft, e.target)
      if (t) edit((cfg) => setDependsOn(cfg, e.target, (t.depends_on ?? []).filter((d) => d !== e.source)))
    }
  }

  if (nodes.length === 0) return <div className="flex h-full items-center justify-center text-muted">리소스를 추가하면 의존성 그래프가 표시됩니다.</div>
  return (
    <div className="h-full" aria-label="Dependency Graph">
      <ReactFlow className="light" key={nodes.map((n) => n.id).join('|')} nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        nodesConnectable edgesFocusable deleteKeyCode={['Backspace', 'Delete']}
        onNodeClick={(_, n) => select(n.id)} onPaneClick={() => select(null)}
        onConnect={onConnect} onEdgesDelete={onEdgesDelete} proOptions={{ hideAttribution: true }}>
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="pointer-events-none absolute bottom-2 left-14 rounded bg-white/90 px-2 py-1 text-[11px] text-muted shadow">
        실선: depends_on · 점선: attribute 참조 · 핸들을 드래그해 의존성 연결 · 선택 후 Delete로 제거
      </div>
    </div>
  )
}
