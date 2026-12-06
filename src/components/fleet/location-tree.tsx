'use client'
import { useState } from 'react'
import clsx from 'clsx'
import { FolderTree, Pencil, Plus, Trash2, MoveRight } from 'lucide-react'
import { MAX_LOCATION_DEPTH, type Location } from '@/domain/models/fleet'
import { descendantIds, locationDepth, subtreeHeight } from '@/domain/validation/fleet'
import { useFleetStore } from '@/stores/fleet-store'
import { ConfirmDialog, NameDialog, SelectDialog } from './dialogs'

type Dlg = { kind: 'create'; parentId: string | null } | { kind: 'rename' | 'move' | 'delete'; loc: Location } | null

export function LocationTree({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { locations, machines, createLocation, renameLocation, moveLocation, deleteLocation } = useFleetStore()
  const [dlg, setDlg] = useState<Dlg>(null)
  const count = (id: string) => machines.filter((m) => m.locationId === id).length

  const Node = ({ loc, depth }: { loc: Location; depth: number }) => {
    const kids = locations.filter((l) => l.parentId === loc.id).sort((a, b) => a.name.localeCompare(b.name))
    return (
      <li>
        <div className={clsx('group flex items-center gap-1 rounded px-2 py-1', selectedId === loc.id ? 'bg-accent-soft text-accent' : 'hover:bg-bg')}
          style={{ paddingLeft: 8 + depth * 14 }}>
          <button className="flex-1 truncate text-left" onClick={() => onSelect(loc.id)}>
            {loc.name} <span className="text-xs text-muted">{count(loc.id)}</span>
          </button>
          <span className="hidden gap-0.5 group-hover:flex group-focus-within:flex">
            {depth + 1 < MAX_LOCATION_DEPTH && <IconBtn label={`${loc.name}에 하위 Location 추가`} onClick={() => setDlg({ kind: 'create', parentId: loc.id })}><Plus size={13} /></IconBtn>}
            <IconBtn label={`${loc.name} 이름 변경`} onClick={() => setDlg({ kind: 'rename', loc })}><Pencil size={13} /></IconBtn>
            <IconBtn label={`${loc.name} 이동`} onClick={() => setDlg({ kind: 'move', loc })}><MoveRight size={13} /></IconBtn>
            <IconBtn label={`${loc.name} 삭제`} onClick={() => setDlg({ kind: 'delete', loc })}><Trash2 size={13} /></IconBtn>
          </span>
        </div>
        {kids.length > 0 && <ul>{kids.map((k) => <Node key={k.id} loc={k} depth={depth + 1} />)}</ul>}
      </li>
    )
  }

  const roots = locations.filter((l) => !l.parentId).sort((a, b) => a.name.localeCompare(b.name))

  const moveOptions = (loc: Location) => {
    const blocked = new Set([loc.id, ...descendantIds(locations, loc.id)])
    const h = subtreeHeight(locations, loc.id)
    return [{ value: '', label: '(최상위)' }, ...locations
      .filter((l) => !blocked.has(l.id) && locationDepth(locations, l.id) + h <= MAX_LOCATION_DEPTH)
      .map((l) => ({ value: l.id, label: '  '.repeat(locationDepth(locations, l.id) - 1) + l.name }))]
  }
  const delInfo = (loc: Location) => {
    const ids = [loc.id, ...descendantIds(locations, loc.id)]
    return { subs: ids.length - 1, ms: machines.filter((m) => ids.includes(m.locationId)).length }
  }

  return (
    <div className="p-2">
      <div className="mb-2 flex items-center justify-between px-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><FolderTree size={13} />Locations</span>
        <button className="btn !px-2 !py-1" aria-label="Location 추가" onClick={() => setDlg({ kind: 'create', parentId: null })}><Plus size={14} /></button>
      </div>
      <button className={clsx('mb-1 w-full rounded px-2 py-1 text-left', selectedId === null ? 'bg-accent-soft text-accent' : 'hover:bg-bg')} onClick={() => onSelect(null)}>
        All machines <span className="text-xs text-muted">{machines.length}</span>
      </button>
      <ul>{roots.map((l) => <Node key={l.id} loc={l} depth={0} />)}</ul>

      {dlg?.kind === 'create' && <NameDialog title="Location 추가" label="이름" submitLabel="추가" onClose={() => setDlg(null)} onSubmit={(n) => createLocation(n, dlg.parentId)} />}
      {dlg?.kind === 'rename' && <NameDialog title="이름 변경" label="이름" initial={dlg.loc.name} onClose={() => setDlg(null)} onSubmit={(n) => renameLocation(dlg.loc.id, n)} />}
      {dlg?.kind === 'move' && <SelectDialog title={`"${dlg.loc.name}" 이동`} label="새 상위 Location" options={moveOptions(dlg.loc)} initial={dlg.loc.parentId ?? ''}
        onClose={() => setDlg(null)} onSubmit={(v) => moveLocation(dlg.loc.id, v || null)} />}
      {dlg?.kind === 'delete' && (() => { const { subs, ms } = delInfo(dlg.loc); return (
        <ConfirmDialog title="Location 삭제" onClose={() => setDlg(null)}
          message={subs + ms > 0 ? `"${dlg.loc.name}"과(와) 하위 Location ${subs}개, Machine ${ms}대가 함께 삭제됩니다. 되돌릴 수 없습니다.` : `"${dlg.loc.name}"을(를) 삭제할까요?`}
          onConfirm={async () => { const ok = await deleteLocation(dlg.loc.id, subs + ms > 0); if (ok && selectedId === dlg.loc.id) onSelect(null); return ok }} />) })()}
    </div>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} onClick={onClick} className="rounded p-1 text-muted hover:bg-white hover:text-ink">{children}</button>
}
