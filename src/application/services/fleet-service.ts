import type { Location, Machine, MachinePart, MachineStatus, Organization } from '@/domain/models/fleet'
import {
  DomainError, assertCanPlaceLocation, assertUniqueLocationName, assertUniqueMachineName,
  assertValidName, descendantIds,
} from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { FleetRepository } from '@/repositories/fleet-repository'

export interface FleetSnapshot {
  organizations: Organization[]
  locations: Location[]
  machines: Machine[]
  parts: MachinePart[]
}

/** Fleet 유스케이스. UI는 이 서비스를 통해서만 Location/Machine을 변경한다. */
export class FleetService {
  constructor(private repo: FleetRepository, private bus: EventBus, private now: () => number = Date.now) {}

  async snapshot(): Promise<FleetSnapshot> {
    const [organizations, locations, machines, parts] = await Promise.all([
      this.repo.organizations.all(), this.repo.locations.all(), this.repo.machines.all(), this.repo.parts.all(),
    ])
    return { organizations, locations, machines, parts }
  }

  /** 최초 실행 시 학습용 시드 데이터를 넣는다. */
  async seedIfEmpty(): Promise<boolean> {
    if ((await this.repo.organizations.all()).length > 0) return false
    const org: Organization = { id: newId('org'), name: 'My Organization', namespace: 'my-org' }
    await this.repo.organizations.put(org)
    const first = await this.createLocation(org.id, 'First Location', null)
    const lab = await this.createLocation(org.id, 'Laboratory', null)
    const studio = await this.createLocation(org.id, 'Studio', null)
    const a = await this.createMachine(first.id, 'nadin'); await this.setStatus(a.id, 'online')
    const b = await this.createMachine(lab.id, 'helix-arm'); await this.setStatus(b.id, 'online')
    const c = await this.createMachine(studio.id, 'pet-robot'); await this.setStatus(c.id, 'offline')
    return true
  }

  // ---- Location ----
  async createLocation(orgId: string, name: string, parentId: string | null): Promise<Location> {
    const n = assertValidName(name, 'Location')
    const locations = await this.repo.locations.all()
    if (parentId && !locations.some((l) => l.id === parentId)) throw new DomainError('PARENT_NOT_FOUND', '상위 Location이 없습니다.')
    assertCanPlaceLocation(locations, null, parentId)
    assertUniqueLocationName(locations, n, parentId)
    const loc: Location = { id: newId('loc'), orgId, parentId, name: n, createdAt: this.now() }
    await this.repo.locations.put(loc)
    this.bus.emit({ type: 'location.created', id: loc.id })
    return loc
  }

  async renameLocation(id: string, name: string) {
    const loc = await this.mustGetLocation(id)
    const n = assertValidName(name, 'Location')
    assertUniqueLocationName(await this.repo.locations.all(), n, loc.parentId, id)
    await this.repo.locations.put({ ...loc, name: n })
    this.bus.emit({ type: 'location.updated', id })
  }

  async moveLocation(id: string, newParentId: string | null) {
    const loc = await this.mustGetLocation(id)
    const locations = await this.repo.locations.all()
    if (newParentId && !locations.some((l) => l.id === newParentId)) throw new DomainError('PARENT_NOT_FOUND', '상위 Location이 없습니다.')
    assertCanPlaceLocation(locations, id, newParentId)
    assertUniqueLocationName(locations, loc.name, newParentId, id)
    await this.repo.locations.put({ ...loc, parentId: newParentId })
    this.bus.emit({ type: 'location.updated', id })
  }

  /** 비어있지 않으면 cascade 없이는 거부한다. */
  async deleteLocation(id: string, opts: { cascade?: boolean } = {}) {
    await this.mustGetLocation(id)
    const locations = await this.repo.locations.all()
    const machines = await this.repo.machines.all()
    const ids = [id, ...descendantIds(locations, id)]
    const affected = machines.filter((m) => ids.includes(m.locationId))
    if ((ids.length > 1 || affected.length > 0) && !opts.cascade) {
      throw new DomainError('LOCATION_NOT_EMPTY', `하위 Location ${ids.length - 1}개, Machine ${affected.length}대가 함께 삭제됩니다.`)
    }
    for (const m of affected) await this.deleteMachine(m.id)
    for (const lid of ids.reverse()) {
      await this.repo.locations.delete(lid)
      this.bus.emit({ type: 'location.deleted', id: lid })
    }
  }

  // ---- Machine ----
  async createMachine(locationId: string, name: string): Promise<Machine> {
    const loc = await this.mustGetLocation(locationId)
    const n = assertValidName(name, 'Machine')
    assertUniqueMachineName(await this.repo.machines.all(), n, locationId)
    const m: Machine = { id: newId('mach'), orgId: loc.orgId, locationId, name: n, status: 'awaiting_setup', createdAt: this.now() }
    const part: MachinePart = { id: newId('part'), machineId: m.id, name: `${n}-main`, isMain: true, lastSeen: null }
    await this.repo.machines.put(m)
    await this.repo.parts.put(part)
    this.bus.emit({ type: 'machine.created', id: m.id })
    return m
  }

  async renameMachine(id: string, name: string) {
    const m = await this.mustGetMachine(id)
    const n = assertValidName(name, 'Machine')
    assertUniqueMachineName(await this.repo.machines.all(), n, m.locationId, id)
    await this.repo.machines.put({ ...m, name: n })
    this.bus.emit({ type: 'machine.updated', id })
  }

  async moveMachine(id: string, locationId: string) {
    const m = await this.mustGetMachine(id)
    const target = await this.mustGetLocation(locationId)
    if (target.orgId !== m.orgId) throw new DomainError('CROSS_ORG', 'Machine은 다른 Organization으로 이동할 수 없습니다.')
    assertUniqueMachineName(await this.repo.machines.all(), m.name, locationId, id)
    await this.repo.machines.put({ ...m, locationId })
    this.bus.emit({ type: 'machine.updated', id })
  }

  async setStatus(id: string, status: MachineStatus) {
    const m = await this.mustGetMachine(id)
    if (m.status === status) return
    await this.repo.machines.put({ ...m, status })
    for (const p of (await this.repo.parts.all()).filter((p) => p.machineId === id)) {
      await this.repo.parts.put({ ...p, lastSeen: status === 'online' ? this.now() : p.lastSeen })
    }
    this.bus.emit({ type: 'machine.status_changed', id, status })
  }

  async deleteMachine(id: string) {
    await this.mustGetMachine(id)
    const parts = (await this.repo.parts.all()).filter((p) => p.machineId === id)
    for (const p of parts) await this.repo.parts.delete(p.id)
    await this.repo.machines.delete(id)
    this.bus.emit({ type: 'machine.deleted', id, partIds: parts.map((p) => p.id) })
  }

  private async mustGetLocation(id: string) {
    const l = await this.repo.locations.get(id)
    if (!l) throw new DomainError('LOCATION_NOT_FOUND', 'Location을 찾을 수 없습니다.')
    return l
  }
  private async mustGetMachine(id: string) {
    const m = await this.repo.machines.get(id)
    if (!m) throw new DomainError('MACHINE_NOT_FOUND', 'Machine을 찾을 수 없습니다.')
    return m
  }
}
