'use client'
import { create } from 'zustand'
import { controlService, eventBus, runtimeManager } from '@/application/container'
import type { CommandRecord, RuntimeState } from '@/domain/models/runtime'
import { useUiStore } from './ui-store'

interface RuntimeStoreState {
  /** machineId → resource → 현재 RuntimeState (휘발성; Configuration과 별개) */
  states: Record<string, Record<string, RuntimeState>>
  commands: Record<string, CommandRecord[]>
  /** 리소스별 마지막 성공 결과(이미지, 센서값, DoCommand 응답 표시용) */
  results: Record<string, Record<string, Record<string, unknown>>>
  sync: (machineId: string) => Promise<void>
  execute: (machineId: string, resource: string, method: string, args?: Record<string, unknown>) => Promise<CommandRecord | null>
  setFault: (machineId: string, resource: string, on: boolean) => Promise<void>
}

export const useRuntimeStore = create<RuntimeStoreState>((set) => ({
  states: {}, commands: {}, results: {},
  sync: async (machineId) => {
    await runtimeManager.ensureStarted(machineId)
    const rt = runtimeManager.getRuntime(machineId)
    if (rt?.isRunning) set((s) => ({ states: { ...s.states, [machineId]: rt.getStates() } }))
  },
  execute: async (machineId, resource, method, args = {}) => {
    try {
      const rec = await controlService.execute(machineId, { resource, method, args })
      if (rec.status === 'failed') useUiStore.getState().toast('error', `${resource}.${method}: ${rec.error}`)
      return rec
    } catch (e) {
      useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e))
      return null
    }
  },
  setFault: async (machineId, resource, on) => {
    try { await controlService.setFault(machineId, resource, on) }
    catch (e) { useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e)) }
  },
}))

// Runtime → store (고빈도 상태 갱신은 이벤트 버스를 거치지 않고 직접 전달)
runtimeManager.onRuntimeEvent((machineId, e) => {
  useRuntimeStore.setState((s) => {
    const cur = s.states[machineId] ?? {}
    if (e.type === 'state') return { states: { ...s.states, [machineId]: { ...cur, [e.resource]: e.state } } }
    if (e.type === 'removed') { const { [e.resource]: _gone, ...rest } = cur; return { states: { ...s.states, [machineId]: rest } } }
    if (e.type === 'reset') return { states: { ...s.states, [machineId]: {} } }
    return s
  })
})
eventBus.subscribe((e) => {
  if (e.type !== 'command.executed') return
  const c = e.command
  useRuntimeStore.setState((s) => ({
    commands: { ...s.commands, [c.machineId]: [c, ...(s.commands[c.machineId] ?? [])].slice(0, 50) },
    results: c.status === 'succeeded' && c.result
      ? { ...s.results, [c.machineId]: { ...(s.results[c.machineId] ?? {}), [c.resource]: c.result } } : s.results,
  }))
})
