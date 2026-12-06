'use client'
import { useCallback, useEffect, useState } from 'react'
import { assetService } from '@/application/container'
import type { Visual } from '@/domain/mjcf'

/** Part의 3D 형상(MJCF 가져오기 결과)을 Asset 저장소에서 읽는다. 설정(Configuration)과는 별개 데이터. */
export function useVisuals(partId: string | undefined) {
  const [visuals, setVisuals] = useState<Record<string, Visual[]> | undefined>(undefined)
  useEffect(() => {
    let live = true
    setVisuals(undefined)
    if (partId) void assetService.getVisualSet(partId).then((s) => { if (live) setVisuals(s?.visuals) })
    return () => { live = false }
  }, [partId])
  const loadMesh = useCallback((file: string) => (partId ? assetService.getMesh(partId, file) : Promise.resolve(undefined)), [partId])
  return { visuals, loadMesh }
}
