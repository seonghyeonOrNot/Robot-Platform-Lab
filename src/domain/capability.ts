import { allResources } from './graphs/dependency'
import { jointAxisOf } from './graphs/frame'
import { typeOfApi, type MachineConfig, type ResourceConfig } from './models/config'

/**
 * Capability = 로봇이 하는 "동작"의 정의 (예: head_shake = head_yaw를 ±30°, 60°/s로 왕복).
 * 🧪 학습용 설계(Viam에서 확인된 개념 아님 🟡). 설정의 선택 필드 `capabilities`로 저장한다.
 *
 * 수치는 세 층으로 나눠 다룬다:
 *  1) 하드 한계  — 부품이 물리적으로 허용하는 값(MJCF range, 데이터시트). 넘으면 오류.
 *  2) 운영 한계  — 하드 한계의 OPERATING_RATIO(80%)만 쓰는 안전 여유. 넘으면 경고.
 *  3) 동작 정의  — 이 동작이 실제로 쓰는 범위·속도. 항상 하드 한계 안이어야 한다.
 * 모든 수치에는 출처(source)를 붙인다. 시뮬레이션(MJCF) 값은 실물에서 검증해야 한다.
 */
export const LIMIT_SOURCES = ['mjcf', 'datasheet', 'manual', 'estimate'] as const
export type LimitSource = (typeof LIMIT_SOURCES)[number]
export const SOURCE_LABEL: Record<LimitSource, string> = { mjcf: 'MJCF', datasheet: '데이터시트', manual: '직접 측정/지정', estimate: '추정' }

export const OPERATING_RATIO = 0.8
export const DEFAULT_SPEED_DPS = 60
export const JOINT_TYPES = ['servo']

/** 한 단계에서 관절 하나를 목표 각도(관절 각도, °)로 보낸다. speed_dps 생략 시 기본/한계 속도. */
export interface CapabilityMove { resource: string; to_deg: number; speed_dps?: number }
/** 한 단계 = 동시에 움직이는 moves. 모든 moves가 끝나면 hold_ms 만큼 유지한 뒤 다음 단계로 넘어간다. */
export interface CapabilityStep { name?: string; moves: CapabilityMove[]; hold_ms?: number }
/** 동작 = 순서 있는 단계 목록(1→2→3…). repeat번 반복. source는 이 수치들의 출처. */
export interface Capability { name: string; description?: string; source: LimitSource; steps: CapabilityStep[]; repeat?: number }

/** 동작이 건드리는 관절(처음 등장하는 순서). */
export const jointsOf = (cap: Capability) => [...new Set(cap.steps.flatMap((s) => s.moves.map((m) => m.resource)))]

export function capabilitiesOf(config: MachineConfig): Capability[] {
  const raw = (config as Record<string, unknown>).capabilities
  if (!Array.isArray(raw)) return []
  return raw.filter((c): c is Capability => !!c && typeof c.name === 'string' && Array.isArray(c.steps))
    .map((c) => ({ ...c, source: LIMIT_SOURCES.includes(c.source) ? c.source : 'estimate', steps: c.steps.map((st) => ({ ...st, moves: Array.isArray(st.moves) ? st.moves.filter((m) => m && typeof m.resource === 'string') : [] })) }))
}
export function withCapabilities(config: MachineConfig, caps: Capability[]): MachineConfig {
  const next = { ...config } as MachineConfig & { capabilities?: Capability[] }
  if (caps.length === 0) delete next.capabilities; else next.capabilities = caps
  return next
}
export const upsertCapability = (c: MachineConfig, cap: Capability) => {
  const list = capabilitiesOf(c); const i = list.findIndex((x) => x.name === cap.name)
  return withCapabilities(c, i >= 0 ? list.map((x, k) => (k === i ? cap : x)) : [...list, cap])
}
export const removeCapability = (c: MachineConfig, name: string) => withCapabilities(c, capabilitiesOf(c).filter((x) => x.name !== name))
const mapMoves = (c: MachineConfig, fn: (m: CapabilityMove) => CapabilityMove | null) =>
  withCapabilities(c, capabilitiesOf(c).map((x) => ({ ...x, steps: x.steps.map((st) => ({ ...st, moves: st.moves.map(fn).filter((m): m is CapabilityMove => m !== null) })) })))
const touches = (c: MachineConfig, name: string) => capabilitiesOf(c).some((x) => x.steps.some((st) => st.moves.some((m) => m.resource === name)))
/** 리소스를 지우면 동작 단계에서도 그 관절 이동을 뺀다(비게 된 단계는 남겨 경고로 알린다). */
export const pruneCapabilityResource = (c: MachineConfig, name: string) => (touches(c, name) ? mapMoves(c, (m) => (m.resource === name ? null : m)) : c)
export const renameCapabilityResource = (c: MachineConfig, oldName: string, newName: string) => (touches(c, oldName) ? mapMoves(c, (m) => (m.resource === oldName ? { ...m, resource: newName } : m)) : c)

