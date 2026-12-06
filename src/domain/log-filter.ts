import type { LogEvent, LogLevel } from './models/runtime'

export interface LogFilters {
  levels: LogLevel[]
  keyword: string
  regex: boolean
  source: string // '' = 전체
  /** 최근 N ms만. null = 전체 기간 */
  rangeMs: number | null
  /** 일시정지 시점. 이 시각 이후 로그는 숨긴다. */
  frozenAt: number | null
  now: number
}

export function compileKeyword(keyword: string, regex: boolean): { test: (s: string) => boolean; error?: string } {
  const k = keyword.trim()
  if (!k) return { test: () => true }
  if (!regex) { const low = k.toLowerCase(); return { test: (s) => s.toLowerCase().includes(low) } }
  try { const re = new RegExp(k, 'i'); return { test: (s) => re.test(s) } }
  catch (e) { return { test: () => false, error: (e as Error).message } }
}

export function filterLogs(logs: LogEvent[], f: LogFilters): LogEvent[] {
  const kw = compileKeyword(f.keyword, f.regex)
  return logs.filter((l) =>
    f.levels.includes(l.level) &&
    (!f.source || l.source === f.source) &&
    (f.rangeMs === null || l.ts >= f.now - f.rangeMs) &&
    (f.frozenAt === null || l.ts <= f.frozenAt) &&
    kw.test(`${l.source} ${l.message}`))
}

export const toJson = (logs: LogEvent[]) => JSON.stringify(logs.map((l) => ({ ...l, time: new Date(l.ts).toISOString() })), null, 2)

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
export function toCsv(logs: LogEvent[]): string {
  const rows = logs.map((l) => [new Date(l.ts).toISOString(), l.level, l.source, l.message, l.detail ? JSON.stringify(l.detail) : ''].map(csvCell).join(','))
  return ['time,level,source,message,detail', ...rows].join('\n')
}
