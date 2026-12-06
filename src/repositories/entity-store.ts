import { openDB, type IDBPDatabase } from 'idb'

/** 엔티티 저장소 추상화. Application 레이어는 이 인터페이스만 안다. */
export interface EntityStore<T extends { id: string }> {
  all(): Promise<T[]>
  get(id: string): Promise<T | undefined>
  put(item: T): Promise<void>
  delete(id: string): Promise<void>
}

export class MemoryStore<T extends { id: string }> implements EntityStore<T> {
  private m = new Map<string, T>()
  async all() { return [...this.m.values()] }
  async get(id: string) { return this.m.get(id) }
  async put(item: T) { this.m.set(item.id, structuredClone(item)) }
  async delete(id: string) { this.m.delete(id) }
}

const DB_NAME = 'robot-platform-lab'
const DB_VERSION = 6
export const STORES = ['organizations', 'locations', 'machines', 'parts', 'configs', 'revisions', 'logs', 'observations', 'annotations', 'datasets', 'datasetItems', 'jobs', 'mlModels', 'fragments', 'fragmentRevisions', 'members', 'apiKeys', 'meshAssets', 'visualSets'] as const
export type StoreName = (typeof STORES)[number]

let dbPromise: Promise<IDBPDatabase> | null = null
function getDb() {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' })
    },
  })
  return dbPromise
}

export class IdbStore<T extends { id: string }> implements EntityStore<T> {
  constructor(private name: StoreName) {}
  async all() { return (await getDb()).getAll(this.name) as Promise<T[]> }
  async get(id: string) { return (await getDb()).get(this.name, id) as Promise<T | undefined> }
  async put(item: T) { await (await getDb()).put(this.name, item) }
  async delete(id: string) { await (await getDb()).delete(this.name, id) }
}
