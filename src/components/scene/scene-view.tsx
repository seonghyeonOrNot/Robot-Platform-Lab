'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { Maximize2, Redo2, Undo2 } from 'lucide-react'
import { ResizablePanels } from '@/components/layout/resizable-panels'
import { UnsavedBar } from '@/components/builder/unsaved-bar'
import { MockBadge } from '@/components/common/ui'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { addFrame, setTranslation } from '@/domain/models/config-ops'
import { validateFrames } from '@/domain/validation/config'
import { useConfigStore, useExpanded } from '@/stores/config-store'
import { jointAnglesFromStates } from '@/domain/capability'
import { useRuntimeStore } from '@/stores/runtime-store'
import { NO_OVERRIDES, useMotionStore } from '@/stores/motion-store'
import { useSceneStore } from '@/stores/scene-store'
import { FrameDetails } from './frame-details'
import { LABEL_ALL_MAX, SceneCanvas, type ScenePrefs } from './scene-canvas'
import { useVisuals } from './use-visuals'
import { WorldTree } from './world-tree'

const MODES = [
  { id: 'monitor', label: 'Monitor', hint: '저장된 설정 + 런타임 상태(읽기 전용)' },
  { id: 'build', label: 'Build', hint: 'draft 편집 → Save 시 새 revision' },
] as const

