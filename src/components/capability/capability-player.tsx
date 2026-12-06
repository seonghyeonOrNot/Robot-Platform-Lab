'use client'
import clsx from 'clsx'
import { OPERATING_RATIO, limitsOf, operatingBand, type Plan } from '@/domain/capability'
import type { MachineConfig } from '@/domain/models/config'
import { allResources } from '@/domain/graphs/dependency'

/** 단계 목록(1→2→3) + 관절 게이지. 시뮬레이션(미리보기)과 Mock 실행이 같은 화면을 쓴다. */
export function CapabilityPlayer({ config, plan, step, pose, status }: {
  config: MachineConfig; plan: Plan; step: number; pose: Record<string, number>; status: 'idle' | 'running' | 'completed' | 'failed' | 'stopped'
}) {
  const res = allResources(config)
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-label="동작 진행 상태">
      <ol className="space-y-1.5" aria-label="단계 진행">
        {plan.steps.map((s) => {
          const state = status === 'idle' ? 'pending' : s.index < step ? 'done' : s.index === step ? (status === 'completed' ? 'done' : status === 'running' ? 'active' : status === 'failed' ? 'failed' : 'stopped') : 'pending'
          return (
            <li key={s.index} data-state={state} className={clsx('rounded border px-3 py-1.5 text-sm', state === 'active' && 'border-accent bg-accent-soft', state === 'done' && 'border-line bg-bg text-muted', state === 'failed' && 'border-red-300 bg-red-50', state === 'stopped' && 'border-amber-300 bg-amber-50', state === 'pending' && 'border-line')}>
              <div className="flex items-center gap-2">
                <span className={clsx('flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold', state === 'active' ? 'bg-accent text-white' : 'bg-bg text-muted')}>{s.index + 1}</span>
                <b>{s.name ?? `${s.stepIndex + 1}단계`}</b>
                <span className="ml-auto text-[11px] text-muted">{(s.startMs / 1000).toFixed(1)}~{(s.endMs / 1000).toFixed(1)}s · {state === 'done' ? '완료' : state === 'active' ? '진행 중' : state === 'failed' ? '실패' : state === 'stopped' ? '중단' : '대기'}</span>
              </div>
              <div className="mt-0.5 pl-7 text-[11px] text-muted">{s.moves.map((m) => `${m.resource} ${Math.round(m.from)}°→${Math.round(m.to)}° (${Math.round(m.speed)}°/s)`).join(' · ')}</div>
            </li>)
        })}
      </ol>
      <ul className="space-y-3" aria-label="관절 상태">
        {plan.joints.map((j) => {
          const r = res.find((x) => x.name === j); const rg = r ? limitsOf(r).range : undefined
          const v = pose[j] ?? 0
          const lo = rg?.lo ?? Math.min(-90, v), hi = rg?.hi ?? Math.max(90, v)
          const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - lo) / (hi - lo || 1)) * 100))}%`
          const band = rg ? operatingBand(rg.lo, rg.hi) : undefined
          return (
            <li key={j}>
              <div className="flex items-baseline gap-2 text-sm"><b>{j}</b><span className="font-mono tabular-nums" data-testid={`pose-${j}`}>{v.toFixed(1)}°</span>
                <span className="ml-auto text-[11px] text-muted">{rg ? `하드 ${Math.round(rg.lo)}~${Math.round(rg.hi)}°` : '한계 미정'}</span></div>
              <div className="relative mt-1 h-3 rounded bg-bg" role="meter" aria-label={`${j} 각도`} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={v}>
                {band && <div className="absolute inset-y-0 bg-green-100" style={{ left: pct(band.lo), width: `calc(${pct(band.hi)} - ${pct(band.lo)})` }} title={`운영 한계(${OPERATING_RATIO * 100}%)`} />}
                <div className="absolute top-0 h-3 w-1.5 -translate-x-1/2 rounded bg-accent" style={{ left: pct(v) }} />
              </div>
            </li>)
        })}
        <li className="text-[11px] text-muted">초록 구간 = 운영 한계(하드의 {OPERATING_RATIO * 100}%), 전체 막대 = 하드 한계</li>
      </ul>
    </div>
  )
}
