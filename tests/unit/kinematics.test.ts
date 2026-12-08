import { describe, expect, it } from 'vitest'
import { jointAnglesFromStates } from '@/domain/capability'
import { jointAxisOf, worldPoses } from '@/domain/graphs/frame'
import type { MachineConfig } from '@/domain/models/config'

const cfg = (): MachineConfig => ({
  components: [
    { name: 'neck', api: 'rdk:component:servo', model: 'fake', attributes: { min_angle_deg: 0, max_angle_deg: 120, mjcf: { joint_type: 'hinge', axis: [0, 0, 1], range_deg: [-60, 60], zero_offset_deg: -60 } }, frame: { parent: 'world' } },
    { name: 'head', api: 'rdk:component:generic', model: 'fake', attributes: {}, frame: { parent: 'neck', translation: { x: 100, y: 0, z: 0 } } },
  ], services: [], modules: [],
} as unknown as MachineConfig)

describe('정기구학 🧪', () => {
  it('관절 각도 0이면 기준 자세 그대로', () => {
    expect(worldPoses(cfg()).get('head')!.p.map(Math.round)).toEqual([100, 0, 0])
  })
  it('z축 90° 회전하면 자식이 (0,100,0)으로 돈다', () => {
    const p = worldPoses(cfg(), {}, { neck: 90 }).get('head')!.p
    expect([Math.round(p[0]), Math.round(p[1]), Math.round(p[2])]).toEqual([0, 100, 0])
  })
  it('회전축 없는 리소스에는 각도가 무시된다', () => {
    const p = worldPoses(cfg(), {}, { head: 90 }).get('head')!.p
    expect(p.map(Math.round)).toEqual([100, 0, 0])
    expect(jointAxisOf(cfg().components[1]!)).toBeNull()
  })
  it('servo 상태 각도 → 관절 각도(오프셋 반영)', () => {
    // servo 60 = 관절 0°(범위 중앙), servo 0 = -60°
    expect(jointAnglesFromStates(cfg(), { neck: { kind: 'servo', angle: 60 } })).toEqual({ neck: 0 })
    expect(jointAnglesFromStates(cfg(), { neck: { kind: 'servo', angle: 0 } })).toEqual({ neck: -60 })
  })
})

describe('Mock servo 초기 자세', () => {
  it('MJCF 관절은 기준 자세(관절 0°)에서 시작한다', async () => {
    const { MockRuntime } = await import('@/runtime/mock-runtime')
    const rt = new MockRuntime({ tickMs: 1_000_000 })
    rt.start(cfg())
    expect((rt.getStates() as Record<string, { angle: number }>).neck!.angle).toBe(60)
  })
})

import { jointFrame, jointOf, signedAngleDeg } from '@/domain/graphs/frame'
describe('3D 관절 끌기 계산', () => {
  it('비관절 부품을 끌면 가장 가까운 조상 관절이 선택된다', () => {
    expect(jointOf(cfg(), 'head')).toBe('neck')
    expect(jointOf(cfg(), 'neck')).toBe('neck')
    expect(jointOf(cfg(), 'nope')).toBeNull()
  })
  it('관절의 월드 축·중심', () => {
    const f = jointFrame(cfg(), 'neck', { neck: 90 })!
    expect(f.axis.map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, 1])
    expect(f.pivot).toEqual([0, 0, 0])
  })
  it('축 둘레 부호 있는 각도 — +x에서 +y로 가면 +90°(z축)', () => {
    expect(Math.round(signedAngleDeg([0, 0, 1], [1, 0, 0], [0, 1, 0]))).toBe(90)
    expect(Math.round(signedAngleDeg([0, 0, 1], [1, 0, 0], [0, -1, 0]))).toBe(-90)
    expect(Math.round(signedAngleDeg([0, 0, 1], [1, 0, 0], [-1, 0, 0]))).toBe(180)
  })
})
