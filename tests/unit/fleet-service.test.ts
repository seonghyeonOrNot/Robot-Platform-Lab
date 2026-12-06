import { describe, expect, it } from 'vitest'
import { FleetService } from '@/application/services/fleet-service'
import { EventBus, type AppEvent } from '@/events/bus'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { DomainError } from '@/domain/validation/fleet'

async function setup() {
  const bus = new EventBus()
  const events: AppEvent[] = []
  bus.subscribe((e) => events.push(e))
  const svc = new FleetService(createMemoryFleetRepository(), bus)
  await svc.seedIfEmpty()
  const snap = await svc.snapshot()
  return { svc, events, org: snap.organizations[0]!, snap }
}
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e as DomainError).code)

describe('FleetService', () => {
  it('seeds once', async () => {
    const { svc, snap } = await setup()
    expect(snap.locations).toHaveLength(3)
    expect(snap.machines).toHaveLength(3)
    expect(await svc.seedIfEmpty()).toBe(false)
  })

  it('creates a machine with a main part and awaiting_setup status (scenario 1)', async () => {
    const { svc, org, events } = await setup()
    const loc = await svc.createLocation(org.id, 'New Site', null)
    const m = await svc.createMachine(loc.id, 'robot-1')
    const s = await svc.snapshot()
    expect(m.status).toBe('awaiting_setup')
    expect(s.parts.filter((p) => p.machineId === m.id && p.isMain)).toHaveLength(1)
    expect(events.some((e) => e.type === 'machine.created' && e.id === m.id)).toBe(true)
  })

  it('toggles status online (scenario 2) and records lastSeen', async () => {
    const { svc, org } = await setup()
    const loc = await svc.createLocation(org.id, 'S', null)
    const m = await svc.createMachine(loc.id, 'r')
    await svc.setStatus(m.id, 'online')
    const s = await svc.snapshot()
    expect(s.machines.find((x) => x.id === m.id)!.status).toBe('online')
    expect(s.parts.find((p) => p.machineId === m.id)!.lastSeen).not.toBeNull()
  })

  it('rejects empty and duplicate names', async () => {
    const { svc, org } = await setup()
    const loc = await svc.createLocation(org.id, 'Dup', null)
    expect(await code(svc.createLocation(org.id, '  ', null))).toBe('NAME_REQUIRED')
    expect(await code(svc.createLocation(org.id, 'dup', null))).toBe('LOCATION_NAME_DUP')
    await svc.createMachine(loc.id, 'a')
    expect(await code(svc.createMachine(loc.id, 'A'))).toBe('MACHINE_NAME_DUP')
  })

  it('limits location nesting to 3 levels', async () => {
    const { svc, org } = await setup()
    const l1 = await svc.createLocation(org.id, 'L1', null)
    const l2 = await svc.createLocation(org.id, 'L2', l1.id)
    const l3 = await svc.createLocation(org.id, 'L3', l2.id)
    expect(await code(svc.createLocation(org.id, 'L4', l3.id))).toBe('LOCATION_DEPTH')
  })

  it('prevents cycles and depth overflow on move', async () => {
    const { svc, org } = await setup()
    const a = await svc.createLocation(org.id, 'A', null)
    const b = await svc.createLocation(org.id, 'B', a.id)
    const c = await svc.createLocation(org.id, 'C', b.id)
    expect(await code(svc.moveLocation(a.id, c.id))).toBe('LOCATION_CYCLE')
    const x = await svc.createLocation(org.id, 'X', null)
    await svc.createLocation(org.id, 'Y', x.id)
    // X(높이2)를 C(깊이3) 아래로 → 5단계
    expect(await code(svc.moveLocation(x.id, c.id))).toBe('LOCATION_DEPTH')
    expect(await code(svc.moveLocation(x.id, b.id))).toBe('LOCATION_DEPTH') // 깊이2+높이2=4
  })

  it('refuses deleting non-empty location without cascade, cascades otherwise', async () => {
    const { svc, org } = await setup()
    const a = await svc.createLocation(org.id, 'A', null)
    const b = await svc.createLocation(org.id, 'B', a.id)
    const m = await svc.createMachine(b.id, 'm')
    expect(await code(svc.deleteLocation(a.id))).toBe('LOCATION_NOT_EMPTY')
    await svc.deleteLocation(a.id, { cascade: true })
    const s = await svc.snapshot()
    expect(s.locations.find((l) => l.id === a.id || l.id === b.id)).toBeUndefined()
    expect(s.machines.find((x) => x.id === m.id)).toBeUndefined()
    expect(s.parts.find((p) => p.machineId === m.id)).toBeUndefined()
  })

  it('moves a machine between locations, blocking name collisions', async () => {
    const { svc, org } = await setup()
    const a = await svc.createLocation(org.id, 'A', null)
    const b = await svc.createLocation(org.id, 'B', null)
    const m1 = await svc.createMachine(a.id, 'same')
    await svc.createMachine(b.id, 'same')
    expect(await code(svc.moveMachine(m1.id, b.id))).toBe('MACHINE_NAME_DUP')
    await svc.renameMachine(m1.id, 'other')
    await svc.moveMachine(m1.id, b.id)
    expect((await svc.snapshot()).machines.find((m) => m.id === m1.id)!.locationId).toBe(b.id)
  })
})