// ───────── 관절 한계 해석 ─────────
export interface JointLimits {
  resource: string
  /** 하드 각도 범위(관절 각도, °). 모르면 undefined */
  range?: { lo: number; hi: number; source: 'limits' | 'mjcf' | 'attributes' }
  /** 하드 최대 속도(°/s). 모르면 undefined */
  maxSpeedDps?: number
  /** 관절 각도 → 앱 servo 각도 변환용 오프셋: servoAngle = jointDeg - offset */
  offset: number
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) ? [v[0], v[1]] : undefined)

/** 우선순위: attributes.limits.range_deg(직접 지정) > attributes.mjcf.range_deg(MJCF) > servo의 min/max_angle_deg. */
export function limitsOf(r: ResourceConfig): JointLimits {
  const a = (r.attributes ?? {}) as Record<string, unknown>
  const lim = (a.limits ?? {}) as Record<string, unknown>
  const mj = (a.mjcf ?? {}) as Record<string, unknown>
  const offset = isNum(mj.zero_offset_deg) ? mj.zero_offset_deg : 0
  const own = pair(lim.range_deg), fromMj = pair(mj.range_deg)
  let range: JointLimits['range']
  if (own) range = { lo: own[0], hi: own[1], source: 'limits' }
  else if (fromMj) range = { lo: fromMj[0], hi: fromMj[1], source: 'mjcf' }
  else if (isNum(a.min_angle_deg) && isNum(a.max_angle_deg)) range = { lo: a.min_angle_deg, hi: a.max_angle_deg, source: 'attributes' }
  return { resource: r.name, range, ...(isNum(lim.max_speed_dps) ? { maxSpeedDps: lim.max_speed_dps } : {}), offset }
}
export const servoAngleOf = (l: JointLimits, jointDeg: number) => jointDeg - l.offset
export const jointDegOf = (l: JointLimits, servoAngle: number) => servoAngle + l.offset

/** 운영 한계: 하드 범위 중앙 기준으로 OPERATING_RATIO만큼만 쓰는 구간. */
export function operatingBand(lo: number, hi: number, ratio = OPERATING_RATIO) {
  const c = (lo + hi) / 2, h = ((hi - lo) / 2) * ratio
  return { lo: c - h, hi: c + h }
}

// ───────── 검증 ─────────
export type CapabilityIssueCode =
  | 'CAP_NAME' | 'CAP_NAME_DUP' | 'CAP_EMPTY' | 'CAP_JOINT_MISSING' | 'CAP_NOT_JOINT' | 'CAP_VALUE'
  | 'CAP_OUT_OF_HARD' | 'CAP_OUT_OF_OPERATING' | 'CAP_SPEED_OVER' | 'CAP_NO_LIMIT' | 'CAP_SOURCE_ESTIMATE'
export interface CapabilityIssue { code: CapabilityIssueCode; severity: 'error' | 'warning'; resource?: string; capability?: string; message: string }

const NAME_RE = /^[A-Za-z0-9_-]+$/
const f = (n: number) => `${Math.round(n * 10) / 10}°`

