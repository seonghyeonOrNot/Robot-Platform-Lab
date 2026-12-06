import { describe, expect, it } from 'vitest'
import { capabilitiesOf, captureMoves, jointDegOf, jointsOf, limitsOf, operatingBand, planCapability, removeCapability, servoAngleOf, upsertCapability, validateCapabilities, type Capability } from '@/domain/capability'
import { removeResource, renameResource } from '@/domain/models/config-ops'
import { validateConfig } from '@/domain/validation/config'
import { importMjcf } from '@/domain/mjcf'
import type { MachineConfig, ResourceConfig } from '@/domain/models/config'

const servo = (name: string, attributes: Record<string, unknown> = {}): ResourceConfig => ({ name, api: 'rdk:component:servo', model: 'rdk:builtin:fake', attributes })
// head_yaw: MJCF 범위 -160..160° → 서보 0..320°(오프셋 -160)
const yaw = servo('head_yaw', { min_angle_deg: 0, max_angle_deg: 320, mjcf: { range_deg: [-160, 160], zero_offset_deg: -160 } })
const pitch = servo('neck_pitch', { limits: { range_deg: [-20, 65], max_speed_dps: 90 } })
const cfg = (caps: Capability[] = [], extra: ResourceConfig[] = []): MachineConfig => ({ components: [yaw, pitch, ...extra], services: [], modules: [], ...(caps.length ? { capabilities: caps } : {}) } as MachineConfig)
/** 고개 젓기: 1) 왼쪽 30° 2) 오른쪽 30° 3) 정면 */
const shake = (to: [number, number, number] = [-30, 30, 0]): Capability => ({
  name: 'head_shake', source: 'mjcf',
  steps: [{ name: '왼쪽', moves: [{ resource: 'head_yaw', to_deg: to[0] }] }, { name: '오른쪽', moves: [{ resource: 'head_yaw', to_deg: to[1] }], hold_ms: 200 }, { name: '정면', moves: [{ resource: 'head_yaw', to_deg: to[2] }] }],
})

describe('limitsOf', () => {
  it('직접 지정 > MJCF > servo 속성 순으로 하드 범위를 고른다', () => {
    expect(limitsOf(yaw).range).toEqual({ lo: -160, hi: 160, source: 'mjcf' })
    expect(limitsOf(pitch).range).toEqual({ lo: -20, hi: 65, source: 'limits' })
    expect(limitsOf(servo('s', { min_angle_deg: 0, max_angle_deg: 180 })).range).toEqual({ lo: 0, hi: 180, source: 'attributes' })
    expect(limitsOf(servo('x')).range).toBeUndefined()
  })
  it('관절 각도 ↔ servo 각도 변환(오프셋)과 속도 한계', () => {
    const l = limitsOf(yaw)
    expect(servoAngleOf(l, -30)).toBe(130); expect(jointDegOf(l, 130)).toBe(-30)
    expect(limitsOf(pitch).maxSpeedDps).toBe(90)
  })
  it('운영 한계는 중앙 기준 80%', () => { expect(operatingBand(-100, 100)).toEqual({ lo: -80, hi: 80 }) })
})

