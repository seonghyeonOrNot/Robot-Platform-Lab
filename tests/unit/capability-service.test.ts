import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapabilityService } from '@/application/services/capability-service'
import { ConfigService } from '@/application/services/config-service'
import { FleetService } from '@/application/services/fleet-service'
import { LogService } from '@/application/services/log-service'
import { ObservationService } from '@/application/services/observation-service'
import { RuntimeManager } from '@/application/services/runtime-manager'
import type { Capability } from '@/domain/capability'
import type { MachineConfig } from '@/domain/models/config'
import { EventBus } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { createMemoryRuntimeRepository } from '@/repositories/runtime-repository'
import { MockRuntime } from '@/runtime/mock-runtime'

const started: MockRuntime[] = []
const yaw = { name: 'head_yaw', api: 'rdk:component:servo', model: 'rdk:builtin:fake', attributes: { min_angle_deg: 0, max_angle_deg: 320, mjcf: { range_deg: [-160, 160], zero_offset_deg: -160 } } }
const shake = (to: [number, number, number] = [-30, 30, 0]): Capability => ({ name: 'head_shake', source: 'mjcf', steps: [
  { name: '왼쪽', moves: [{ resource: 'head_yaw', to_deg: to[0] }] }, { name: '오른쪽', moves: [{ resource: 'head_yaw', to_deg: to[1] }] }, { name: '정면', moves: [{ resource: 'head_yaw', to_deg: to[2] }] }] })

async function setup(cap: Capability = shake(), bypassValidation = false) {
  const bus = new EventBus(); const fleetRepo = createMemoryFleetRepository(); const runtimeRepo = createMemoryRuntimeRepository()
  const fleet = new FleetService(fleetRepo, bus); const configs = new ConfigService(createMemoryConfigRepository(), bus)
  const logs = new LogService(runtimeRepo, bus); const obs = new ObservationService(runtimeRepo, bus)
  const manager = new RuntimeManager(fleetRepo, configs, logs, obs, bus, () => { const r = new MockRuntime({ tickMs: 1_000_000 }); started.push(r); return r })
  const caps = new CapabilityService(fleetRepo, configs, manager, logs, bus, async () => { /* 시간 대기 없이 진행 */ })
  const org = (await fleet.seedIfEmpty(), (await fleet.snapshot()).organizations[0]!)
  const loc = await fleet.createLocation(org.id, 'T', null)
  const machine = await fleet.createMachine(loc.id, 'duck')
  const part = (await fleet.snapshot()).parts.find((p) => p.machineId === machine.id)!
  const cfg = { components: [yaw], services: [], modules: [], capabilities: [cap] } as unknown as MachineConfig
  // 정상 경로(save)는 한계 위반 동작을 막는다. 거부 테스트는 저장 이후 한계가 바뀐 상황을 흉내 내려고 검증 없이 기록한다.
  if (bypassValidation) await (configs as unknown as { commit: (p: string, c: MachineConfig, s: string, b: string) => Promise<unknown> }).commit(part.id, cfg, 'builder', 'test')
  else await configs.save(part.id, cfg, 'builder')
  return { fleet, configs, logs, manager, caps, machine, part }
}
afterEach(() => { for (const r of started.splice(0)) r.stop() })

describe('CapabilityService', () => {
  it('Offline이면 실행할 수 없다', async () => {
    const { caps, machine } = await setup()
    await expect(caps.run(machine.id, 'head_shake')).rejects.toMatchObject({ code: 'MACHINE_OFFLINE' })
  })

  it('단계 순서대로 실행하고 완료 상태·로그를 남긴다', async () => {
    const { fleet, caps, machine, logs } = await setup()
    await fleet.setStatus(machine.id, 'online')
    const seen: number[] = []
    caps.onChange((_, s) => { if (s.status === 'running') seen.push(s.step) })
    await caps.run(machine.id, 'head_shake', { speedDps: 60 })
    await vi.waitFor(() => expect(caps.getState(machine.id)?.status).toBe('completed'))
    expect(seen).toEqual([...seen].sort((a, b) => a - b)); expect(new Set(seen)).toEqual(new Set([0, 1, 2]))
    const msgs = (await logs.list(machine.id)).map((l) => l.message)
    expect(msgs.some((m) => m.includes('1/3단계 시작: 왼쪽'))).toBe(true)
    expect(msgs.some((m) => m.includes('3/3단계 시작: 정면'))).toBe(true)
    expect(msgs.some((m) => m.includes('head_shake 완료'))).toBe(true)
  })

  it('하드 한계를 넘는 동작은 이유와 함께 거부하고 서보를 움직이지 않는다', async () => {
    const { fleet, caps, machine, manager } = await setup(shake([-30, 170, 0]), true)
    await fleet.setStatus(machine.id, 'online')
    await expect(caps.run(machine.id, 'head_shake')).rejects.toMatchObject({ code: 'CAPABILITY_INVALID', message: expect.stringContaining('2단계') })
    await manager.ensureStarted(machine.id)
    expect(manager.getRuntime(machine.id)!.getState('head_yaw')).toMatchObject({ angle: 160 })
  })

  it('save 단계에서 이미 한계 위반 동작은 저장되지 않는다', async () => {
    await expect(setup(shake([-30, 170, 0]))).rejects.toThrow(/검증 오류/)
  })

  it('없는 동작 이름은 안내와 함께 거부한다', async () => {
    const { fleet, caps, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await expect(caps.run(machine.id, 'nope')).rejects.toMatchObject({ code: 'CAPABILITY_NOT_FOUND' })
  })

  it('실행 중 Offline이 되면 중단한다', async () => {
    const { fleet, caps, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    ;(caps as unknown as { wait: () => Promise<void> }).wait = () => gate
    await caps.run(machine.id, 'head_shake')
    await fleet.setStatus(machine.id, 'offline')
    release()
    await vi.waitFor(() => expect(caps.getState(machine.id)?.status).toBe('stopped'))
    expect(caps.getState(machine.id)?.message).toContain('Offline')
  })
})
