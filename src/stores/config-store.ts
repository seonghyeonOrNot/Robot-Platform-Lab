'use client'
import { useMemo } from 'react'
import { create } from 'zustand'
import { configService, eventBus, fragmentService } from '@/application/container'
import type { FragmentSnapshot } from '@/application/services/config-service'
import { expandFragments, type Expanded } from '@/domain/fragment'
import { validateConfig, type Issue } from '@/domain/validation/config'
import { ConfigValidationError } from '@/application/services/config-service'
import { afterSave, applyDraft, applyJsonText, createSession, discard, isDirty, type ConfigSession } from '@/application/config-session'
import type { ConfigRevision, MachineConfig, RevisionSource } from '@/domain/models/config'
import { useUiStore } from './ui-store'

const svc = configService
// 머신(Part)이 삭제되면 설정과 리비전도 정리한다.
eventBus.subscribe((e) => { if (e.type === 'machine.deleted') void svc.purge(e.partIds) })
// 다른 경로(Registry의 Add to Machine 등)가 설정을 저장하면, 저장 안 된 draft가 없을 때만 세션을 새로 읽는다.
eventBus.subscribe((e) => {
  if (e.type !== 'config.saved') return
  const st = useConfigStore.getState()
  if (e.partId !== st.partId || !st.session || e.version === st.version || isDirty(st.session)) return
  void Promise.all([svc.load(e.partId), svc.revisions(e.partId)]).then(([{ config, version }, revisions]) => {
    const cur = useConfigStore.getState()
    if (cur.partId === e.partId && cur.session && !isDirty(cur.session)) useConfigStore.setState({ session: createSession(config), version, revisions })
  })
})

const EMPTY_SNAP: FragmentSnapshot = { revisions: {}, names: {} }
// Fragment가 바뀌면(새 버전/태그/삭제) 화면이 쓰는 스냅샷을 다시 읽는다.
eventBus.subscribe((e) => {
  if (e.type === 'fragment.changed' || e.type === 'org.changed') void fragmentService.snapshot().then((snap) => useConfigStore.setState({ snap }))
})

interface ConfigState {
  snap: FragmentSnapshot
  partId: string | null
  session: ConfigSession | null
  version: number
  revisions: ConfigRevision[]
  selected: string | null
  loading: boolean
  load: (partId: string) => Promise<void>
  /** Builder/그래프/3D에서 설정 변경 */
  edit: (fn: (c: MachineConfig) => MachineConfig) => void
  setJsonText: (t: string) => void
  select: (name: string | null) => void
  save: (source: RevisionSource) => Promise<boolean>
  discard: () => void
  restore: (revisionId: string) => Promise<boolean>
}

export const useConfigStore = create<ConfigState>((set, get) => ({
  snap: EMPTY_SNAP, partId: null, session: null, version: 0, revisions: [], selected: null, loading: false,
  load: async (partId) => {
    const cur = get()
    // 같은 Part로 돌아오면(탭 이동) 저장 안 된 draft를 유지한다.
    if (cur.partId === partId && cur.session) return
    set({ loading: true })
    const [{ config, version }, revisions, snap] = await Promise.all([svc.load(partId), svc.revisions(partId), fragmentService.snapshot()])
    set({ snap, partId, session: createSession(config), version, revisions, selected: null, loading: false })
  },
  edit: (fn) => { const s = get().session; if (s) set({ session: applyDraft(s, fn(s.draft)) }) },
  setJsonText: (t) => { const s = get().session; if (s) set({ session: applyJsonText(s, t) }) },
  select: (selected) => set({ selected }),
  save: async (source) => {
    const { partId, session } = get()
    if (!partId || !session) return false
    if (session.jsonError) { useUiStore.getState().toast('error', 'JSON 오류를 먼저 고쳐 주세요.'); return false }
    try {
      const rev = await svc.save(partId, session.draft, source)
      if (!rev) { useUiStore.getState().toast('info', '변경 사항이 없습니다.'); return true }
      set({ session: afterSave(session.draft), version: rev.version, revisions: await svc.revisions(partId) })
      useUiStore.getState().toast('success', `v${rev.version} 저장됨 (${rev.summary})`)
      return true
    } catch (e) {
      useUiStore.getState().toast('error', e instanceof ConfigValidationError ? e.message : String(e))
      return false
    }
  },
  discard: () => { const s = get().session; if (s) set({ session: discard(s) }) },
  restore: async (revisionId) => {
    const { partId } = get()
    if (!partId) return false
    try {
      const rev = await svc.restore(partId, revisionId)
      const { config } = await svc.load(partId)
      set({ session: createSession(config), version: rev.version, revisions: await svc.revisions(partId), selected: null })
      useUiStore.getState().toast('success', `v${rev.version}로 복구했습니다 (${rev.summary})`)
      return true
    } catch (e) {
      useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e))
      return false
    }
  },
}))

export const selectDirty = (s: ConfigState) => (s.session ? isDirty(s.session) : false)

/** 로컬 설정 + Fragment → effective(읽기 전용 합성). 편집은 항상 로컬 설정(draft)에만 일어난다. */
export function useExpanded(config: MachineConfig | null | undefined): Expanded {
  const snap = useConfigStore((s) => s.snap)
  return useMemo(() => expandFragments(config ?? { components: [], services: [], modules: [] }, (id) => snap.revisions[id] ?? [], (id) => snap.names[id]), [config, snap])
}
/** effective 설정 검증 + Fragment 이슈. 저장 시 ConfigService.validate와 같은 결과. */
export function useValidation(config: MachineConfig | null | undefined): Issue[] {
  const ex = useExpanded(config)
  return useMemo(() => [...ex.issues.map((i) => ({ ...i, code: i.code as Issue['code'] })), ...validateConfig(ex.config)], [ex])
}
