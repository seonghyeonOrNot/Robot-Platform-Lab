'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { configService } from '@/application/container'
import { MockBadge, StatusBadge } from '@/components/common/ui'
import { seeded } from '@/domain/models/data'
import { typeOfApi } from '@/domain/models/config'
import { useFleetStore } from '@/stores/fleet-store'
import { useFragmentStore } from '@/stores/fragment-store'

const WINDOW = 40, TICK = 1500

/** 🧪 가상 센서값: (머신, 리소스, 시각)의 결정적 함수. 실제 센서/Runtime 읽기가 아니다. */
export const virtualReading = (machineId: string, resource: string, t: number) => {
  const phase = seeded(`${machineId}:${resource}`) * Math.PI * 2
  const base = 18 + seeded(resource) * 10
  return +(base + Math.sin(t / 9000 + phase) * 3 + (seeded(`${resource}:${Math.floor(t / TICK)}`) - 0.5)).toFixed(2)
}

function LineChart({ title, points, unit }: { title: string; points: (number | null)[]; unit: string }) {
  const vals = points.filter((p): p is number => p !== null)
  const lo = vals.length ? Math.min(...vals) - 1 : 0, hi = vals.length ? Math.max(...vals) + 1 : 1
  const W = 420, H = 130, x = (i: number) => (i / (WINDOW - 1)) * W, y = (v: number) => H - ((v - lo) / (hi - lo)) * H
  // null(=Offline 구간)은 선을 끊는다.
  const segs: string[] = []; let cur = ''
  points.forEach((p, i) => { if (p === null) { if (cur) segs.push(cur); cur = '' } else cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}` })
  if (cur) segs.push(cur)
  const last = vals[vals.length - 1]
  return (
    <figure className="card p-3" aria-label={`${title} 차트`}>
      <figcaption className="mb-1 flex items-baseline gap-2"><b>{title}</b><span className="text-xs text-muted">GetReadings</span><span className="ml-auto text-lg font-semibold" data-testid={`latest-${title}`}>{last !== undefined ? `${last} ${unit}` : '—'}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" role="img" aria-label={`${title} 최근 ${vals.length}개 값`}>
        {[0, 0.5, 1].map((r) => <line key={r} x1={0} x2={W} y1={H * r} y2={H * r} stroke="currentColor" className="text-line" strokeWidth={1} />)}
        {segs.map((d, i) => <path key={i} d={d} fill="none" stroke="#6366f1" strokeWidth={2} />)}
      </svg>
      <div className="flex justify-between text-[11px] text-muted"><span>{lo.toFixed(1)}</span><span>최근 {Math.round((WINDOW * TICK) / 1000)}초</span><span>{hi.toFixed(1)}</span></div>
    </figure>
  )
}

export function DashboardView() {
  const { machines, parts, locations } = useFleetStore()
  const fragments = useFragmentStore((s) => s.fragments)
  const usage = useFragmentStore((s) => s.usage)
  const refresh = useFragmentStore((s) => s.refresh)
  const [machineId, setMachineId] = useState('')
  const [sensors, setSensors] = useState<string[]>([])
  const [series, setSeries] = useState<Record<string, (number | null)[]>>({})
  const onlineRef = useRef(false)
  useEffect(() => { void refresh() }, [refresh])

  const count = (s: string) => machines.filter((m) => m.status === s).length
  const machine = machines.find((m) => m.id === (machineId || machines[0]?.id))
  onlineRef.current = machine?.status === 'online'
  const part = parts.find((p) => p.machineId === machine?.id && p.isMain)

  // 선택한 머신의 effective 설정에서 sensor 리소스를 찾는다(Fragment 리소스 포함).
  useEffect(() => {
    setSeries({}); setSensors([])
    if (!part) return
    let alive = true
    void configService.loadEffective(part.id).then((e) => { if (alive) setSensors(e.config.components.filter((c) => typeOfApi(c.api) === 'sensor').map((c) => c.name)) })
    return () => { alive = false }
  }, [part?.id, machine?.id])  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!machine || sensors.length === 0) return
    const tick = () => setSeries((prev) => Object.fromEntries(sensors.map((s) => [s, [...(prev[s] ?? []), onlineRef.current ? virtualReading(machine.id, s, Date.now()) : null].slice(-WINDOW)])))
    tick(); const id = setInterval(tick, TICK)
    return () => clearInterval(id)
  }, [machine?.id, sensors])  // eslint-disable-line react-hooks/exhaustive-deps

  const fragUse = useMemo(() => fragments.filter((f) => (usage[f.id] ?? []).length > 0).length, [fragments, usage])
  const locName = (id: string) => locations.find((l) => l.id === id)?.name ?? ''

  return (
    <div className="space-y-5 p-6">
      <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Dashboard</h2><MockBadge>가상 센서값</MockBadge></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" aria-label="Fleet 요약">
        {[['Machines', machines.length], ['Online', count('online')], ['Offline', count('offline')], ['Awaiting setup', count('awaiting_setup')], ['Fragment 사용', `${fragUse}/${fragments.length}`]].map(([k, v]) => (
          <div key={String(k)} className="card p-3"><div className="text-xs text-muted">{k}</div><div className="text-2xl font-semibold" data-testid={`kpi-${k}`}>{v}</div></div>))}
      </div>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm">Machine
          <select className="input !w-56" aria-label="대시보드 Machine" value={machine?.id ?? ''} onChange={(e) => setMachineId(e.target.value)}>{machines.map((m) => <option key={m.id} value={m.id}>{m.name} ({locName(m.locationId)})</option>)}</select></label>
        {machine && <StatusBadge status={machine.status} />}
      </div>
      {machine && machine.status !== 'online' && <p role="status" className="rounded border border-line bg-bg px-3 py-2 text-sm text-muted">Machine이 Online이 아니어서 새 값이 수집되지 않습니다(차트의 끊긴 구간). 센서값은 Runtime이 실행 중일 때만 의미가 있습니다.</p>}
      {sensors.length === 0 ? <p className="text-sm text-muted">이 머신의 실행 설정에 sensor 리소스가 없습니다. Configure에서 sensor를 추가하거나 sensor가 든 Fragment를 적용하세요.</p>
        : <div className="grid gap-3 md:grid-cols-2">{sensors.map((s) => <LineChart key={s} title={s} unit="°C" points={series[s] ?? []} />)}</div>}
      <p className="text-xs text-muted">🧪 값은 (머신, 센서 이름, 시각)에서 계산한 가상 신호이며 Data의 캡처·동기화와 무관합니다. 실제 Viam의 대시보드/차트와 같다고 확인한 것이 아닙니다.</p>
    </div>
  )
}
