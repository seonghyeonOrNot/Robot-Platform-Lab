'use client'
import { create } from 'zustand'
import { capabilityService } from '@/application/container'
import type { CapabilityRunState, RunOptions } from '@/application/services/capability-service'
import { useUiStore } from './ui-store'

interface CapabilityStoreState {
  states: Record<string, CapabilityRunState>
  run: (machineId: string, name: string, opts?: RunOptions) => Promise<void>
  stop: (machineId: string) => Promise<void>
}
export const useCapabilityStore = create<CapabilityStoreState>(() => ({
  states: {},
  run: async (id, name, opts) => {
    try { await capabilityService.run(id, name, opts) }
    catch (e) { useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e)) }
  },
  stop: async (id) => { await capabilityService.stop(id) },
}))
capabilityService.onChange((machineId, state) => useCapabilityStore.setState((s) => ({ states: { ...s.states, [machineId]: state } })))
