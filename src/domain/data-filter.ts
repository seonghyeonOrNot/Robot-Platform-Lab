import type { Observation } from './models/runtime'

export interface ObsFilter {
  machineId?: string
  source?: string
  kind?: 'image' | 'reading'
  /** 현재 시각 기준 최근 N ms. */
  withinMs?: number
  tag?: string
  /** 라벨(분류) 보유 여부 */
  labeled?: 'yes' | 'no'
}

export function filterObservations(list: Observation[], f: ObsFilter, now: number, labeled: Set<string> = new Set()): Observation[] {
  const tag = f.tag?.trim().toLowerCase()
  return list.filter((o) =>
    (!f.machineId || o.machineId === f.machineId) &&
    (!f.source || o.source === f.source) &&
    (!f.kind || o.kind === f.kind) &&
    (!f.withinMs || now - o.capturedAt <= f.withinMs) &&
    (!tag || o.tags.some((t) => t.toLowerCase().includes(tag))) &&
    (!f.labeled || (f.labeled === 'yes') === labeled.has(o.id)))
}
