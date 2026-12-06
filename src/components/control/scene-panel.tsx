'use client'
import { useEffect, useState } from 'react'
import { Box, ChevronRight } from 'lucide-react'
import { SceneCanvas } from '@/components/scene/scene-canvas'
import { useVisuals } from '@/components/scene/use-visuals'
import { jointAnglesFromStates } from '@/domain/capability'
import type { MachineConfig } from '@/domain/models/config'
import type { RuntimeState } from '@/domain/models/runtime'

const NO_OVERRIDES = {}
/**
 * Control 화면 곁의 3D 패널: 서보 카드를 움직이면 같은 화면에서 형상이 따라 움직인다.
 * 저장된 설정 + 런타임 상태를 읽기만 하며(Monitor와 같은 렌더러), 선택한 카드의 부품을 강조한다.
 */
export function ControlScenePanel({ partId, config, states, focused, onFocus }: {
  partId: string | undefined; config: MachineConfig; states: Record<string, RuntimeState> | undefined; focused: string | null; onFocus: (n: string | null) => void
}) {
  const [open, setOpen] = useState(true)
  useEffect(() => { if (window.innerWidth < 1100) setOpen(false) }, []) // 좁은 창에서는 카드가 우선: 처음엔 접어 둔다
  const { visuals, loadMesh } = useVisuals(partId)
  if (!open) return (
    <button className="btn m-3 h-fit shrink-0 self-start" aria-label="3D 패널 열기" onClick={() => setOpen(true)}><Box size={14} />3D</button>)
  return (
    <aside className="sticky top-0 flex h-[calc(100vh-14rem)] min-h-80 w-[420px] shrink-0 flex-col border-l border-line bg-panel" aria-label="3D 패널">
      <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs font-semibold"><Box size={13} />3D (Monitor)
        <span className="font-normal text-muted">{focused ? `선택: ${focused}` : '카드를 누르면 해당 부품이 강조됩니다'}</span>
        <button className="btn ml-auto !px-1.5 !py-0.5" aria-label="3D 패널 접기" onClick={() => setOpen(false)}><ChevronRight size={13} /></button></div>
      <div className="min-h-0 flex-1">
        <SceneCanvas config={config} overrides={NO_OVERRIDES} jointAngles={jointAnglesFromStates(config, states as never)} selected={focused} mode="monitor"
          prefs={{ grid: true, frames: false, names: false, shapes: true, shapeOpacity: 1 }} visuals={visuals} loadMesh={loadMesh} fitSignal={1}
          onSelect={onFocus} onGestureStart={() => {}} onTranslate={() => {}} />
      </div>
    </aside>
  )
}
