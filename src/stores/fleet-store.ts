'use client'
import { create } from 'zustand'
import { fleetService, runtimeManager } from '@/application/container'
import type { FleetSnapshot } from '@/application/services/fleet-service'
import type { MachineStatus } from '@/domain/models/fleet'
import { useUiStore } from './ui-store'

let initPromise: Promise<void> | null = null
const svc = () => fleetService

interface FleetState extends FleetSnapshot {
  ready: boolean
  init: () => Promise<void>
  createLocation: (name: string, parentId: string | null) => Promise<boolean>
  renameLocation: (id: string, name: string) => Promise<boolean>
  moveLocation: (id: string, parentId: string | null) => Promise<boolean>
  deleteLocation: (id: string, cascade?: boolean) => Promise<boolean>
  createMachine: (locationId: string, name: string) => Promise<string | null>
  renameMachine: (id: string, name: string) => Promise<boolean>
  moveMachine: (id: string, locationId: string) => Promise<boolean>
  setStatus: (id: string, s: MachineStatus) => Promise<boolean>
  deleteMachine: (id: string) => Promise<boolean>
}

export const useFleetStore = create<FleetState>((set, get) => {
  const refresh = async () => set({ ...(await svc().snapshot()) })
  /** 서비스 호출 → 스냅샷 갱신. 도메인 오류는 Toast로 표시. */
  async function run<T>(fn: () => Promise<T>, ok?: string): Promise<{ ok: true; value: T } | { ok: false }> {
    try {
      const value = await fn()
      await refresh()
      if (ok) useUiStore.getState().toast('success', ok)
      return { ok: true, value }
    } catch (e) {
      useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e))
      return { ok: false }
    }
  }
  const orgId = () => get().organizations[0]?.id ?? ''
  return {
    organizations: [], locations: [], machines: [], parts: [], ready: false,
    // StrictMode 이중 호출에도 시드가 한 번만 돌도록 Promise를 공유한다.
    init: () => (initPromise ??= (async () => {
      await svc().seedIfEmpty()
      await refresh()
      set({ ready: true })
      await runtimeManager.bootstrap() // 이미 Online인 머신의 런타임 시작
    })()),
    createLocation: async (name, parentId) => (await run(() => svc().createLocation(orgId(), name, parentId), 'Location을 만들었습니다.')).ok,
    renameLocation: async (id, name) => (await run(() => svc().renameLocation(id, name))).ok,
    moveLocation: async (id, p) => (await run(() => svc().moveLocation(id, p), 'Location을 이동했습니다.')).ok,
    deleteLocation: async (id, cascade) => (await run(() => svc().deleteLocation(id, { cascade }), 'Location을 삭제했습니다.')).ok,
    createMachine: async (locId, name) => {
      const r = await run(() => svc().createMachine(locId, name), 'Machine을 만들었습니다.')
      return r.ok ? r.value.id : null
    },
    renameMachine: async (id, name) => (await run(() => svc().renameMachine(id, name))).ok,
    moveMachine: async (id, l) => (await run(() => svc().moveMachine(id, l), 'Machine을 이동했습니다.')).ok,
    setStatus: async (id, s) => (await run(() => svc().setStatus(id, s))).ok,
    deleteMachine: async (id) => (await run(() => svc().deleteMachine(id), 'Machine을 삭제했습니다.')).ok,
  }
})

/** 파생 셀렉터 */
export function locationPath(locations: { id: string; name: string; parentId: string | null }[], id: string): string[] {
  const byId = new Map(locations.map((l) => [l.id, l]))
  const out: string[] = []
  for (let c = byId.get(id); c; c = c.parentId ? byId.get(c.parentId) : undefined) out.unshift(c.name)
  return out
}