describe('validateCapabilities (단계별)', () => {
  const codes = (c: MachineConfig) => validateCapabilities(c).map((i) => `${i.severity}:${i.code}`)
  it('모든 단계가 하드 한계 안이면 통과', () => { expect(codes(cfg([shake()]))).toEqual([]) })
  it('하드 한계를 넘으면 오류(몇 단계인지 알려 줌), 운영 한계(80%)만 넘으면 경고', () => {
    const bad = validateCapabilities(cfg([shake([-30, 170, 0])]))
    expect(bad.map((i) => i.code)).toEqual(['CAP_OUT_OF_HARD']); expect(bad[0]!.message).toContain('2단계')
    expect(codes(cfg([shake([-30, 150, 0])]))).toEqual(['warning:CAP_OUT_OF_OPERATING'])
  })
  it('없는 관절·서보가 아닌 리소스·숫자 아님·빈 동작', () => {
    const one = (m: object): Capability => ({ name: 'x', source: 'manual', steps: [{ moves: [m as never] }] })
    expect(codes(cfg([one({ resource: 'nope', to_deg: 0 })]))).toContain('error:CAP_JOINT_MISSING')
    expect(codes(cfg([one({ resource: 'cam', to_deg: 0 })], [{ name: 'cam', api: 'rdk:component:camera', model: 'x', attributes: {} }]))).toContain('warning:CAP_NOT_JOINT')
    expect(codes(cfg([one({ resource: 'head_yaw', to_deg: 'abc' })]))).toContain('error:CAP_VALUE')
    expect(codes(cfg([{ name: 'e', source: 'manual', steps: [] }]))).toEqual(['warning:CAP_EMPTY'])
  })
  it('하드 속도 한계 초과는 오류, 한계를 모르면 경고, 출처 추정은 경고', () => {
    const nod: Capability = { name: 'nod', source: 'manual', steps: [{ moves: [{ resource: 'neck_pitch', to_deg: 20, speed_dps: 120 }] }] }
    expect(codes(cfg([nod]))).toContain('error:CAP_SPEED_OVER')
    expect(codes(cfg([{ name: 'u', source: 'manual', steps: [{ moves: [{ resource: 'x1', to_deg: 5 }] }] }], [servo('x1')]))).toContain('warning:CAP_NO_LIMIT')
    expect(codes(cfg([{ ...shake(), source: 'estimate' }]))).toEqual(['warning:CAP_SOURCE_ESTIMATE'])
  })
  it('이름 형식·중복, validateConfig에 연결', () => {
    expect(codes(cfg([{ ...shake(), name: 'a b' }]))).toEqual(['error:CAP_NAME'])
    expect(codes(cfg([shake(), shake()]))).toContain('error:CAP_NAME_DUP')
    expect(validateConfig(cfg([shake([-30, 170, 0])])).some((i) => i.code === 'CAP_OUT_OF_HARD')).toBe(true)
  })
})

describe('편집 연산', () => {
  it('upsert/remove, 리소스 삭제·이름 변경 추종', () => {
    let c = upsertCapability(cfg(), shake())
    c = upsertCapability(c, { ...shake(), description: 'x' })
    expect(capabilitiesOf(c)).toHaveLength(1); expect(jointsOf(capabilitiesOf(c)[0]!)).toEqual(['head_yaw'])
    expect(jointsOf(capabilitiesOf(renameResource(c, 'head_yaw', 'yaw2'))[0]!)).toEqual(['yaw2'])
    expect(capabilitiesOf(removeResource(c, 'head_yaw'))[0]!.steps.every((s) => s.moves.length === 0)).toBe(true)
    expect('capabilities' in removeCapability(c, 'head_shake')).toBe(false)
  })
})

describe('planCapability (순서대로 시뮬레이션)', () => {
  const c = cfg([shake()]); const cap = capabilitiesOf(c)[0]!
  const plan = planCapability(c, cap, {}, { speedDps: 60, tickMs: 100 })
  it('단계는 정의한 순서대로 실행되고 단계별 시간 구간이 이어진다', () => {
    expect(plan.steps.map((s) => s.name)).toEqual(['왼쪽', '오른쪽', '정면'])
    // 시작 0° → -30°(0.5s) → +30°(1.0s, +hold 0.2s) → 0°(0.5s)
    expect(plan.steps.map((s) => [s.startMs, s.endMs])).toEqual([[0, 500], [500, 1700], [1700, 2200]])
    expect(plan.durationMs).toBe(2200)
    expect(plan.steps[1]!.moves[0]).toMatchObject({ from: -30, to: 30, speed: 60, durationMs: 1000 })
  })
  it('프레임: 각도가 단계 순서대로 변하고 틱당 이동량이 속도를 넘지 않는다', () => {
    const ys = plan.frames.map((f) => f.pose.head_yaw!)
    expect(Math.min(...ys)).toBeCloseTo(-30, 6); expect(Math.max(...ys)).toBeCloseTo(30, 6); expect(ys.at(-1)).toBeCloseTo(0, 6)
    for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i]! - ys[i - 1]!)).toBeLessThanOrEqual(60 * 0.1 + 1e-9)
    expect(plan.frames.filter((f) => f.phase === 'hold').length).toBe(2)
    expect(plan.frames.map((f) => f.step)).toEqual([...plan.frames.map((f) => f.step)].sort((a, b) => a - b)) // 단계 번호는 줄지 않는다
  })
  it('한 단계 안의 여러 관절은 동시에 움직이고 각자 속도로 도착한다', () => {
    const nodShake: Capability = { name: 'both', source: 'manual', steps: [{ moves: [{ resource: 'head_yaw', to_deg: 30 }, { resource: 'neck_pitch', to_deg: 30 }] }] }
    const p = planCapability(cfg([nodShake]), nodShake, { head_yaw: 0, neck_pitch: 0 }, { tickMs: 100 })
    const m = p.steps[0]!.moves
    expect(m.find((x) => x.resource === 'head_yaw')!.durationMs).toBe(500) // 60°/s
    expect(m.find((x) => x.resource === 'neck_pitch')!.durationMs).toBe(333) // 단계에 속도가 없으면 하드 한계 90°/s(기본 60°/s는 아무 값도 없을 때만)
  })
  it('repeat는 단계를 반복해 펼치고 현재 위치에서 시작한다', () => {
    const p = planCapability(c, { ...cap, repeat: 2 }, { head_yaw: 30 }, { tickMs: 100 })
    expect(p.steps).toHaveLength(6); expect(p.steps[3]!.round).toBe(1)
    expect(p.frames[1]!.pose.head_yaw).toBeLessThan(30)
  })
})

