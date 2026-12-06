import type { ConfigRevision, StoredConfig } from '@/domain/models/config'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

export interface ConfigRepository {
  configs: EntityStore<StoredConfig>
  revisions: EntityStore<ConfigRevision>
}
export const createIdbConfigRepository = (): ConfigRepository => ({ configs: new IdbStore('configs'), revisions: new IdbStore('revisions') })
export const createMemoryConfigRepository = (): ConfigRepository => ({ configs: new MemoryStore(), revisions: new MemoryStore() })
