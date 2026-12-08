'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Camera, Hand, Pause, Play, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { CapabilityPlayer } from '@/components/capability/capability-player'
import { MockBadge } from '@/components/common/ui'
import {
  LIMIT_SOURCES, OPERATING_RATIO, captureMoves, jointAnglesFromStates, SOURCE_LABEL, capabilitiesOf, limitsOf, operatingBand, planCapability, removeCapability, upsertCapability, validateCapabilities,
  type Capability, type CapabilityStep, type LimitSource,
} from '@/domain/capability'
import { allResources } from '@/domain/graphs/dependency'
import { updateResource } from '@/domain/models/config-ops'
import { typeOfApi } from '@/domain/models/config'
import { useConfigStore, useExpanded } from '@/stores/config-store'
import { useRuntimeStore } from '@/stores/runtime-store'
import { SceneCanvas } from '@/components/scene/scene-canvas'
import { useVisuals } from '@/components/scene/use-visuals'

const num = (v: string): number | null => { if (v.trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null }

/**
 * 동작(Capability) 정의 화면 🧪. "목 흔들기 = 1) 왼쪽 30° 2) 오른쪽 30° 3) 정면" 처럼 관절 이동을 순서대로 정의하고,
 * 하드/운영 한계와 비교해 검증한 뒤, 같은 계획(planCapability)을 시뮬레이션으로 미리 재생해 본다. 저장은 draft → Save 경로.
 */
export function CapabilitiesView({ machineId, online }: { machineId: string; online: boolean }) {
  const { session, edit, partId } = useConfigStore()
  const { visuals, loadMesh } = useVisuals(partId ?? undefined)
  const draft = session!.draft
  const ex = useExpanded(draft)
  const caps = capabilitiesOf(draft)
  const [sel, setSel] = useState<string | null>(caps[0]?.name ?? null)
  const [newName, setNewName] = useState('')
  const cap = caps.find((c) => c.name === sel) ?? null
  const servos = useMemo(() => allResources(ex.config).filter((r) => typeOfApi(r.api) === 'servo'), [ex.config])
  const issues = useMemo(() => validateCapabilities(ex.config).filter((i) => i.capability === cap?.name), [ex.config, cap?.name])

  const setCap = (fn: (c: Capability) => Capability) => { if (cap) edit((c) => upsertCapability(c, fn(cap))) }
  const setStep = (i: number, fn: (s: CapabilityStep) => CapabilityStep) => setCap((c) => ({ ...c, steps: c.steps.map((s, k) => (k === i ? fn(s) : s)) }))
  const move = (i: number, d: -1 | 1) => setCap((c) => { const a = [...c.steps]; const j = i + d; if (j < 0 || j >= a.length) return c; [a[i], a[j]] = [a[j]!, a[i]!]; return { ...c, steps: a } })

  // ───── 현재 자세 저장: Mock 로봇의 지금 관절 각도를 단계로 ─────
  const rt = useRuntimeStore((s) => s.states[machineId]); const syncRt = useRuntimeStore((s) => s.sync)
  useEffect(() => { if (online) void syncRt(machineId) }, [online, machineId, syncRt])
  const current = useMemo(() => jointAnglesFromStates(ex.config, rt as never), [ex.config, rt])
  const [capNote, setCapNote] = useState('')
  const canCapture = online && Object.keys(current).length > 0
  const captureNew = () => {
    if (!cap) return
    const moves = captureMoves(ex.config, cap, current)
    if (moves.length === 0) { setCapNote('지금 자세가 직전 단계와 같습니다. Control에서 서보를 먼저 움직여 보세요.'); return }
    setCap((c) => ({ ...c, steps: [...c.steps, { name: `${c.steps.length + 1}단계 (캡처)`, moves }] })); setCapNote(`${moves.length}개 관절을 새 단계로 저장했습니다.`)
  }
  const captureInto = (i: number) => setStep(i, (s) => ({ ...s, moves: s.moves.map((m) => (current[m.resource] === undefined ? m : { ...m, to_deg: Math.round(current[m.resource]! * 10) / 10 })) }))
  const create = () => {
    const name = newName.trim(); if (!/^[A-Za-z0-9_-]+$/.test(name) || caps.some((c) => c.name === name)) return
    edit((c) => upsertCapability(c, { name, source: 'estimate', steps: [{ name: '1단계', moves: servos[0] ? [{ resource: servos[0].name, to_deg: 0 }] : [] }] }))
    setSel(name); setNewName('')
  }

  // ───── 시뮬레이션 ─────
  const plan = useMemo(() => (cap ? planCapability(ex.config, cap, {}, { tickMs: 100 }) : null), [ex.config, cap])
  const [t, setT] = useState(0); const [playing, setPlaying] = useState(false); const [rate, setRate] = useState(1)
  const simRef = useRef<HTMLElement>(null)
  // ───── 3D에서 끌어 자세 만들기 ─────
  const [poseMode, setPoseMode] = useState(false); const [editPose, setEditPose] = useState<Record<string, number>>({}); const [dragJoint, setDragJoint] = useState<string | null>(null)
  const onJointDrag = (j: string, deg: number | null) => {
    if (deg === null) { setDragJoint(null); return }
    setDragJoint(j)
    const r = servos.find((x) => x.name === j); const rg = r ? limitsOf(r).range : undefined
    setEditPose((p) => ({ ...p, [j]: Math.round((rg ? Math.min(rg.hi, Math.max(rg.lo, deg)) : deg) * 10) / 10 })) // 하드 한계 밖으로는 돌지 않는다
  }
  const posed = Object.entries(editPose).filter(([, v]) => Math.abs(v) > 0.05)
  const planRef = useRef(plan); planRef.current = plan
  useEffect(() => { setT(0); setPlaying(false) }, [cap?.name])
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setT((x) => { const end = planRef.current?.durationMs ?? 0; const n = x + 50 * rate; if (n >= end) { setPlaying(false); return end } return n }), 50)
    return () => clearInterval(id)
  }, [playing, rate])
  const frame = plan ? [...plan.frames].reverse().find((f) => f.t <= t) ?? plan.frames[0]! : null
  const finished = !!plan && t >= plan.durationMs && plan.durationMs > 0
  const status = !plan ? 'idle' : finished ? 'completed' : playing || t > 0 ? 'running' : 'idle'

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Capabilities (동작 정의)</h2><MockBadge>학습용 🧪</MockBadge></div>
          <p className="mt-1 text-sm text-muted">로봇이 하는 <b>동작을 단계 순서대로</b> 정의합니다(예: 고개 젓기 = ① 왼쪽 −30° ② 오른쪽 +30° ③ 정면 0°). 각 수치는 관절의 <b>하드 한계</b>(부품이 허용하는 값)와 <b>운영 한계</b>(하드의 {OPERATING_RATIO * 100}% 안전 여유)와 비교해 검증하고, 저장 전에 시뮬레이션으로 순서대로 돌려 볼 수 있습니다. 수치는 출처를 함께 적으세요. Viam에서 확인된 기능이 아닙니다 🟡.</p>
        </header>

        <div className="grid grid-cols-[220px_1fr] gap-6">
          <section aria-label="동작 목록">
            <ul className="space-y-1">
              {caps.map((c) => <li key={c.name}><button aria-current={sel === c.name} onClick={() => setSel(c.name)} className={`w-full rounded border px-3 py-1.5 text-left text-sm ${sel === c.name ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-bg'}`}>{c.name}<span className="ml-1 text-[11px] text-muted">{c.steps.length}단계</span></button></li>)}
              {caps.length === 0 && <li className="text-sm text-muted">정의된 동작이 없습니다.</li>}
            </ul>
            <div className="mt-3 flex gap-1">
              <input className="input" aria-label="새 동작 이름" placeholder="예: head_shake" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <button className="btn" aria-label="동작 추가" disabled={!/^[A-Za-z0-9_-]+$/.test(newName.trim())} onClick={create}><Plus size={14} /></button>
            </div>
          </section>

          {!cap ? <p className="text-sm text-muted">왼쪽에서 동작을 고르거나 새로 만드세요.</p> : (
            <div className="space-y-5">
              <section className="card space-y-3 p-4" aria-label="동작 설정">
                <div className="flex items-center gap-2"><h3 className="text-base font-semibold">{cap.name}</h3>
                  <button className="btn ml-auto" aria-label="동작 삭제" onClick={() => { edit((c) => removeCapability(c, cap.name)); setSel(caps.find((c) => c.name !== cap.name)?.name ?? null) }}><Trash2 size={14} />삭제</button></div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="col-span-3 block text-xs font-medium text-muted">설명<input className="input mt-1" aria-label="동작 설명" value={cap.description ?? ''} onChange={(e) => setCap((c) => ({ ...c, description: e.target.value }))} /></label>
                  <label className="block text-xs font-medium text-muted">수치 출처<select className="input mt-1" aria-label="수치 출처" value={cap.source} onChange={(e) => setCap((c) => ({ ...c, source: e.target.value as LimitSource }))}>{LIMIT_SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></label>
                  <label className="block text-xs font-medium text-muted">반복 횟수<input className="input mt-1" type="number" min={1} aria-label="반복 횟수" value={cap.repeat ?? 1} onChange={(e) => { const n = num(e.target.value); if (n && n >= 1) setCap((c) => ({ ...c, repeat: Math.round(n) })) }} /></label>
                </div>
              </section>

              <section aria-label="단계 정의">
                <h3 className="mb-2 text-sm font-semibold">단계 (위에서 아래 순서대로 실행)</h3>
                <ol className="space-y-2">
                  {cap.steps.map((st, i) => (
                    <li key={i} className="card p-3" aria-label={`${i + 1}단계`}>
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">{i + 1}</span>
                        <input className="input !w-40" aria-label={`${i + 1}단계 이름`} placeholder="단계 이름" value={st.name ?? ''} onChange={(e) => setStep(i, (s) => ({ ...s, name: e.target.value }))} />
                        <label className="flex items-center gap-1 text-xs text-muted">유지<input className="input !w-20" type="number" min={0} step={100} aria-label={`${i + 1}단계 유지 시간(ms)`} value={st.hold_ms ?? 0} onChange={(e) => { const n = num(e.target.value); if (n !== null && n >= 0) setStep(i, (s) => ({ ...s, hold_ms: n })) }} />ms</label>
                        <span className="ml-auto flex gap-1">
                          <button className="btn !px-1.5" aria-label={`${i + 1}단계 현재 자세 반영`} title="이 단계의 관절 목표를 지금 로봇 각도로 갱신" disabled={!canCapture || st.moves.length === 0} onClick={() => captureInto(i)}><Camera size={13} /></button>
                          <button className="btn !px-1.5" aria-label={`${i + 1}단계 위로`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
                          <button className="btn !px-1.5" aria-label={`${i + 1}단계 아래로`} disabled={i === cap.steps.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
                          <button className="btn !px-1.5" aria-label={`${i + 1}단계 삭제`} onClick={() => setCap((c) => ({ ...c, steps: c.steps.filter((_, k) => k !== i) }))}><Trash2 size={13} /></button>
                        </span>
                      </div>
                      <table className="mt-2 w-full text-sm"><tbody>
                        {st.moves.map((m, k) => {
                          const r = servos.find((x) => x.name === m.resource); const rg = r ? limitsOf(r).range : undefined; const band = rg ? operatingBand(rg.lo, rg.hi) : undefined
                          return (
                            <tr key={k} className="border-t border-line">
                              <td className="py-1 pr-2"><select className="input" aria-label={`${i + 1}단계 관절 ${k + 1}`} value={m.resource} onChange={(e) => setStep(i, (s) => ({ ...s, moves: s.moves.map((x, n) => (n === k ? { ...x, resource: e.target.value } : x)) }))}>
                                {!r && <option value={m.resource}>{m.resource} (없음)</option>}{servos.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}</select></td>
                              <td className="py-1 pr-2"><label className="flex items-center gap-1 text-xs text-muted">목표<input className="input !w-20" type="number" aria-label={`${i + 1}단계 ${m.resource} 목표 각도`} value={m.to_deg} onChange={(e) => { const n = num(e.target.value); if (n !== null) setStep(i, (s) => ({ ...s, moves: s.moves.map((x, n2) => (n2 === k ? { ...x, to_deg: n } : x)) })) }} />°</label></td>
                              <td className="py-1 pr-2"><label className="flex items-center gap-1 text-xs text-muted">속도<input className="input !w-20" type="number" aria-label={`${i + 1}단계 ${m.resource} 속도`} placeholder="기본" value={m.speed_dps ?? ''} onChange={(e) => { const n = num(e.target.value); setStep(i, (s) => ({ ...s, moves: s.moves.map((x, n2) => { if (n2 !== k) return x; const { speed_dps: _omit, ...rest } = x; void _omit; return n === null || n <= 0 ? rest : { ...rest, speed_dps: n } }) })) }} />°/s</label></td>
                              <td className="py-1 text-[11px] text-muted">{rg ? `하드 ${Math.round(rg.lo)}~${Math.round(rg.hi)}° · 운영 ${Math.round(band!.lo)}~${Math.round(band!.hi)}°` : '한계 미정'}</td>
                              <td className="py-1 text-right"><button className="text-muted hover:text-err" aria-label={`${i + 1}단계 ${m.resource} 이동 삭제`} onClick={() => setStep(i, (s) => ({ ...s, moves: s.moves.filter((_, n) => n !== k) }))}><Trash2 size={13} /></button></td>
                            </tr>)
                        })}
                      </tbody></table>
                      <button className="btn mt-2 text-xs" disabled={servos.length === 0} onClick={() => setStep(i, (s) => ({ ...s, moves: [...s.moves, { resource: servos[0]!.name, to_deg: 0 }] }))}><Plus size={12} />관절 추가</button>
                    </li>))}
                </ol>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button className="btn" onClick={() => setCap((c) => ({ ...c, steps: [...c.steps, { name: `${c.steps.length + 1}단계`, moves: [] }] }))}><Plus size={14} />단계 추가</button>
                  <button className="btn" disabled={!canCapture} title={canCapture ? 'Mock 로봇의 지금 관절 각도를, 직전 단계와 달라진 관절만 새 단계로 저장합니다' : 'Machine이 Online이고 Control에서 서보를 움직인 뒤 사용하세요'} onClick={captureNew}><Camera size={14} />현재 자세를 새 단계로</button>
                  <span className="text-[11px] text-muted" role="status" data-testid="capture-note">{capNote || (canCapture ? '3D/Control에서 로봇을 원하는 자세로 만든 뒤 눌러 보세요.' : 'Online Machine에서만 사용할 수 있습니다.')}</span>
                </div>
              </section>

              {issues.length > 0 && (
                <ul role="alert" aria-label="동작 검증" className="space-y-0.5 rounded border border-line bg-panel p-3 text-xs">
                  {issues.map((i, n) => <li key={n} className={i.severity === 'error' ? 'text-err' : 'text-amber-800'}>{i.severity === 'error' ? '오류' : '경고'} · {i.message.replace(`동작 "${cap.name}": `, '')}</li>)}
                </ul>)}

              <section ref={simRef} className="card scroll-mt-4 p-4" aria-label="시뮬레이션">
                <div className="mb-3 flex items-center gap-2">
                  <h3 className="text-sm font-semibold">시뮬레이션 (저장하지 않은 정의도 미리 재생)</h3>
                  <span className="text-xs text-muted">총 {plan ? (plan.durationMs / 1000).toFixed(1) : 0}초 · {plan?.steps.length ?? 0}단계</span>
                  <span className="ml-auto flex items-center gap-1">
                    <select className="input !w-20" aria-label="재생 배속" value={rate} onChange={(e) => setRate(Number(e.target.value))}>{[1, 2, 4].map((x) => <option key={x} value={x}>{x}x</option>)}</select>
                    <button className="btn" aria-pressed={poseMode} aria-label="3D 자세 만들기" title="3D에서 부품을 끌어 관절을 돌려 자세를 만들고 단계로 저장합니다" onClick={() => { setPoseMode((v) => !v); setPlaying(false) }}><Hand size={14} />자세 만들기</button>
                    <button className="btn btn-primary" aria-label={playing ? '일시정지' : '재생'} disabled={poseMode || !plan || plan.durationMs === 0} onClick={() => { if (finished) setT(0); setPlaying((p) => !p); simRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? '일시정지' : '재생'}</button>
                    <button className="btn" aria-label="처음으로" onClick={() => { setPlaying(false); setT(0) }}><RotateCcw size={14} /></button>
                  </span>
                </div>
                {plan && frame && <div className="mb-3 h-72 overflow-hidden rounded border border-line" aria-label="3D 시뮬레이션 미리보기">
                  <SceneCanvas config={ex.config} overrides={{}} jointAngles={poseMode ? editPose : frame.pose} selected={poseMode ? dragJoint : null} mode="monitor" prefs={{ grid: true, frames: false, names: false, shapes: true, shapeOpacity: 1 }}
                    visuals={visuals} loadMesh={loadMesh} fitSignal={1} onSelect={() => {}} onGestureStart={() => {}} onTranslate={() => {}} {...(poseMode ? { onJointDrag } : {})} /></div>}
                {poseMode && (
                  <div className="mb-3 rounded border border-line bg-bg p-3 text-sm" aria-label="자세 만들기 패널">
                    <p className="text-xs text-muted">3D에서 부품을 <b>눌러 끌면</b> 그 부품을 움직이는 관절이 돌아갑니다(하드 한계 밖으로는 안 돌아감). 원하는 자세가 되면 새 단계로 저장하세요. 배경을 끌면 시점이 돌아갑니다.</p>
                    <ul className="mt-2 flex flex-wrap gap-2" aria-label="편집 중인 자세" data-testid="edit-pose">
                      {posed.length === 0 && <li className="text-xs text-muted">아직 돌린 관절이 없습니다.</li>}
                      {posed.map(([j, v]) => { const r = servos.find((x) => x.name === j); const rg = r ? limitsOf(r).range : undefined; const band = rg ? operatingBand(rg.lo, rg.hi) : undefined; const warn = band && (v < band.lo || v > band.hi)
                        return <li key={j} className={`rounded border px-2 py-0.5 text-xs ${warn ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-line bg-panel'}`} title={warn ? '운영 한계 밖(하드 한계 안)' : undefined}><b>{j}</b> {v}°</li> })}
                    </ul>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn btn-primary" disabled={posed.length === 0 || !cap} onClick={() => { if (!cap) return; const moves = captureMoves(ex.config, cap, editPose); if (moves.length === 0) { setCapNote('직전 단계와 같은 자세입니다.'); return } setCap((c) => ({ ...c, steps: [...c.steps, { name: `${c.steps.length + 1}단계 (3D)`, moves }] })); setCapNote(`${moves.length}개 관절을 새 단계로 저장했습니다.`) }}><Camera size={14} />이 자세를 새 단계로</button>
                      <button className="btn" disabled={!plan} onClick={() => plan && setEditPose({ ...(plan.frames[plan.frames.length - 1]?.pose ?? {}) })}>마지막 단계 자세 불러오기</button>
                      <button className="btn" disabled={!canCapture} onClick={() => setEditPose({ ...current })}>로봇 현재 자세 불러오기</button>
                      <button className="btn" onClick={() => setEditPose({})}>자세 초기화</button>
                      {capNote && <span className="self-center text-[11px] text-muted" role="status">{capNote}</span>}
                    </div>
                  </div>)}
                {plan && frame && <CapabilityPlayer config={ex.config} plan={plan} step={frame.step} pose={frame.pose} status={status} />}
                <p className="mt-2 text-[11px] text-muted" data-testid="sim-time">경과 {(t / 1000).toFixed(1)}초. 시뮬레이션은 브라우저에서 계산만 하며 Mock 로봇에는 명령을 보내지 않습니다(실행은 Control → Actions).</p>
              </section>
            </div>)}
        </div>

        <section aria-label="관절 한계" className="card p-4">
          <h3 className="mb-1 text-sm font-semibold">관절 한계 (servo)</h3>
          <p className="mb-2 text-xs text-muted">하드 각도 범위는 MJCF에서 가져온 값이 기본입니다. 데이터시트·측정값이 있으면 직접 지정(우선 적용)하세요. 속도 한계는 MJCF에 없어 직접 입력해야 합니다.</p>
          {servos.length === 0 ? <p className="text-sm text-muted">servo 리소스가 없습니다.</p> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-1">관절</th><th>하드 범위(°)</th><th>출처</th><th>직접 지정 최소/최대</th><th>최대 속도(°/s)</th></tr></thead>
              <tbody>{servos.map((r) => {
                const lim = limitsOf(r); const own = (r.attributes as { limits?: { range_deg?: [number, number] } }).limits?.range_deg
                const setLimits = (patch: Record<string, unknown>) => edit((c) => updateResource(c, r.name, (x) => {
                  const cur = ((x.attributes as Record<string, unknown>).limits ?? {}) as Record<string, unknown>
                  const next = { ...cur, ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
                  if (Object.keys(next).length === 0) delete (x.attributes as Record<string, unknown>).limits; else (x.attributes as Record<string, unknown>).limits = next
                }))
                return (
                  <tr key={r.name} className="border-t border-line">
                    <td className="py-1 font-medium">{r.name}</td>
                    <td>{lim.range ? `${Math.round(lim.range.lo * 10) / 10} ~ ${Math.round(lim.range.hi * 10) / 10}` : '—'}</td>
                    <td className="text-xs text-muted">{lim.range ? ({ limits: '직접 지정', mjcf: 'MJCF', attributes: 'servo 속성' })[lim.range.source] : '없음'}</td>
                    <td><span className="flex items-center gap-1">
                      <input className="input !w-20" type="number" aria-label={`${r.name} 하드 최소`} value={own?.[0] ?? ''} placeholder="최소" onChange={(e) => { const n = num(e.target.value); const hi = own?.[1] ?? lim.range?.hi; setLimits({ range_deg: n === null || hi === undefined ? undefined : [n, hi] }) }} />
                      <input className="input !w-20" type="number" aria-label={`${r.name} 하드 최대`} value={own?.[1] ?? ''} placeholder="최대" onChange={(e) => { const n = num(e.target.value); const lo = own?.[0] ?? lim.range?.lo; setLimits({ range_deg: n === null || lo === undefined ? undefined : [lo, n] }) }} /></span></td>
                    <td><input className="input !w-24" type="number" min={1} aria-label={`${r.name} 최대 속도`} value={lim.maxSpeedDps ?? ''} placeholder="미정" onChange={(e) => { const n = num(e.target.value); setLimits({ max_speed_dps: n !== null && n > 0 ? n : undefined }) }} /></td>
                  </tr>)
              })}</tbody></table>)}
        </section>
      </div>
    </div>
  )
}
