'use client'
import { create } from 'zustand'
import { motionService } from '@/application/container'
import type { MotionRequest, MotionState } from '@/application/services/motion-service'
import type { Vec3 } from '@/domain/graphs/frame'
import { useUiStore } from './ui-store'

const IDLE: MotionState = { status: 'idle', progress: 0 }
interface MotionStoreState {
  states: Record<string, MotionState>
  overrides: Record<string, Record<string, Vec3>>
  move: (machineId: string, req: MotionRequest) => Promise<void>
  stop: (machineId: string) => Promise<void>
}
export const useMotionStore = create<MotionStoreState>(() => ({
  states: {}, overrides: {},
  move: async (id, req) => {
    try { await motionService.move(id, req) }
    catch (e) { useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e)) }
  },
  stop: async (id) => { await motionService.stop(id) },
}))
motionService.onChange((machineId, state, overrides) =>
  useMotionStore.setState((s) => ({ states: { ...s.states, [machineId]: state }, overrides: { ...s.overrides, [machineId]: overrides } })))

export const MOTION_IDLE = IDLE
export const NO_OVERRIDES: Record<string, Vec3> = {}
