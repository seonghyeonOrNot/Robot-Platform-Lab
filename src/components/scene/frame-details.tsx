'use client'
import { useMemo } from 'react'
import { Trash2 } from 'lucide-react'
import { WORLD, buildFrameGraph, canReparent, geometryOf, localPose, worldPoses, type Vec3 } from '@/domain/graphs/frame'
import { allResources } from '@/domain/graphs/dependency'
import type { MachineConfig } from '@/domain/models/config'
import { addFrame, findResource, removeFrame, setFrame, setTranslation } from '@/domain/models/config-ops'
import { validateFrames } from '@/domain/validation/config'
import { Field } from '@/components/common/ui'
import { useSceneStore } from '@/stores/scene-store'

function Num({ label, value, onChange, disabled, step = 1 }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean; step?: number }) {
  const { begin } = useSceneStore()
  return (
    <label className="block">
      <span className="mb-0.5 block text-[11px] text-muted">{label}</span>
      <input type="number" step={step} disabled={disabled} aria-label={label} className="input" value={Number.isFinite(value) ? value : 0}
        onFocus={begin} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />
    </label>
  )
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** Details 패널: parent / local·world pose / orientation / geometry. Monitor에서는 읽기 전용. */
export function FrameDetails({ config, name, editable, overrides }: { config: MachineConfig; name: string | null; editable: boolean; overrides: Record<string, Vec3> }) {
  const { live, apply } = useSceneStore()
  const r = name ? findResource(config, name) : undefined
  const poses = useMemo(() => worldPoses(config, overrides), [config, overrides])
  const issues = useMemo(() => validateFrames(config).filter((i) => i.resource === name), [config, name])
  if (!name || !r) return <div className="p-4 text-sm text-muted">3D 뷰나 World 패널에서 객체를 선택하세요.</div>

  if (!r.frame) return (
    <div className="space-y-3 p-4">
      <h2 className="text-base font-semibold">{r.name}</h2>
      <p className="text-sm text-muted">이 리소스에는 frame이 없어 3D 공간에 배치되지 않습니다.</p>
      {editable && <button className="btn btn-primary" onClick={() => apply((c) => addFrame(c, r.name))}>Add frame</button>}
    </div>
  )

  const g = buildFrameGraph(config)
  const parents = [WORLD, ...allResources(config).filter((x) => x.frame && x.name !== r.name && canReparent(g, r.name, x.name)).map((x) => x.name)]
  const parent = r.frame.parent || WORLD
  const t = r.frame.translation ?? {}
  const loc = localPose(r)
  const world = poses.get(r.name)
  const ov = (r.frame.orientation as { type?: string; value?: Record<string, number> } | undefined)
  const ovv = ov?.type === 'ov_degrees' ? ov.value ?? {} : { x: 0, y: 0, z: 1, th: 0 }
  const geo = geometryOf(r)
  const setT = (k: 'x' | 'y' | 'z', v: number) => live((c) => setTranslation(c, r.name, { x: t.x ?? 0, y: t.y ?? 0, z: t.z ?? 0, [k]: v }))
  const setOv = (k: 'x' | 'y' | 'z' | 'th', v: number) => live((c) => setFrame(c, r.name, { orientation: { type: 'ov_degrees', value: { x: ovv.x ?? 0, y: ovv.y ?? 0, z: ovv.z ?? 1, th: ovv.th ?? 0, [k]: v } } }))
  const setGeo = (type: string) => apply((c) => setFrame(c, r.name, { geometry: type === 'none' ? {} : type === 'box' ? { type, x: 100, y: 100, z: 100 } : type === 'sphere' ? { type, r: 50 } : { type, r: 30, l: 150 } }))
  const setGeoDim = (k: string, v: number) => live((c) => setFrame(c, r.name, { geometry: { ...(r.frame!.geometry ?? {}), [k]: v } }))
  const moved = overrides[r.name]

  return (
    <div className="space-y-4 p-4">
      <div><div className="text-xs uppercase tracking-wide text-muted">frame</div><h2 className="text-base font-semibold">{r.name}</h2></div>
      {issues.length > 0 && <ul className="space-y-1 rounded border border-red-200 bg-red-50 p-2 text-xs text-err" aria-label="Frame 검증 이슈">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>}
      {moved && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">Mock Motion이 이동시킨 상태입니다(런타임 값). 저장된 설정의 frame은 그대로입니다.</p>}

      <Field label="Parent (frame.parent)">
        <select className="input" disabled={!editable} value={parent} aria-label="Parent" onChange={(e) => apply((c) => setFrame(c, r.name, { parent: e.target.value }))}>
          {!parents.includes(parent) && <option value={parent}>{parent} (유효하지 않음)</option>}
          {parents.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </Field>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Local pose — 부모 기준 (mm)</h3>
        <div className="grid grid-cols-3 gap-2">
          <Num label="x" value={t.x ?? 0} onChange={(v) => setT('x', v)} disabled={!editable} />
          <Num label="y" value={t.y ?? 0} onChange={(v) => setT('y', v)} disabled={!editable} />
          <Num label="z" value={t.z ?? 0} onChange={(v) => setT('z', v)} disabled={!editable} />
        </div>
        {!editable && moved && <p className="mt-1 text-[11px] text-muted">설정값 ({t.x ?? 0}, {t.y ?? 0}, {t.z ?? 0}) · 현재 런타임 ({moved.map(r1).join(', ')})</p>}
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">World pose (읽기 전용, 합성 결과)</h3>
        <p className="font-mono text-xs" aria-label="월드 좌표">{world ? `(${world.p.map(r1).join(', ')}) mm` : '계산 불가 — Frame 오류'}</p>
        <p className="mt-0.5 text-[11px] text-muted">= 부모의 월드 포즈 ∘ local pose{loc.p ? '' : ''}</p>
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Orientation — ov_degrees</h3>
        <div className="grid grid-cols-4 gap-2">
          {(['x', 'y', 'z', 'th'] as const).map((k) => <Num key={k} label={k} step={k === 'th' ? 5 : 0.1} value={ovv[k] ?? (k === 'z' ? 1 : 0)} onChange={(v) => setOv(k, v)} disabled={!editable} />)}
        </div>
        {ov && ov.type !== 'ov_degrees' && <p className="mt-1 text-[11px] text-amber-700">{ov.type} 형식입니다. 여기서 수정하면 ov_degrees로 바뀝니다. 화면에는 {ov.type}이(가) 그대로 반영됩니다.</p>}
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Geometry (mm)</h3>
        <select className="input mb-2" aria-label="Geometry 종류" disabled={!editable} value={geo?.type ?? 'none'} onChange={(e) => setGeo(e.target.value)}>
          <option value="none">없음</option><option value="box">box</option><option value="sphere">sphere</option><option value="capsule">capsule</option>
        </select>
        <div className="grid grid-cols-3 gap-2">
          {geo?.type === 'box' && (['x', 'y', 'z'] as const).map((k) => <Num key={k} label={`size ${k}`} value={geo[k]} onChange={(v) => setGeoDim(k, v)} disabled={!editable} />)}
          {geo?.type === 'sphere' && <Num label="r" value={geo.r} onChange={(v) => setGeoDim('r', v)} disabled={!editable} />}
          {geo?.type === 'capsule' && <><Num label="r" value={geo.r} onChange={(v) => setGeoDim('r', v)} disabled={!editable} /><Num label="l" value={geo.l} onChange={(v) => setGeoDim('l', v)} disabled={!editable} /></>}
        </div>
      </section>

      {editable && <button className="btn btn-danger w-full justify-center" onClick={() => apply((c) => removeFrame(c, r.name))}><Trash2 size={14} />frame 제거</button>}
    </div>
  )
}