export function validateCapabilities(config: MachineConfig): CapabilityIssue[] {
  const caps = capabilitiesOf(config)
  if (caps.length === 0) return []
  const out: CapabilityIssue[] = []
  const res = allResources(config)
  const seen = new Set<string>()
  for (const cap of caps) {
    const push = (code: CapabilityIssueCode, severity: 'error' | 'warning', m: string, resource?: string) =>
      out.push({ code, severity, capability: cap.name, ...(resource ? { resource } : {}), message: `동작 "${cap.name}": ${m}` })
    if (!NAME_RE.test(cap.name)) push('CAP_NAME', 'error', '이름은 영문·숫자·-·_ 만 사용할 수 있습니다.')
    if (seen.has(cap.name)) push('CAP_NAME_DUP', 'error', '이름이 중복됩니다.')
    seen.add(cap.name)
    if (cap.steps.length === 0 || cap.steps.every((s) => s.moves.length === 0)) push('CAP_EMPTY', 'warning', '이동할 관절이 있는 단계가 없습니다.')
    let estimated = false
    cap.steps.forEach((st, i) => {
      const at = `${i + 1}단계${st.name ? `(${st.name})` : ''}`
      if (st.moves.length === 0) push('CAP_EMPTY', 'warning', `${at}에 관절 이동이 없습니다.`)
      for (const m of st.moves) {
        const r = res.find((x) => x.name === m.resource)
        if (!r) { push('CAP_JOINT_MISSING', 'error', `${at}: 관절 "${m.resource}"이(가) 존재하지 않습니다.`, m.resource); continue }
        if (!JOINT_TYPES.includes(typeOfApi(r.api))) push('CAP_NOT_JOINT', 'warning', `${at}: "${m.resource}"은(는) 서보가 아니라 실행할 수 없습니다(${typeOfApi(r.api)}).`, m.resource)
        if (!isNum(m.to_deg)) { push('CAP_VALUE', 'error', `${at}: ${m.resource}의 목표 각도가 숫자가 아닙니다.`, m.resource); continue }
        const lim = limitsOf(r)
        if (!lim.range) push('CAP_NO_LIMIT', 'warning', `${at}: ${m.resource}의 하드 각도 한계를 알 수 없어 검사하지 못했습니다(MJCF range나 attributes.limits.range_deg를 지정하세요).`, m.resource)
        else {
          const { lo, hi } = lim.range
          if (m.to_deg < lo - 1e-9 || m.to_deg > hi + 1e-9) push('CAP_OUT_OF_HARD', 'error', `${at}: ${m.resource} 목표 ${f(m.to_deg)}가 하드 한계 ${f(lo)}~${f(hi)}를 벗어납니다.`, m.resource)
          else {
            const b = operatingBand(lo, hi)
            if (m.to_deg < b.lo - 1e-9 || m.to_deg > b.hi + 1e-9) push('CAP_OUT_OF_OPERATING', 'warning', `${at}: ${m.resource} 목표 ${f(m.to_deg)}가 운영 한계(하드의 ${OPERATING_RATIO * 100}%) ${f(b.lo)}~${f(b.hi)}를 넘습니다.`, m.resource)
          }
        }
        if (isNum(m.speed_dps) && lim.maxSpeedDps !== undefined && m.speed_dps > lim.maxSpeedDps) push('CAP_SPEED_OVER', 'error', `${at}: ${m.resource} 속도 ${m.speed_dps}°/s가 하드 한계 ${lim.maxSpeedDps}°/s를 넘습니다.`, m.resource)
        if (isNum(m.speed_dps) && m.speed_dps <= 0) push('CAP_VALUE', 'error', `${at}: ${m.resource} 속도는 0보다 커야 합니다.`, m.resource)
      }
    })
    if (cap.source === 'estimate') estimated = true
    if (estimated) push('CAP_SOURCE_ESTIMATE', 'warning', '수치의 출처가 "추정"입니다. 데이터시트나 측정으로 확인하세요.')
  }
  return out
}

// ───────── 실행 계획(= 시뮬레이션 타임라인) ─────────
export interface PlanOptions { speedDps?: number; tickMs?: number }
export interface PlanFrame {
  /** 반복을 풀어 만든 단계 번호(0부터) — summaries의 index */
  step: number
  phase: 'move' | 'hold'
  /** 시작 후 경과(ms) */
  t: number
  /** 이 동작이 다루는 모든 관절의 이 시점 각도(°) */
  pose: Record<string, number>
}
export interface PlanStepSummary {
  index: number; stepIndex: number; round: number; name?: string
  startMs: number; endMs: number
  moves: { resource: string; from: number; to: number; speed: number; durationMs: number }[]
}
export interface Plan { frames: PlanFrame[]; steps: PlanStepSummary[]; joints: string[]; tickMs: number; durationMs: number }

/** 관절별 유효 속도 = min(실행 옵션, 단계에서 지정, 하드 한계). 아무 값도 없으면 DEFAULT_SPEED_DPS. */
export function effectiveSpeed(config: MachineConfig, m: CapabilityMove, opt?: number): number {
  const r = allResources(config).find((x) => x.name === m.resource)
  const hard = r ? limitsOf(r).maxSpeedDps : undefined
  const vals = [opt, m.speed_dps, hard].filter((v): v is number => isNum(v) && v > 0)
  return vals.length ? Math.min(...vals) : DEFAULT_SPEED_DPS
}

/**
 * 순수 함수: 동작 → 시간순 상태(프레임). 단계는 정의한 순서대로(1→2→3, repeat번), 한 단계 안의 관절은 동시에 움직인다.
 * 각 관절은 자기 속도로 목표까지 직선 이동하고 먼저 도착하면 기다린다. 모든 이동이 끝나면 hold_ms만큼 유지한다.
 * @param start 시작 각도(관절 각도). 없으면 기준 자세 0°(0이 하드 범위 밖이면 범위 중앙).
 */
