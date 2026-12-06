import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfigService } from '@/application/services/config-service'
import { ControlService } from '@/application/services/control-service'
import { FleetService } from '@/application/services/fleet-service'
import { LogService } from '@/application/services/log-service'
import { ObservationService } from '@/application/services/observation-service'
import { RuntimeManager } from '@/application/services/runtime-manager'
import { CATALOG } from '@/domain/models/catalog'
import { addResource, setDependsOn } from '@/domain/models/config-ops'
import { emptyConfig } from '@/domain/models/config'
import { EventBus } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { createMemoryRuntimeRepository } from '@/repositories/runtime-repository'
import { MockRuntime } from '@/runtime/mock-runtime'

const def = (t: string) => CATALOG.find((m) => m.api === `rdk:component:${t}`)!
const started: MockRuntime[] = []

async function setup() {
  const bus = new EventBus()
  const fleetRepo = createMemoryFleetRepository()
  const runtimeRepo = createMemoryRuntimeRepository()
  const fleet = new FleetService(fleetRepo, bus)
  const configs = new ConfigService(createMemoryConfigRepository(), bus)
  const logs = new LogService(runtimeRepo, bus)
  const obs = new ObservationService(runtimeRepo, bus)
  const manager = new RuntimeManager(fleetRepo, configs, logs, obs, bus, () => { const r = new MockRuntime({ tickMs: 1_000_000 }); started.push(r); return r })
  const control = new ControlService(fleetRepo, manager, logs, bus)
  const org = (await fleet.seedIfEmpty(), (await fleet.snapshot()).organizations[0]!)
  const loc = await fleet.createLocation(org.id, 'Test', null)
  const machine = await fleet.createMachine(loc.id, 'rig')
  const part = (await fleet.snapshot()).parts.find((p) => p.machineId === machine.id)!
  let c = emptyConfig()
  for (const [t, n] of [['board', 'board-1'], ['motor', 'motor-1'], ['camera', 'camera-1'], ['sensor', 'sensor-1']] as const) c = addResource(c, def(t), n)
  await configs.save(part.id, setDependsOn(c, 'motor-1', ['board-1']), 'builder')
  return { bus, fleet, configs, logs, obs, manager, control, machine, part, fleetRepo, runtimeRepo }
}
afterEach(() => { for (const r of started.splice(0)) r.stop() })

describe('Runtime wiring (scenarios 7–10)', () => {
  it('does not run while awaiting_setup/offline and rejects commands', async () => {
    const { control, machine } = await setup()
    await expect(control.execute(machine.id, { resource: 'motor-1', method: 'Stop' })).rejects.toMatchObject({ code: 'MACHINE_OFFLINE' })
  })

  it('going online starts the runtime with the SAVED config and logs initialization', async () => {
    const { fleet, manager, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)?.isRunning).toBe(true))
    const msgs = (await logs.list(machine.id)).map((l) => `${l.source}:${l.message}`)
    expect(msgs).toContain('runtime:Machine initialized')
    expect(msgs).toContain('board-1:Resource ready')
    expect(msgs.indexOf('board-1:Resource ready')).toBeLessThan(msgs.indexOf('motor-1:Resource ready'))
  })

  it('motor command changes RuntimeState and appends an INFO log (scenarios 8, 9)', async () => {
    const { fleet, manager, control, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    const rec = await control.execute(machine.id, { resource: 'motor-1', method: 'SetPower', args: { power: 0.4 } })
    expect(rec.status).toBe('succeeded')
    expect(manager.getRuntime(machine.id)!.getState('motor-1')).toMatchObject({ power: 0.4, isMoving: true })
    const log = (await logs.list(machine.id)).find((l) => l.message === 'SetPower: 0.4')!
    expect(log).toMatchObject({ level: 'INFO', source: 'motor-1' })
    expect(log.detail).toMatchObject({ commandId: rec.id, args: { power: 0.4 } })
  })

  it('failed command is logged as ERROR and returned as failed', async () => {
    const { fleet, control, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    const rec = await control.execute(machine.id, { resource: 'motor-1', method: 'SetPower', args: { power: 9 } })
    expect(rec.status).toBe('failed')
    const err = (await logs.list(machine.id)).find((l) => l.level === 'ERROR')!
    expect(err.message).toMatch(/SetPower failed: invalid args/)
  })

  it('camera capture creates an Observation and omits image data from the log detail (scenario 10)', async () => {
    const { fleet, control, obs, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await control.execute(machine.id, { resource: 'camera-1', method: 'GetImage' })
    const o = await obs.list(machine.id)
    expect(o).toHaveLength(1)
    expect(o[0]).toMatchObject({ source: 'camera-1', kind: 'image', machineId: machine.id })
    const log = (await logs.list(machine.id)).find((l) => l.message === 'GetImage')!
    expect(JSON.stringify(log.detail)).not.toContain('data:image')
  })

  it('going offline stops the runtime, discards RuntimeState and logs the disconnect', async () => {
    const { fleet, manager, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)?.isRunning).toBe(true))
    await fleet.setStatus(machine.id, 'offline')
    expect(manager.getRuntime(machine.id)!.isRunning).toBe(false)
    expect(manager.getRuntime(machine.id)!.getStates()).toEqual({})
    expect((await logs.list(machine.id)).some((l) => l.level === 'WARN' && l.message === 'Machine disconnected')).toBe(true)
  })

  it('saving a new config reconfigures the running runtime (new resource appears, deletion removes it)', async () => {
    const { fleet, configs, manager, part, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)?.isRunning).toBe(true))
    const cur = (await configs.load(part.id)).config
    await configs.save(part.id, addResource(cur, def('servo'), 'servo-1'), 'builder')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)!.getState('servo-1')).toMatchObject({ kind: 'servo', status: 'ready' }))
    await configs.save(part.id, { ...cur }, 'builder')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)!.getState('servo-1')).toBeUndefined())
  })

  it('bootstrap starts machines that were already online (state is memory-only)', async () => {
    const { fleet, manager, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await vi.waitFor(() => expect(manager.getRuntime(machine.id)?.isRunning).toBe(true))
    manager.getRuntime(machine.id)!.stop() // 새로고침으로 런타임이 사라진 상황
    await manager.bootstrap()
    expect(manager.getRuntime(machine.id)!.isRunning).toBe(true)
  })

  it('fault injection propagates through the dependency graph and is logged', async () => {
    const { fleet, control, manager, logs, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await control.setFault(machine.id, 'board-1', true)
    expect(manager.getRuntime(machine.id)!.getState('motor-1')).toMatchObject({ status: 'unavailable' })
    const rec = await control.execute(machine.id, { resource: 'motor-1', method: 'SetPower', args: { power: 0.2 } })
    expect(rec.status).toBe('failed')
    const levels = (await logs.list(machine.id)).filter((l) => l.source === 'board-1' || l.source === 'motor-1').map((l) => l.level)
    expect(levels).toContain('ERROR'); expect(levels).toContain('WARN')
  })

  it('deleting a machine disposes its runtime and purges logs/observations', async () => {
    const { fleet, manager, logs, obs, control, machine } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await control.execute(machine.id, { resource: 'camera-1', method: 'GetImage' })
    await fleet.deleteMachine(machine.id)
    await vi.waitFor(async () => expect(await logs.list(machine.id)).toHaveLength(0))
    expect(await obs.list(machine.id)).toHaveLength(0)
    expect(manager.getRuntime(machine.id)).toBeUndefined()
  })
})
