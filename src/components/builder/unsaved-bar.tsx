'use client'
import { useEffect } from 'react'
import { AlertTriangle, RotateCcw, Save } from 'lucide-react'
import { hasErrors } from '@/domain/validation/config'
import { selectDirty, useConfigStore, useValidation } from '@/stores/config-store'
import type { RevisionSource } from '@/domain/models/config'

export function UnsavedBar({ source }: { source: RevisionSource }) {
  const session = useConfigStore((s) => s.session)
  const version = useConfigStore((s) => s.version)
  const dirty = useConfigStore(selectDirty)
  const issues = useValidation(session?.draft)
  const { save, discard } = useConfigStore()
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])
  if (!session) return null
  
  const errs = issues.filter((i) => i.severity === 'error').length
  return (
    <div className="flex items-center gap-3 border-b border-line bg-panel px-4 py-2" role="region" aria-label="저장 상태">
      <span className="text-xs text-muted">저장된 버전 v{version}</span>
      {dirty ? <span className="flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"><AlertTriangle size={12} />저장하지 않은 변경</span>
        : <span className="text-xs text-muted">변경 없음</span>}
      {errs > 0 && <span className="text-xs font-medium text-err">검증 오류 {errs}건 — 저장 불가</span>}
      <div className="ml-auto flex gap-2">
        <button className="btn" disabled={!dirty} onClick={discard}><RotateCcw size={14} />Discard</button>
        <button className="btn btn-primary" disabled={!dirty || hasErrors(issues) || !!session.jsonError} onClick={() => save(source)}><Save size={14} />Save</button>
      </div>
    </div>
  )
}