export function planCapability(config: MachineConfig, cap: Capability, start: Record<string, number> = {}, opts: PlanOptions = {}): Plan {
  const tickMs = opts.tickMs ?? 200
  const joints = jointsOf(cap)
  const res = allResources(config)
  const cur: Record<string, number> = {}
  for (const j of joints) {
    const r = res.find((x) => x.name === j); const rg = r ? limitsOf(r).range : undefined
    // 기본 시작점 = 기준 자세(관절 0°). Mock 런타임이 시작하는 자세와 같다. 0이 범위 밖이면 범위 중앙.
    cur[j] = start[j] ?? (rg && (rg.lo > 0 || rg.hi < 0) ? (rg.lo + rg.hi) / 2 : 0)
  }
  const frames: PlanFrame[] = [{ step: 0, phase: 'move', t: 0, pose: { ...cur } }]
  const steps: PlanStepSummary[] = []
  const rounds = Math.max(1, Math.round(cap.repeat ?? 1))
  let t = 0; let idx = 0
  for (let round = 0; round < rounds; round++) cap.steps.forEach((st, stepIndex) => {
    const moves = st.moves.filter((m) => isNum(m.to_deg)).map((m) => {
      const speed = effectiveSpeed(config, m, opts.speedDps)
      return { resource: m.resource, from: cur[m.resource]!, to: m.to_deg, speed, durationMs: Math.round((Math.abs(m.to_deg - cur[m.resource]!) / speed) * 1000) }
    })
    const moveMs = Math.max(0, ...moves.map((m) => m.durationMs))
    const hold = Math.max(0, st.hold_ms ?? 0)
    const startMs = t
    const nMove = moveMs > 0 ? Math.ceil(moveMs / tickMs) : 0
    for (let k = 1; k <= nMove; k++) {
      const el = Math.min(moveMs, k * tickMs)
      const pose = { ...cur }
      for (const m of moves) { const d = Math.min(1, m.durationMs === 0 ? 1 : el / m.durationMs); pose[m.resource] = m.from + (m.to - m.from) * d }
      frames.push({ step: idx, phase: 'move', t: startMs + el, pose })
    }
    for (const m of moves) cur[m.resource] = m.to
    const nHold = hold > 0 ? Math.ceil(hold / tickMs) : 0
    for (let k = 1; k <= nHold; k++) frames.push({ step: idx, phase: 'hold', t: startMs + moveMs + Math.min(hold, k * tickMs), pose: { ...cur } })
    t = startMs + moveMs + hold
    steps.push({ index: idx, stepIndex, round, ...(st.name ? { name: st.name } : {}), startMs, endMs: t, moves })
    idx++
  })
  return { frames, steps, joints, tickMs, durationMs: t }
}

/**
 * 런타임 servo 상태(앱 각도) → 관절 각도(°) 맵. 정기구학 입력. 회전축을 가진 관절만 포함한다.
 * jointDeg = servoAngle + zero_offset(MJCF range 하한).
 */
export function jointAnglesFromStates(config: MachineConfig, states: Record<string, { kind: string; angle?: number }> | undefined): Record<string, number> {
  const out: Record<string, number> = {}
  if (!states) return out
  for (const r of allResources(config)) {
    const st = states[r.name]
    if (!st || st.kind !== 'servo' || !isNum(st.angle) || !jointAxisOf(r)) continue
    out[r.name] = jointDegOf(limitsOf(r), st.angle)
  }
  return out
}

/**
 * "현재 자세 저장": 지금 관절 각도(current)와 이 동작의 atStep 직전까지 누적된 자세(시작 = 기준 자세)를 비교해
 * 달라진 관절만 이동으로 만든다. 순수 함수 — 어디서 current를 읽을지는 호출자(UI)가 정한다.
 * @param atStep 이 단계 직전까지 누적(기본: 모든 단계 뒤 = 새 단계로 추가할 때)
 */
export function captureMoves(config: MachineConfig, cap: Capability, current: Record<string, number>, atStep: number = cap.steps.length, tolDeg = 0.5): CapabilityMove[] {
  const res = allResources(config)
  const cum: Record<string, number> = {}
  const rest = (j: string) => { const rg = res.find((x) => x.name === j) ? limitsOf(res.find((x) => x.name === j)!).range : undefined; return rg && (rg.lo > 0 || rg.hi < 0) ? (rg.lo + rg.hi) / 2 : 0 }
  for (const st of cap.steps.slice(0, atStep)) for (const m of st.moves) if (isNum(m.to_deg)) cum[m.resource] = m.to_deg
  const out: CapabilityMove[] = []
  for (const [j, deg] of Object.entries(current)) {
    if (!isNum(deg)) continue
    if (Math.abs(deg - (cum[j] ?? rest(j))) > tolDeg) out.push({ resource: j, to_deg: Math.round(deg * 10) / 10 })
  }
  return out
}
