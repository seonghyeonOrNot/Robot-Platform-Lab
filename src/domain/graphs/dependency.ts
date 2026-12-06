import { attributeRefs } from '../models/catalog'
import type { MachineConfig, ResourceConfig } from '../models/config'

/**
 * ② Dependency Graph — "무엇이 먼저 준비되어야 하는가".
 * 간선 from → to : `from`이 준비된 후에야 `to`가 동작한다.
 * Frame Graph(공간 부모-자식)와는 별개의 자료구조다. 섞지 말 것.
 */
export interface DepEdge { from: string; to: string; kind: 'depends_on' | 'attribute'; via?: string }
export interface DepGraph { nodes: string[]; edges: DepEdge[] }

export const allResources = (c: MachineConfig): ResourceConfig[] => [...c.components, ...c.services]

export function buildDependencyGraph(config: MachineConfig): DepGraph {
  const resources = allResources(config)
  const edges: DepEdge[] = []
  const seen = new Set<string>()
  const add = (e: DepEdge) => { const k = `${e.from}>${e.to}`; if (!seen.has(k)) { seen.add(k); edges.push(e) } }
  for (const r of resources) {
    for (const d of r.depends_on ?? []) add({ from: d, to: r.name, kind: 'depends_on' })
    // 공식 문서: attribute로 다른 컴포넌트를 참조하면 명시적 depends_on 없이도 의존성이 생긴다.
    for (const ref of attributeRefs(r)) add({ from: ref.target, to: r.name, kind: 'attribute', via: ref.field })
  }
  return { nodes: resources.map((r) => r.name), edges }
}

function knownEdges(g: DepGraph) {
  const known = new Set(g.nodes)
  return g.edges.filter((e) => known.has(e.from) && known.has(e.to))
}

/** 순환이 있으면 순환 경로(예: [a,b,a])를, 없으면 null. */
export function findCycle(g: DepGraph): string[] | null {
  const adj = new Map<string, string[]>()
  for (const e of knownEdges(g)) (adj.get(e.from) ?? adj.set(e.from, []).get(e.from)!).push(e.to)
  const state = new Map<string, 1 | 2>()
  const stack: string[] = []
  const dfs = (n: string): string[] | null => {
    state.set(n, 1); stack.push(n)
    for (const m of adj.get(n) ?? []) {
      if (state.get(m) === 1) return [...stack.slice(stack.indexOf(m)), m]
      if (!state.has(m)) { const r = dfs(m); if (r) return r }
    }
    stack.pop(); state.set(n, 2)
    return null
  }
  for (const n of g.nodes) if (!state.has(n)) { const r = dfs(n); if (r) return r }
  return null
}

/** 초기화 순서(준비되어야 하는 것이 먼저). 순환이면 null. */
export function topoOrder(g: DepGraph): string[] | null {
  const indeg = new Map(g.nodes.map((n) => [n, 0]))
  const adj = new Map<string, string[]>()
  for (const e of knownEdges(g)) { indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1); (adj.get(e.from) ?? adj.set(e.from, []).get(e.from)!).push(e.to) }
  const q = g.nodes.filter((n) => indeg.get(n) === 0)
  const out: string[] = []
  while (q.length) {
    const n = q.shift()!
    out.push(n)
    for (const m of adj.get(n) ?? []) { indeg.set(m, indeg.get(m)! - 1); if (indeg.get(m) === 0) q.push(m) }
  }
  return out.length === g.nodes.length ? out : null
}

/** 노드별 깊이(루트=0). 시각화 레이아웃용. 순환 구성원은 0으로 둔다. */
export function layers(g: DepGraph): Map<string, number> {
  const depth = new Map(g.nodes.map((n) => [n, 0]))
  const order = topoOrder(g)
  if (!order) return depth
  const incoming = new Map<string, string[]>()
  for (const e of knownEdges(g)) (incoming.get(e.to) ?? incoming.set(e.to, []).get(e.to)!).push(e.from)
  for (const n of order) depth.set(n, Math.max(0, ...(incoming.get(n) ?? []).map((p) => depth.get(p)! + 1)))
  return depth
}

export const dependentsOf = (g: DepGraph, name: string) => g.edges.filter((e) => e.from === name).map((e) => e.to)
