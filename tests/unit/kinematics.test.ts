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