export function SceneView({ machine, part }: { machine: Machine; part: MachinePart | undefined }) {
  const mode = useSearchParams().get('mode') === 'build' ? 'build' : 'monitor'
  const { load, session, loading, selected, select, version } = useConfigStore()
  const { begin, live, apply, undo, redo, reset, past, future } = useSceneStore()
  const overrides = useMotionStore((s) => s.overrides[machine.id] ?? NO_OVERRIDES)
  const motion = useMotionStore((s) => s.states[machine.id])
  const rtStates = useRuntimeStore((s) => s.states[machine.id])
  const syncRt = useRuntimeStore((s) => s.sync)
  useEffect(() => { if (machine.status === 'online') void syncRt(machine.id) }, [machine.id, machine.status, syncRt])
  const [prefs, setPrefs] = useState<ScenePrefs>({ grid: true, frames: true, names: true, shapes: true, shapeOpacity: 1 })
  const [fitSignal, setFitSignal] = useState(0)
  const { visuals, loadMesh } = useVisuals(part?.id)
  useEffect(() => { if (part) void load(part.id) }, [part, load])
  useEffect(() => { reset() }, [version, part?.id, reset])
  // 모드 전환 시 Undo 기록은 유지하되 Monitor에서는 편집 불가
  const local = session ? (mode === 'build' ? session.draft : session.saved) : null
  const ex = useExpanded(local)
  const config = local ? ex.config : null
  const jointAngles = useMemo(() => (config && mode === 'monitor' ? jointAnglesFromStates(config, rtStates as never) : undefined), [config, mode, rtStates])
  const frameIssues = useMemo(() => (config ? validateFrames(config) : []), [config])
  if (!part) return <div className="p-6 text-muted">이 Machine에 Part가 없습니다.</div>
  if (loading || !session || !config) return <div className="p-6 text-muted" role="status">설정 불러오는 중…</div>
  const editable = mode === 'build'

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line bg-bg px-4 py-2">
        <div className="flex gap-1" role="tablist" aria-label="Scene 모드">
          {MODES.map((m) => (
            <Link key={m.id} replace role="tab" aria-label={m.label} aria-selected={mode === m.id} title={m.hint} href={`/machines/${machine.id}/scene?mode=${m.id}`}
              className={clsx('rounded border px-3 py-1 text-sm font-medium', mode === m.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink')}>{m.label}</Link>
          ))}
          <Link href={`/machines/${machine.id}/motion`} title="Move 모드는 Motion 탭과 통합했습니다 (학습용 단순화)" className="rounded border border-dashed border-line px-3 py-1 text-sm text-muted hover:text-ink">Move → Motion</Link>
          <span title="Replay는 이번 범위에서 제외(P2)" className="rounded border border-dashed border-line px-3 py-1 text-sm text-muted/60">Replay (P2)</span>
        </div>
        {editable && <>
          <button className="btn" aria-label="Undo" disabled={past.length === 0} onClick={undo}><Undo2 size={14} />Undo</button>
          <button className="btn" aria-label="Redo" disabled={future.length === 0} onClick={redo}><Redo2 size={14} />Redo</button>
        </>}
        <div className="ml-auto flex items-center gap-3 text-xs text-muted">
          <button className="btn" aria-label="전체 보기" title="모든 리소스가 보이도록 카메라를 맞춥니다" onClick={() => setFitSignal((n) => n + 1)}><Maximize2 size={14} />전체 보기</button>
          {(['grid', 'frames', 'names', 'shapes'] as const).map((k) => (
            <label key={k} className="flex items-center gap-1" title={k === 'names' ? `리소스가 ${LABEL_ALL_MAX}개를 넘으면 선택한 것의 이름만 표시합니다` : undefined}><input type="checkbox" checked={prefs[k]} onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })} />{k === 'grid' ? '격자' : k === 'frames' ? '축' : k === 'names' ? '이름' : '형상'}</label>
          ))}
          {visuals && prefs.shapes && (
            <label className="flex items-center gap-1" title="강체 형상의 불투명도">투명도
              <input type="range" aria-label="형상 불투명도" min={10} max={100} step={5} value={Math.round((prefs.shapeOpacity ?? 1) * 100)}
                onChange={(e) => setPrefs({ ...prefs, shapeOpacity: Number(e.target.value) / 100 })} className="w-24" />
              <span className="w-8 tabular-nums">{Math.round((prefs.shapeOpacity ?? 1) * 100)}%</span></label>)}
        </div>
      </div>
      {editable
        ? <UnsavedBar source="scene" />
        : <div className="flex items-center gap-2 border-b border-line bg-panel px-4 py-1.5 text-xs text-muted">저장된 v{version} 설정을 표시합니다. 편집하려면 Build 모드로 전환하세요.
            {motion && motion.status !== 'idle' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">Motion: {motion.status}{motion.resource ? ` · ${motion.resource}` : ''}</span>}
            <MockBadge>Mock Scene</MockBadge></div>}
      {editable && <div className="border-b border-line bg-amber-50 px-4 py-1 text-xs text-amber-900" role="note">Build 모드: 객체를 선택하고 축 핸들을 끌거나 Details에서 값을 바꾸세요. Save 전까지 Runtime에는 반영되지 않습니다.</div>}
      {frameIssues.some((i) => i.severity === 'error') && <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-1 text-xs text-err">Frame 오류: {frameIssues.filter((i) => i.severity === 'error').map((i) => i.message).join(' · ')}</div>}
      <div className="flex min-h-0 flex-1 flex-col">
        <ResizablePanels storageKey="scene" initial={240} rightInitial={320}
          left={<WorldTree config={config} selected={selected} onSelect={select} editable={editable} onAddFrame={(n) => { apply((c) => addFrame(c, n)); select(n) }} />}
          right={<FrameDetails config={config} name={selected} editable={editable && !(selected && ex.provenance[selected])} overrides={mode === 'monitor' ? overrides : NO_OVERRIDES} />}>
          <SceneCanvas visuals={visuals} loadMesh={loadMesh} fitSignal={fitSignal} config={config} overrides={overrides} jointAngles={jointAngles} selected={selected} mode={mode} prefs={prefs}
            movingResource={motion?.status === 'moving' ? motion.resource : null} target={mode === 'monitor' && motion && (motion.status === 'moving' || motion.status === 'planning') ? motion.target : null}
            onSelect={select} onGestureStart={begin}
            onTranslate={(n, t) => live((c) => setTranslation(c, n, t))} />
        </ResizablePanels>
      </div>
    </div>
  )
}
