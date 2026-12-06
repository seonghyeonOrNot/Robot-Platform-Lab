'use client'
import { useMemo, useState } from 'react'
import { Play, Square } from 'lucide-react'
import Link from 'next/link'
import { CapabilityPlayer } from '@/components/capability/capability-player'
import { EmptyState } from '@/components/common/ui'
import { capabilitiesOf, jointAnglesFromStates, planCapability, validateCapabilities } from '@/domain/capability'
import type { MachineConfig } from '@/domain/models/config'
import { SceneCanvas } from '@/components/scene/scene-canvas'
import { useVisuals } from '@/components/scene/use-visuals'
import { useConfigStore } from '@/stores/config-store'
import { useCapabilityStore } from '@/stores/capability-store'
import { useRuntimeStore } from '@/stores/runtime-store'

/** Control → Actions: 저장된 동작(Capability)을 Mock 로봇에서 단계 순서대로 실행한다 🧪. */
export function ActionsPanel({ machineId, config, disabled }: { machineId: string; config: MachineConfig; disabled: boolean }) {
  const caps = capabilitiesOf(config)
  const partId = useConfigStore((s) => s.partId)
  const { visuals, loadMesh } = useVisuals(partId ?? undefined)
  const state = useCapabilityStore((s) => s.states[machineId])
  const { run, stop } = useCapabilityStore()
  const [rate, setRate] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const rt = useRuntimeStore((s) => s.states[machineId])
  const errors = useMemo(() => validateCapabilities(config).filter((i) => i.severity === 'error'), [config])
  const running = state?.status === 'running'
  // 실행 전에도 선택한 동작의 단계·3D를 미리 보여 준다(시작점 = 로봇의 현재 자세).
  const shown = running || state?.status === 'completed' || state?.status === 'failed' || state?.status === 'stopped' ? state?.capability : picked ?? caps[0]?.name
  const cap = caps.find((x) => x.name === shown)
  const plan = useMemo(() => (cap ? planCapability(config, cap, jointAnglesFromStates(config, rt as never), { tickMs: 200 }) : null), [cap, config, rt])
  const live = state && state.capability === cap?.name ? state : null
  const pose = live?.pose ?? plan?.frames[0]?.pose ?? {}
  if (caps.length === 0) return <EmptyState title="정의된 동작이 없습니다" hint="Configure → Capabilities에서 동작을 단계별로 정의하고 Save하세요."
    action={<Link className="btn btn-primary" href={`/machines/${machineId}/configure`}>Configure로 이동</Link>} />

  return (
    <div className="space-y-5 p-5">
      <section aria-label="동작 목록" className="card divide-y divide-line">
        {caps.map((c) => {
          const bad = errors.filter((e) => e.capability === c.name)
          const mine = state?.capability === c.name && running
          return (
            <div key={c.name} className={`flex items-center gap-3 px-4 py-2 ${cap?.name === c.name ? 'bg-accent-soft' : ''}`}>
              <div className="min-w-0 flex-1"><button className="font-semibold hover:underline" aria-label={`${c.name} 미리보기`} disabled={running} onClick={() => setPicked(c.name)}>{c.name}</button> <span className="text-xs text-muted">{c.steps.length}단계{c.repeat && c.repeat > 1 ? ` × ${c.repeat}` : ''} · {c.description ?? ''}</span>
                {bad.length > 0 && <p className="text-xs text-err">한계 위반 {bad.length}건 — 실행할 수 없습니다</p>}</div>
              {mine
                ? <button className="btn" aria-label={`${c.name} 정지`} onClick={() => void stop(machineId)}><Square size={14} />정지</button>
                : <button className="btn btn-primary" aria-label={`${c.name} 실행`} disabled={disabled || running || bad.length > 0}
                    onClick={() => void run(machineId, c.name, rate ? { speedDps: Number(rate) } : {})}><Play size={14} />실행</button>}
            </div>)
        })}
      </section>
      <label className="flex items-center gap-2 text-xs text-muted">기본 속도 덮어쓰기(°/s, 비우면 정의값)
        <input className="input !w-24" type="number" min={1} aria-label="실행 속도" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
      {cap && plan && (
        <section aria-label="실행 상태" className="card p-4">
          <p className="mb-2 text-sm" role="status" data-testid="action-status" data-status={live?.status ?? 'idle'}>
            <b>{cap.name}</b> · {live ? `${live.status} · ${live.status === 'completed' ? live.total : Math.min(live.total, live.step + 1)}/${live.total}단계${live.message ? ` · ${live.message}` : ''}` : `대기 · 총 ${(plan.durationMs / 1000).toFixed(1)}초 · ${plan.steps.length}단계 (실행하면 이 순서대로 움직입니다)`}
          </p>
          <div className="mb-3 h-72 overflow-hidden rounded border border-line" aria-label="3D 실행 미리보기">
            <SceneCanvas config={config} overrides={{}} jointAngles={pose} selected={null} mode="monitor" prefs={{ grid: true, frames: false, names: false, shapes: true, shapeOpacity: 1 }}
              visuals={visuals} loadMesh={loadMesh} fitSignal={1} onSelect={() => {}} onGestureStart={() => {}} onTranslate={() => {}} /></div>
          <CapabilityPlayer config={config} plan={plan} step={live?.step ?? 0} pose={pose} status={live?.status ?? 'idle'} />
        </section>)}
    </div>
  )
}
