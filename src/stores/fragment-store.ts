'use client'
import { create } from 'zustand'
import { eventBus, fragmentService } from '@/application/container'
import type { FragmentUsage } from '@/application/services/fragment-service'
import type { Fragment, FragmentRevision } from '@/domain/fragment'

interface FragmentState {
  ready: boolean
  fragments: Fragment[]
  revisions: Record<string, FragmentRevision[]>
  usage: Record<string, FragmentUsage[]>
  refresh: () => Promise<void>
}
let pending = false, again = false
export const useFragmentStore = create<FragmentState>((set) => ({
  ready: false, fragments: [], revisions: {}, usage: {},
  refresh: async () => {
    if (pending) { again = true; return }
    pending = true
    try {
      do {
        again = false
        const fragments = await fragmentService.list()
        const entries = await Promise.all(fragments.map(async (f) => [f.id, await fragmentService.revisions(f.id), await fragmentService.usage(f.id)] as const))
        set({ ready: true, fragments, revisions: Object.fromEntries(entries.map(([id, r]) => [id, r])), usage: Object.fromEntries(entries.map(([id, , u]) => [id, u])) })
      } while (again)
    } finally { pending = false }
  },
}))
// 설정/Fragment/머신이 바뀌면 사용 현황이 달라지므로 다시 읽는다.
eventBus.subscribe((e) => { if (e.type === 'org.changed' || e.type === 'fragment.changed' || e.type === 'config.saved' || e.type === 'machine.deleted') void useFragmentStore.getState().refresh() })
