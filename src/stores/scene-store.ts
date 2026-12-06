'use client'
import { create } from 'zustand'
import type { MachineConfig } from '@/domain/models/config'
import { useConfigStore } from './config-store'

const LIMIT = 50
/**
 * 3D Build의 Undo/Redo. 편집 대상은 Builder/JSON과 같은 draft(ConfigSession)이며,
 * 여기서는 "되돌릴 스냅샷"만 따로 쥔다. 확정은 ConfigService.save()뿐이다.
 * 끌기(drag) 한 번은 한 단계: begin()으로 스냅샷을 쌓고, live()로 연속 편집한다.
 */
interface SceneState {
  past: MachineConfig[]
  future: MachineConfig[]
  begin: () => void
  live: (fn: (c: MachineConfig) => MachineConfig) => void
  apply: (fn: (c: MachineConfig) => MachineConfig) => void
  undo: () => void
  redo: () => void
  reset: () => void
}

export const useSceneStore = create<SceneState>((set, get) => ({
  past: [], future: [],
  begin: () => {
    const s = useConfigStore.getState().session; if (!s) return
    set({ past: [...get().past.slice(-(LIMIT - 1)), s.draft], future: [] })
  },
  live: (fn) => useConfigStore.getState().edit(fn),
  apply: (fn) => { get().begin(); get().live(fn) },
  undo: () => {
    const s = useConfigStore.getState().session; const prev = get().past.at(-1); if (!s || !prev) return
    set({ past: get().past.slice(0, -1), future: [s.draft, ...get().future] })
    useConfigStore.getState().edit(() => prev)
  },
  redo: () => {
    const s = useConfigStore.getState().session; const next = get().future[0]; if (!s || !next) return
    set({ past: [...get().past, s.draft], future: get().future.slice(1) })
    useConfigStore.getState().edit(() => next)
  },
  reset: () => set({ past: [], future: [] }),
}))
