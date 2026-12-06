'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { Download, Pause, Play, Search } from 'lucide-react'
import { compileKeyword, filterLogs, toCsv, toJson } from '@/domain/log-filter'
import { LOG_LEVELS, type LogEvent, type LogLevel } from '@/domain/models/runtime'
import type { Machine } from '@/domain/models/fleet'
import { EmptyState } from '@/components/common/ui'
import { useLogStore } from '@/stores/log-store'

const LEVEL_CLS: Record<LogLevel, string> = { DEBUG: 'bg-gray-100 text-gray-600', INFO: 'bg-blue-100 text-blue-800', WARN: 'bg-amber-100 text-amber-800', ERROR: 'bg-red-100 text-red-800' }
const RANGES = [['all', '전체 기간', null], ['5m', '최근 5분', 5 * 60_000], ['15m', '최근 15분', 15 * 60_000], ['1h', '최근 1시간', 60 * 60_000]] as const
const time = (ts: number) => { const d = new Date(ts); return `${d.toLocaleTimeString('en-GB')}.${String(d.getMilliseconds()).padStart(3, '0')}` }

export function LogsView({ machine }: { machine: Machine }) {
  const all = useLogStore((s) => s.logs[machine.id])
  const load = useLogStore((s) => s.load)
  const [levels, setLevels] = useState<LogLevel[]>(['INFO', 'WARN', 'ERROR'])
  const [keyword, setKeyword] = useState('')
  const [regex, setRegex] = useState(false)
  const [source, setSource] = useState('')
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('all')
  const [frozenAt, setFrozenAt] = useState<number | null>(null)
  const [selected, setSelected] = useState<LogEvent | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => { void load(machine.id) }, [machine.id, load])
  const logs = useMemo(() => all ?? [], [all])
  const sources = useMemo(() => [...new Set(logs.map((l) => l.source))].sort(), [logs])
  const rangeMs = RANGES.find((r) => r[0] === range)![2]
  const kw = compileKeyword(keyword, regex)
  const rows = useMemo(() => filterLogs(logs, { levels, keyword, regex, source, rangeMs, frozenAt, now: Date.now() }), [logs, levels, keyword, regex, source, rangeMs, frozenAt])

  useEffect(() => { if (frozenAt === null) bottom.current?.scrollIntoView({ block: 'end' }) }, [rows.length, frozenAt])

  const download = (name: string, body: string, type: string) => {
    const url = URL.createObjectURL(new Blob([body], { type }))
    Object.assign(document.createElement('a'), { href: url, download: name }).click()
    URL.revokeObjectURL(url)
  }
  const live = frozenAt === null

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-2">
        <span className={clsx('flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', live ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700')}>
          <span className={clsx('h-1.5 w-1.5 rounded-full bg-current', live && 'animate-pulse')} />{live ? 'Live' : 'Paused'}</span>
        <button className="btn" onClick={() => setFrozenAt(live ? Date.now() : null)}>{live ? <><Pause size={14} />Pause</> : <><Play size={14} />Resume</>}</button>
        <div className="flex gap-1" role="group" aria-label="로그 레벨">
          {LOG_LEVELS.map((l) => (
            <button key={l} aria-pressed={levels.includes(l)} onClick={() => setLevels((c) => (c.includes(l) ? c.filter((x) => x !== l) : [...c, l]))}
              className={clsx('rounded border px-2 py-0.5 text-xs font-medium', levels.includes(l) ? LEVEL_CLS[l] + ' border-transparent' : 'border-line text-muted')}>{l}</button>
          ))}
        </div>
        <div className="relative"><Search size={14} className="absolute left-2 top-2.5 text-muted" />
          <input aria-label="로그 검색" className={clsx('input !w-56 !pl-7', kw.error && '!border-red-400')} placeholder={regex ? '정규식…' : '메시지·리소스 검색'} value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} />regex</label>
        <select aria-label="소스 필터" className="input !w-auto" value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{sources.map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="기간" className="input !w-auto" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>{RANGES.map((r) => <option key={r[0]} value={r[0]}>{r[1]}</option>)}</select>
        <span className="ml-auto text-xs text-muted">{rows.length} / {logs.length}</span>
        <button className="btn" onClick={() => download(`${machine.name}-logs.json`, toJson(rows), 'application/json')}><Download size={14} />JSON</button>
        <button className="btn" onClick={() => download(`${machine.name}-logs.csv`, toCsv(rows), 'text/csv')}><Download size={14} />CSV</button>
      </div>
      {kw.error && <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-1 text-xs text-err">정규식 오류: {kw.error}</div>}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto font-mono text-xs" role="log" aria-label="머신 로그">
          {rows.length === 0 ? (
            <EmptyState title={logs.length === 0 ? '아직 로그가 없습니다' : '조건에 맞는 로그가 없습니다'}
              hint={logs.length === 0 ? 'Machine을 Online으로 바꾸거나 Control에서 명령을 보내면 로그가 쌓입니다.' : '레벨·검색어·소스·기간 필터를 확인하세요. (DEBUG는 기본으로 숨겨져 있습니다)'} />
          ) : (
            <table className="w-full"><tbody>
              {rows.map((l) => (
                <tr key={l.id} onClick={() => setSelected(l)} aria-selected={selected?.id === l.id} className={clsx('cursor-pointer border-b border-line/60 hover:bg-bg', selected?.id === l.id && 'bg-accent-soft')}>
                  <td className="whitespace-nowrap px-3 py-1 text-muted">{time(l.ts)}</td>
                  <td className="px-2 py-1"><span className={clsx('rounded px-1.5 py-0.5 text-[10px] font-semibold', LEVEL_CLS[l.level])}>{l.level}</span></td>
                  <td className="px-2 py-1">{l.message}</td>
                  <td className="whitespace-nowrap px-3 py-1 text-right text-muted">{l.source}</td>
                </tr>))}
            </tbody></table>
          )}
          <div ref={bottom} />
        </div>
        {selected && (
          <aside className="w-96 shrink-0 overflow-auto border-l border-line bg-panel p-4" aria-label="로그 상세">
            <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Log detail</h2><button className="text-muted hover:text-ink" aria-label="닫기" onClick={() => setSelected(null)}>✕</button></div>
            <pre className="whitespace-pre-wrap break-all rounded bg-bg p-3 text-xs">{JSON.stringify({ ...selected, time: new Date(selected.ts).toISOString() }, null, 2)}</pre>
          </aside>
        )}
      </div>
    </div>
  )
}
