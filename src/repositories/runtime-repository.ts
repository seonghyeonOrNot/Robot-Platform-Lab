import type { LogEvent, Observation } from '@/domain/models/runtime'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

export interface RuntimeRepository {
  logs: EntityStore<LogEvent>
  observations: EntityStore<Observation>
}
export const createIdbRuntimeRepository = (): RuntimeRepository => ({ logs: new IdbStore('logs'), observations: new IdbStore('observations') })
export const createMemoryRuntimeRepository = (): RuntimeRepository => ({ logs: new MemoryStore(), observations: new MemoryStore() })
