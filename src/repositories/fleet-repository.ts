import type { Location, Machine, MachinePart, Organization } from '@/domain/models/fleet'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

export interface FleetRepository {
  organizations: EntityStore<Organization>
  locations: EntityStore<Location>
  machines: EntityStore<Machine>
  parts: EntityStore<MachinePart>
}

export const createIdbFleetRepository = (): FleetRepository => ({
  organizations: new IdbStore('organizations'),
  locations: new IdbStore('locations'),
  machines: new IdbStore('machines'),
  parts: new IdbStore('parts'),
})

export const createMemoryFleetRepository = (): FleetRepository => ({
  organizations: new MemoryStore(),
  locations: new MemoryStore(),
  machines: new MemoryStore(),
  parts: new MemoryStore(),
})
