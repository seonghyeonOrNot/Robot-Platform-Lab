import { create } from 'zustand'

import type { Role } from '@/domain/organization'
export type { Role }
export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string }

interface UiState {
  toasts: Toast[]
  /** Mock Role Switcher. 보안이 아닌 UX 가드용(실제 인증 아님). */
  role: Role
  toast: (kind: Toast['kind'], text: string) => void
  dismiss: (id: number) => void
  setRole: (r: Role) => void
}
let seq = 0
export const useUiStore = create<UiState>((set, get) => ({
  toasts: [],
  role: 'owner',
  toast: (kind, text) => {
    const id = ++seq
    set({ toasts: [...get().toasts, { id, kind, text }] })
    setTimeout(() => get().dismiss(id), 4000)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setRole: (role) => set({ role }),
}))
