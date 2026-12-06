'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { Play, Square } from 'lucide-react'
import { MockBadge, Field } from '@/components/common/ui'
import { allResources } from '@/domain/graphs/dependency'
import { WORLD, worldPoses } from '@/domain/graphs/frame'
import { parseConstraints } from '@/domain/motion'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { useExpanded, useConfigStore } from '@/stores/config-store'
import { NO_OVERRIDES, useMotionStore } from '@/stores/motion-store'
import { useVisuals } from './use-visuals'
import { SceneCanvas } from './scene-canvas'

const STEPS = ['planning', 'moving', 'completed'] as const
const LABEL: Record<string, string> = { idle: 'Idle', planning: 'Planning', moving: 'Moving', completed: 'Completed', failed: 'Failed', stopped: 'Stopped' }
const NOOP = () => {}

/** Motion: Control 탭의 Motion 카드에 해당하는 학습용 독립 화면. 항상 "저장된 설정"을 기준으로 계산한다. */
export function MotionView({ machine, part }: { machine: Machine; part: MachinePart | undefined }) {
  const { load, session, loading, version } = useConfigStore()
  const state = useMotionStore((s) => s.states[machine.id])
  const overrides = useMotionStore((s) => s.overrides[machine.id] ?? NO_OVERRIDES)
  const { move, stop } = useMotionStore()
  const [resource, setResource] = useState('')
  const [dest, setDest] = useState<string>(WORLD)
  const [pose, setPose] = useState({ x: 400, y: 0, z: 200 })
  const [constraints, setConstraints] = useState('')
  useEffect(() => { if (part) void load(part.id) }, [part, load])
  const { visuals, loadMesh } = useVisuals(part?.id)

  const exSaved = useExpanded(session?.saved)
  const saved = session ? exSaved.config : undefined
  const framed = useMemo(() => (saved ? allResources(saved).filter((r) => r.frame) : []), [saved])
  const poses = useMemo(() => (saved ? worldPoses(saved, overrides) : new Map()), [saved, overrides])
  useEffect(() => { if (!resource && framed[0]) setResource(framed[0].name) }, [framed, resource])
  const cons = parseConstraints(constraints)

  if (!part) return <div className="p-6 text-muted">이 Machine에 Part가 없습니다.</div>
  if (loading || !saved) return <div className="p-6 text-muted" role="status">설정 불러오는 중…</div>
  const online = machine.status === 'online'
  const status = state?.status ?? 'idle'
  const busy = status === 'planning' || status === 'moving'
  const cur = resource ? poses.get(resource) : undefined
  const num = (k: 'x' | 'y' | 'z') => (
    <label className="block"><span className="mb-0.5 block text-[11px] text-muted">{k}</span>
      <input type="number" aria-label={`target ${k}`} className="input" value={pose[k]} onChange={(e) => setPose({ ...pose, [k]: e.target.value === '' ? 0 : Number(e.target.value) })} /></label>
  )

  return (
    <div className="grid h-full grid-cols-[380px_1fr]">
      <div className="space-y-4 overflow-y-auto border-r border-line bg-panel p-4">
        <div className="flex items-center gap-2"><h2 className="text-base font-semibold">Motion</h2><MockBadge>Mock Motion</MockBadge></div>
        <p className="text-xs text-muted">선형 보간으로 월드 좌표를 이동합니다. 역기구학·충돌 회피·경로 계획은 없습니다(실제 motion service와 다름 🧪). 설정(frame)은 바뀌지 않고 런타임 상태로만 움직입니다.</p>
        {!online && <div role="status" className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">Machine이 Online이 아니라 실행할 수 없습니다.</div>}
        {framed.length === 0 && <div className="rounded border border-line p-3 text-xs text-muted">frame이 있는 리소스가 없습니다. <Link className="text-accent underline" href={`/machines/${machine.id}/scene?mode=build`}>3D Scene Build</Link>에서 frame을 추가하고 저장하세요.</div>}

        <Field label="Component">
          <select className="input" aria-label="이동할 리소스" value={resource} onChange={(e) => setResource(e.target.value)}>
            {framed.map((r) => <option key={r.name}>{r.name}</option>)}
          </select>
        </Field>
        <Field label="Motion service"><input className="input bg-bg" readOnly value="builtin" /></Field>
        <Field label="Destination frame (기준)">
          <select className="input" aria-label="기준 frame" value={dest} onChange={(e) => setDest(e.target.value)}>
            <option value={WORLD}>world</option>
            {framed.filter((r) => r.name !== resource).map((r) => <option key={r.name}>{r.name}</option>)}
          </select>
        </Field>
        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Destination pose (mm)</h3>
          <div className="grid grid-cols-3 gap-2">{num('x')}{num('y')}{num('z')}</div>
          {cur && <button className="mt-1 text-xs text-accent underline" onClick={() => dest === WORLD && setPose({ x: Math.round(cur.p[0]), y: Math.round(cur.p[1]), z: Math.round(cur.p[2]) })} disabled={dest !== WORLD}>현재 월드 위치로 채우기 ({cur.p.map((v: number) => Math.round(v)).join(', ')})</button>}
        </section>
        <Field label='Constraints (JSON, 선택) — 예: {"max_speed_mm_s": 100}'>
          <textarea aria-label="Constraints" className="input h-20 font-mono text-xs" value={constraints} onChange={(e) => setConstraints(e.target.value)} />
        </Field>
        {!cons.ok && <p className="text-xs text-err">{cons.error}</p>}
        {cons.ok && cons.notes.length > 0 && <p className="text-xs text-amber-700">{cons.notes.join(' ')}</p>}

        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={!online || busy || !resource || !cons.ok}
            onClick={() => move(machine.id, { resource, destFrame: dest, pose, constraintsText: constraints })}><Play size={14} />Execute</button>
          <button className="btn" disabled={!busy} onClick={() => stop(machine.id)}><Square size={14} />Stop</button>
        </div>

        <section aria-label="모션 상태" className="space-y-2">
          <ol className="flex items-center gap-1 text-xs">
            {STEPS.map((s, i) => {
              const idx = STEPS.indexOf(status as (typeof STEPS)[number])
              const on = idx > i || status === 'completed' // 지나온 단계(완료 시 전부)
              return <li key={s} className={clsx('rounded-full px-2 py-0.5', status === s ? 'bg-accent text-white' : on ? 'bg-accent-soft text-accent' : 'bg-bg text-muted')}>{LABEL[s]}</li>
            })}
            {status === 'failed' && <li className="rounded-full bg-red-100 px-2 py-0.5 text-err">Failed</li>}
            {status === 'stopped' && <li className="rounded-full bg-gray-200 px-2 py-0.5 text-gray-700">Stopped</li>}
          </ol>
          <div className="h-1.5 overflow-hidden rounded bg-bg" role="progressbar" aria-valuenow={Math.round((state?.progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-accent transition-[width]" style={{ width: `${(state?.progress ?? 0) * 100}%` }} />
          </div>
          <p className="text-xs text-muted" aria-live="polite">상태: <b>{LABEL[status]}</b>{state?.message ? ` — ${state.message}` : ''}</p>
        </section>
      </div>
      <div className="relative min-h-0">
        <SceneCanvas config={saved} overrides={overrides} selected={resource || null} mode="monitor" prefs={{ grid: true, frames: true, names: true, shapes: true }} visuals={visuals} loadMesh={loadMesh}
          movingResource={state?.status === 'moving' ? state.resource : null} target={busy ? state?.target : null}
          onSelect={(n) => n && framed.some((r) => r.name === n) && setResource(n)} onGestureStart={NOOP} onTranslate={NOOP} />
        <div className="pointer-events-none absolute left-3 top-3 rounded bg-white/90 px-2 py-1 text-xs text-muted">Monitor · 저장된 v{version}</div>
      </div>
    </div>
  )
}
