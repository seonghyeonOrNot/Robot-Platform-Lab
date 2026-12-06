import type { MachineConfig, ResourceConfig } from './models/config'

export interface ConfigDiff { added: string[]; removed: string[]; changed: string[] }

const byName = (c: MachineConfig) => new Map<string, ResourceConfig>([...c.components, ...c.services].map((r) => [r.name, r]))

export function diffConfigs(a: MachineConfig, b: MachineConfig): ConfigDiff {
  const A = byName(a), B = byName(b)
  const added = [...B.keys()].filter((k) => !A.has(k))
  const removed = [...A.keys()].filter((k) => !B.has(k))
  const changed = [...B.keys()].filter((k) => A.has(k) && JSON.stringify(A.get(k)) !== JSON.stringify(B.get(k)))
  if (JSON.stringify(a.modules) !== JSON.stringify(b.modules)) changed.push('(modules)')
  const sem = (c: MachineConfig) => JSON.stringify((c as Record<string, unknown>).semantics ?? null)
  if (sem(a) !== sem(b)) changed.push('(semantics)')
  const cap = (c: MachineConfig) => JSON.stringify((c as Record<string, unknown>).capabilities ?? null)
  if (cap(a) !== cap(b)) changed.push('(capabilities)')
  return { added, removed, changed }
}

export function summarize(d: ConfigDiff): string {
  const parts = [...d.added.map((n) => `+${n}`), ...d.removed.map((n) => `-${n}`), ...d.changed.map((n) => `~${n}`)]
  return parts.length ? parts.join(' ') : '변경 없음'
}

export type DiffLine = { type: 'same' | 'add' | 'del'; text: string }

/** 줄 단위 LCS diff (설정 JSON은 작으므로 O(n·m)로 충분). */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.split('\n'), y = b.split('\n')
  const dp = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
    dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
  const out: DiffLine[] = []
  let i = 0, j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ type: 'same', text: x[i]! }); i++; j++ }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ type: 'del', text: x[i++]! })
    else out.push({ type: 'add', text: y[j++]! })
  }
  while (i < x.length) out.push({ type: 'del', text: x[i++]! })
  while (j < y.length) out.push({ type: 'add', text: y[j++]! })
  return out
}
