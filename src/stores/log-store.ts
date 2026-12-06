'use client'
import { create } from 'zustand'
import { eventBus, logService } from '@/application/container'
import type { LogEvent } from '@/domain/models/runtime'

const CAP = 2000
interface LogState {
  logs: Record<string, LogEvent[]>
  load: (machineId: string) => Promise<void>
}
const merge = (a: LogEvent[], b: LogEvent[]) => {
  const seen = new Set<string>()
  return [...a, ...b].filter((l) => !seen.has(l.id) && seen.add(l.id)).sort((x, y) => x.ts - y.ts).slice(-CAP)
}
export const useLogStore = create<LogState>((set, get) => ({
  logs: {},
  load: async (machineId) => {
    const persisted = await logService.list(machineId)
    set({ logs: { ...get().logs, [machineId]: merge(persisted, get().logs[machineId] ?? []) } })
  },
}))
// 실시간 로그: 화면에는 즉시 반영, 저장은 LogService가 뒤에서 처리
eventBus.subscribe((e) => {
  if (e.type !== 'log.recorded') return
  const id = e.log.machineId
  useLogStore.setState((s) => ({ logs: { ...s.logs, [id]: [...(s.logs[id] ?? []), e.log].slice(-CAP) } }))
})