describe('MJCF 가져오기 결과와의 연동', () => {
  it('가져온 servo의 range가 동작 검증의 하드 한계가 된다', () => {
    const r = importMjcf(`<mujoco><compiler angle="radian"/><worldbody><body name="b"><freejoint name="fb"/><body name="h"><joint name="head_yaw" range="-2.7925 2.7925"/></body></body></worldbody></mujoco>`)
    const base = { components: r.components, services: [], modules: [] }
    expect(validateCapabilities({ ...base, capabilities: [shake()] } as MachineConfig)).toEqual([])
    expect(validateCapabilities({ ...base, capabilities: [shake([-170, 30, 0])] } as MachineConfig)[0]!.code).toBe('CAP_OUT_OF_HARD')
  })
})

describe('기본 시작점', () => {
  it('0°가 범위 안이면 기준 자세 0°에서, 밖이면 범위 중앙에서 시작한다', () => {
    const c: Capability = { name: 'p', source: 'estimate', steps: [{ moves: [{ resource: 'head_yaw', to_deg: 10 }, { resource: 'neck_pitch', to_deg: 10 }] }] }
    const first = planCapability(cfg([c]), c).frames[0]!.pose
    expect(first.head_yaw).toBe(0)
    const shifted = servo('knee', { limits: { range_deg: [20, 100] } })
    const k: Capability = { name: 'k', source: 'estimate', steps: [{ moves: [{ resource: 'knee', to_deg: 50 }] }] }
    expect(planCapability(cfg([k], [shifted]), k).frames[0]!.pose.knee).toBe(60)
  })
})

describe('captureMoves (현재 자세 저장)', () => {
  const c = (): Capability => shake([30, -30, 0])
  it('기준 자세와 같으면 아무것도 만들지 않는다', () => {
    expect(captureMoves(cfg([c()]), { name: 'x', source: 'estimate', steps: [] }, { head_yaw: 0.2 })).toEqual([])
  })
  it('직전 단계까지의 누적 자세와 달라진 관절만, 소수 첫째 자리로 담는다', () => {
    const cap = c()
    // 3단계 뒤 누적: head_yaw=0, neck_pitch=기준 0 → 지금 head_yaw=12.34, neck_pitch=0
    expect(captureMoves(cfg([cap]), cap, { head_yaw: 12.34, neck_pitch: 0 })).toEqual([{ resource: 'head_yaw', to_deg: 12.3 }])
  })
  it('atStep을 주면 그 단계 직전 누적과 비교한다', () => {
    const cap = c()
    expect(captureMoves(cfg([cap]), cap, { head_yaw: 30 }, 1)).toEqual([]) // 1단계 뒤 = 30° → 같음
    expect(captureMoves(cfg([cap]), cap, { head_yaw: 30 }, 0)).toEqual([{ resource: 'head_yaw', to_deg: 30 }]) // 시작(0°)과 다름
  })
})
