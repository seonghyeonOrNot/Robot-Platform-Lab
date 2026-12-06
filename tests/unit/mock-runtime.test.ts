import { describe, expect, it } from 'vitest'
import { CATALOG } from '@/domain/models/catalog'
import { addResource, setDependsOn, updateResource } from '@/domain/models/config-ops'
import { emptyConfig, type MachineConfig } from '@/domain/models/config'
import type { RuntimeEvent } from '@/runtime/runtime.interface'
import { MockRuntime } from '@/runtime/mock-runtime'

const def = (t: string) => CATALOG.find((m) => m.api === `rdk:component:${t}`)!
function cfg(): MachineConfig {
  let c = emptyConfig()
  for (const [t, n] of [['board', 'board-1'], ['motor', 'motor-1'], ['servo', 'servo-1'], ['camera', 'camera-1'], ['sensor', 'sensor-1'], ['arm', 'arm-1'], ['gripper', 'gripper-1'], ['base', 'base-1'], ['generic', 'generic-1']] as const)
    c = addResource(c, def(t), n)
  return setDependsOn(c, 'motor-1', ['board-1'])
}
function make() {
  let t = 1_000_000
  const rt = new MockRuntime({ now: () => t })
  const events: RuntimeEvent[] = []
  rt.subscribe((e) => events.push(e))
  const advance = (ms: number, step = 50) => { for (let i = 0; i < ms; i += step) { t += step; rt.tick(step) } }
  const logs = () => events.filter((e): e is Extract<RuntimeEvent, { type: 'log' }> => e.type === 'log')
  return { rt, events, advance, logs }
}
const run = (rt: MockRuntime, resource: string, method: string, args?: Record<string, unknown>) => rt.execute({ resource, method, args })

describe('MockRuntime lifecycle & dependency order', () => {
  it('initializes resources in dependency order and logs each', () => {
    const { rt, logs } = make()
    rt.start(cfg())
    const ready = logs().filter((l) => l.message === 'Resource ready').map((l) => l.source)
    expect(ready.indexOf('board-1')).toBeLessThan(ready.indexOf('motor-1'))
    expect(ready).toHaveLength(9)
    expect(logs()[0]).toMatchObject({ source: 'runtime', message: 'Machine initialized' })
    expect(rt.getState('motor-1')).toMatchObject({ kind: 'motor', status: 'ready' })
  })

  it('rejects commands when not running, then works after start', async () => {
    const { rt } = make()
    expect(await run(rt, 'motor-1', 'Stop')).toEqual({ ok: false, error: 'machine is not running' })
    rt.start(cfg())
    expect((await run(rt, 'motor-1', 'Stop')).ok).toBe(true)
  })

  it('stop() clears all state and emits reset', () => {
    const { rt, events } = make()
    rt.start(cfg()); rt.stop()
    expect(rt.isRunning).toBe(false)
    expect(rt.getStates()).toEqual({})
    expect(events.some((e) => e.type === 'reset')).toBe(true)
  })

  it('fault on a dependency makes dependents unavailable, and recovery restores them', async () => {
    const { rt, logs } = make()
    rt.start(cfg())
    rt.setFault('board-1', true)
    expect(rt.getState('board-1')!.status).toBe('error')
    expect(rt.getState('motor-1')).toMatchObject({ status: 'unavailable', error: 'dependency "board-1" is not ready' })
    expect(rt.getState('servo-1')!.status).toBe('ready') // 의존성 없는 리소스는 영향 없음
    const r = await run(rt, 'motor-1', 'SetPower', { power: 0.5 })
    expect(r.ok).toBe(false)
    rt.setFault('board-1', false)
    expect(rt.getState('motor-1')!.status).toBe('ready')
    expect(logs().some((l) => l.source === 'motor-1' && l.message === 'Resource recovered')).toBe(true)
  })

  it('reconfigure keeps state of unchanged resources, reinitializes changed, removes deleted', async () => {
    const { rt } = make()
    rt.start(cfg())
    await run(rt, 'board-1', 'SetGPIO', { pin: '8', high: true })
    await run(rt, 'motor-1', 'SetPower', { power: 0.5 })
    let c = updateResource(cfg(), 'motor-1', (r) => { r.attributes.max_rpm = 200 })
    c = { ...c, components: c.components.filter((r) => r.name !== 'sensor-1') }
    rt.reconfigure(c)
    expect(rt.getState('board-1')).toMatchObject({ pins: { '8': true } })
    expect(rt.getState('motor-1')).toMatchObject({ power: 0, rpm: 0 }) // 설정이 바뀌어 재초기화
    expect(rt.getState('sensor-1')).toBeUndefined()
  })
})

