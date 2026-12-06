'use client'
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useConfigStore, useValidation } from '@/stores/config-store'

export function ValidationPanel() {
  const { session, select } = useConfigStore()
  const issues = useValidation(session!.draft)
  if (issues.length === 0) return <div className="flex items-center gap-2 px-4 py-2 text-xs text-ok"><CheckCircle2 size={14} />검증 통과</div>
  return (
    <ul className="max-h-40 overflow-auto px-2 py-1 text-xs" aria-label="검증 결과">
      {issues.map((i, k) => (
        <li key={k}>
          <button className="flex w-full items-start gap-2 rounded px-2 py-1 text-left hover:bg-bg" onClick={() => i.resource && select(i.resource)}>
            {i.severity === 'error' ? <AlertCircle size={14} className="mt-px shrink-0 text-err" /> : <AlertTriangle size={14} className="mt-px shrink-0 text-warn" />}
            <span>{i.message}</span><span className="ml-auto shrink-0 text-muted">{i.code}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
