import type { Fragment, FragmentRevision } from '@/domain/fragment'
import type { ApiKey, Member } from '@/domain/organization'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

export interface FragmentRepository { fragments: EntityStore<Fragment>; revisions: EntityStore<FragmentRevision> }
export const createIdbFragmentRepository = (): FragmentRepository => ({ fragments: new IdbStore('fragments'), revisions: new IdbStore('fragmentRevisions') })
export const createMemoryFragmentRepository = (): FragmentRepository => ({ fragments: new MemoryStore(), revisions: new MemoryStore() })

export interface OrgRepository { members: EntityStore<Member>; apiKeys: EntityStore<ApiKey> }
export const createIdbOrgRepository = (): OrgRepository => ({ members: new IdbStore('members'), apiKeys: new IdbStore('apiKeys') })
export const createMemoryOrgRepository = (): OrgRepository => ({ members: new MemoryStore(), apiKeys: new MemoryStore() })