describe('motor', () => {
  it('SetPower ramps rpm toward power × max_rpm and Stop halts immediately (scenario 8)', async () => {
    const { rt, advance } = make()
    rt.start(cfg())
    expect(await run(rt, 'motor-1', 'SetPower', { power: 0.4 })).toMatchObject({ ok: true })
    expect(rt.getState('motor-1')).toMatchObject({ power: 0.4, isMoving: true })
    advance(2000)
    const s = rt.getState('motor-1') as Extract<ReturnType<typeof rt.getState>, { kind: 'motor' }>
    expect(s.rpm).toBeCloseTo(40, 1) // max_rpm 100 × 0.4
    expect(s.position).toBeGreaterThan(0)
    await run(rt, 'motor-1', 'Stop')
    expect(rt.getState('motor-1')).toMatchObject({ power: 0, rpm: 0, isMoving: false })
  })

  it('GoFor stops after the requested revolutions and logs completion', async () => {
    const { rt, advance, logs } = make()
    rt.start(cfg())
    await run(rt, 'motor-1', 'GoFor', { rpm: 60, revolutions: 2 }) // 1 rev/s → 2s
    advance(1000)
    expect(rt.getState('motor-1')).toMatchObject({ isMoving: true })
    advance(1200)
    const s = rt.getState('motor-1') as { position: number; isMoving: boolean }
    expect(s.isMoving).toBe(false)
    expect(s.position).toBeCloseTo(2, 3)
    expect(logs().some((l) => l.source === 'motor-1' && l.message === 'GoFor complete')).toBe(true)
  })

  it('validates args with the command spec', async () => {
    const { rt } = make()
    rt.start(cfg())
    const r = await run(rt, 'motor-1', 'SetPower', { power: 5 })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/invalid args/)
    expect((await run(rt, 'motor-1', 'Fly')).ok).toBe(false)
    expect((await run(rt, 'nope', 'Stop')).ok).toBe(false)
  })
})

describe('servo / arm / gripper / board / base / generic', () => {
  it('servo moves at 180°/s and enforces its range', async () => {
    const { rt, advance } = make()
    rt.start(cfg())
    await run(rt, 'servo-1', 'Move', { angle: 90 })
    advance(250)
    expect((rt.getState('servo-1') as { angle: number }).angle).toBeCloseTo(45, 0)
    advance(500)
    expect(rt.getState('servo-1')).toMatchObject({ angle: 90, isMoving: false })
    const bad = await run(rt, 'servo-1', 'Move', { angle: 400 })
    expect(!bad.ok && bad.error).toMatch(/outside/)
  })

  it('arm interpolates all joints together and checks joint count', async () => {
    const { rt, advance } = make()
    rt.start(cfg())
    expect((await run(rt, 'arm-1', 'MoveToJointPositions', { joints: [1, 2] })).ok).toBe(false)
    await run(rt, 'arm-1', 'MoveToJointPositions', { joints: [60, 30, 0, 0, 0, 0] }) // 1s
    advance(500)
    const mid = (rt.getState('arm-1') as { joints: number[] }).joints
    expect(mid[0]).toBeCloseTo(30, 0); expect(mid[1]).toBeCloseTo(15, 0)
    advance(600)
    expect(rt.getState('arm-1')).toMatchObject({ joints: [60, 30, 0, 0, 0, 0], isMoving: false })
  })

  it('gripper transitions open → closing → closed', async () => {
    const { rt, advance } = make()
    rt.start(cfg())
    await run(rt, 'gripper-1', 'Grab')
    expect(rt.getState('gripper-1')).toMatchObject({ state: 'closing' })
    advance(600)
    expect(rt.getState('gripper-1')).toMatchObject({ state: 'closed' })
    await run(rt, 'gripper-1', 'Open'); advance(100)
    await run(rt, 'gripper-1', 'Stop')
    expect(rt.getState('gripper-1')).toMatchObject({ state: 'stopped' })
  })

  it('board stores GPIO levels', async () => {
    const { rt } = make()
    rt.start(cfg())
    await run(rt, 'board-1', 'SetGPIO', { pin: '8', high: true })
    expect(await run(rt, 'board-1', 'GetGPIO', { pin: '8' })).toEqual({ ok: true, result: { high: true } })
    expect(await run(rt, 'board-1', 'GetGPIO', { pin: '9' })).toEqual({ ok: true, result: { high: false } })
  })

  it('base dead-reckons and stops after MoveStraight', async () => {
    const { rt, advance } = make()
    rt.start(cfg())
    await run(rt, 'base-1', 'MoveStraight', { distance_mm: 500, mm_per_sec: 250 }) // 2s
    advance(2200)
    const s = rt.getState('base-1') as { x: number; isMoving: boolean }
    expect(s.isMoving).toBe(false)
    expect(s.x).toBeCloseTo(500, 0)
  })

  it('generic DoCommand echoes', async () => {
    const { rt } = make()
    rt.start(cfg())
    const r = await run(rt, 'generic-1', 'DoCommand', { command: { cmd: 'ping' } })
    expect(r).toMatchObject({ ok: true, result: { ok: true, echo: { cmd: 'ping' } } })
  })
})

describe('observations (scenario 10 source)', () => {
  it('camera GetImage emits an image observation; sensor emits a reading', async () => {
    const { rt, events } = make()
    rt.start(cfg())
    const img = await run(rt, 'camera-1', 'GetImage')
    expect(img.ok && String(img.result.dataUrl)).toMatch(/^data:image\/svg\+xml/)
    await run(rt, 'sensor-1', 'GetReadings')
    const obs = events.filter((e): e is Extract<RuntimeEvent, { type: 'observation' }> => e.type === 'observation').map((e) => e.observation)
    expect(obs.map((o) => [o.source, o.kind])).toEqual([['camera-1', 'image'], ['sensor-1', 'reading']])
    expect(rt.getState('camera-1')).toMatchObject({ frames: 1 })
  })
})
