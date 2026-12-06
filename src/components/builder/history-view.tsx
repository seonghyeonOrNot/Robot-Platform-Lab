'use client'
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { History as HistoryIcon, RotateCcw } from 'lucide-react'
import { stringify } from '@/application/config-session'
import { lineDiff } from '@/domain/config-diff'
import { emptyConfig } from '@/domain/models/config'
import { ConfirmDialog } from '@/components/fleet/dialogs'
import { EmptyState, MockBadge } from '@/components/common/ui'
import { selectDirty, useConfigStore } from '@/stores/config-store'

export function HistoryView() {
  const { revisions, version, restore } = useConfigStore()
  const dirty = useConfigStore(selectDirty)
  const [sel, setSel] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const rev = revisions.find((r) => r.id === (sel ?? revisions[0]?.id))
  const prev = rev ? revisions.find((r) => r.version === rev.version - 1) : undefined
  const diff = useMemo(() => rev ? lineDiff(stringify(prev?.config ?? emptyConfig()), stringify(rev.config)) : [], [rev, prev])

  if (revisions.length === 0) return <EmptyState title="저장된 리비전이 없습니다" hint="Builder나 JSON에서 변경 후 Save하면 이력이 쌓입니다." />
  return (
    <div className="flex h-full">
      <div className="w-80 shrink-0 overflow-auto border-r border-line bg-panel">
        <div className="flex items-center gap-2 px-4 py-2 text-xs text-muted"><HistoryIcon size={13} />Revisions <MockBadge>학습용</MockBadge></div>
        <ul>
          {revisions.map((r) => (
            <li key={r.id}>
              <button onClick={() => setSel(r.id)} className={clsx('w-full border-t border-line px-4 py-2 text-left', rev?.id === r.id ? 'bg-accent-soft' : 'hover:bg-bg')}>
                <div className="flex items-center gap-2"><b>v{r.version}</b>{r.version === version && <span className="rounded bg-green-100 px-1.5 text-[10px] font-medium text-green-800">current</span>}
                  <span className="ml-auto rounded bg-bg px-1.5 text-[10px] text-muted">{r.source}</span></div>
                <div className="truncate text-xs">{r.summary}</div>
                <div className="text-[11px] text-muted">{new Date(r.savedAt).toLocaleString()} · {r.savedBy}</div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 flex-1 overflow-auto">
        {rev && <>
          <div className="flex items-center gap-3 border-b border-line bg-panel px-4 py-2">
            <div className="text-sm"><b>v{rev.version}</b> <span className="text-muted">vs {prev ? `v${prev.version}` : '(빈 설정)'}</span></div>
            <button className="btn ml-auto" disabled={rev.version === version} onClick={() => setConfirm(true)}><RotateCcw size={14} />이 버전으로 복구</button>
          </div>
          <pre className="p-0 font-mono text-xs leading-5" aria-label="JSON Diff">
            {diff.map((l, i) => (
              <div key={i} className={clsx('whitespace-pre px-4', l.type === 'add' && 'bg-green-50 text-green-800', l.type === 'del' && 'bg-red-50 text-red-800')}>
                <span className="inline-block w-4 select-none opacity-60">{l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}</span>{l.text}
              </div>
            ))}
          </pre>
        </>}
      </div>
      {confirm && rev && <ConfirmDialog title="버전 복구" confirmLabel="복구" onClose={() => setConfirm(false)}
        message={`v${rev.version}의 설정으로 되돌려 새 리비전(v${version + 1})으로 저장합니다. 이력은 삭제되지 않습니다.${dirty ? ' 저장하지 않은 변경 사항은 사라집니다.' : ''}`}
        onConfirm={() => restore(rev.id)} />}
    </div>
  )
}
