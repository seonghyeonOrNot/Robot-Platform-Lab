'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Search } from 'lucide-react'
import type { Machine, MachineStatus } from '@/domain/models/fleet'
import { descendantIds } from '@/domain/validation/fleet'
import { EmptyState, StatusBadge } from '@/components/common/ui'
import { locationPath, useFleetStore } from '@/stores/fleet-store'
import { ConfirmDialog, CreateMachineDialog, NameDialog, SelectDialog } from './dialogs'

type Dlg = { kind: 'create' } | { kind: 'rename' | 'move' | 'delete'; m: Machine } | null

export function MachineTable({ locationId }: { locationId: string | null }) {
  const { machines, locations, createMachine, renameMachine, moveMachine, deleteMachine, setStatus } = useFleetStore()
  const [q, setQ] = useState('')
  const [status, setStatusFilter] = useState<'all' | MachineStatus>('all')
  const [dlg, setDlg] = useState<Dlg>(null)

  const scope = useMemo(() => locationId ? new Set([locationId, ...descendantIds(locations, locationId)]) : null, [locationId, locations])
  const rows = machines
    .filter((m) => !scope || scope.has(m.locationId))
    .filter((m) => status === 'all' || m.status === status)
    .filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))
  const all = scope ? machines.filter((m) => scope.has(m.locationId)) : machines
  const n = (s: MachineStatus) => all.filter((m) => m.status === s).length

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-4 text-sm">
          <span><b>{all.length}</b> <span className="text-muted">Machines</span></span>
          <span><b>{n('online')}</b> <span className="text-muted">Online</span></span>
          <span><b>{n('offline')}</b> <span className="text-muted">Offline</span></span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative"><Search size={14} className="absolute left-2 top-2.5 text-muted" />
            <input aria-label="Machine 검색" placeholder="Search machines..." className="input !pl-7" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select aria-label="상태 필터" className="input !w-auto" value={status} onChange={(e) => setStatusFilter(e.target.value as typeof status)}>
            <option value="all">All status</option><option value="online">Online</option><option value="offline">Offline</option><option value="awaiting_setup">Awaiting setup</option>
          </select>
          <button className="btn btn-primary" disabled={locations.length === 0} onClick={() => setDlg({ kind: 'create' })}><Plus size={14} />Add machine</button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState title={all.length === 0 ? '아직 Machine이 없습니다' : '조건에 맞는 Machine이 없습니다'}
          hint={all.length === 0 ? 'Add machine으로 첫 Machine을 만들어 보세요.' : '검색어나 상태 필터를 바꿔 보세요.'} /></div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead className="bg-bg text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-2">Machine</th><th className="px-4 py-2">Location</th><th className="px-4 py-2">Status</th><th className="px-4 py-2 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="px-4 py-2"><Link className="font-medium text-accent hover:underline" href={`/machines/${m.id}/configure`}>{m.name}</Link></td>
                  <td className="px-4 py-2 text-muted">{locationPath(locations, m.locationId).join(' / ')}</td>
                  <td className="px-4 py-2"><StatusBadge status={m.status} /></td>
                  <td className="px-4 py-2 text-right text-xs">
                    <span className="inline-flex gap-1">
                      <button className="btn !px-2 !py-0.5" onClick={() => setStatus(m.id, m.status === 'online' ? 'offline' : 'online')}>{m.status === 'online' ? 'Go offline' : 'Go online'}</button>
                      <button className="btn !px-2 !py-0.5" onClick={() => setDlg({ kind: 'rename', m })}>Rename</button>
                      <button className="btn !px-2 !py-0.5" onClick={() => setDlg({ kind: 'move', m })}>Move</button>
                      <button className="btn btn-danger !px-2 !py-0.5" onClick={() => setDlg({ kind: 'delete', m })}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Online/Offline 전환은 학습용 Mock 동작입니다(실제 연결 아님). 처음이신가요? <Link href="/manual" className="text-accent underline">매뉴얼 보기</Link></p>

      {dlg?.kind === 'create' && <CreateMachineDialog defaultLocationId={locationId} onClose={() => setDlg(null)} onSubmit={async (l, n) => (await createMachine(l, n)) !== null} />}
      {dlg?.kind === 'rename' && <NameDialog title="Machine 이름 변경" label="이름" initial={dlg.m.name} onClose={() => setDlg(null)} onSubmit={(v) => renameMachine(dlg.m.id, v)} />}
      {dlg?.kind === 'move' && <SelectDialog title={`"${dlg.m.name}" 이동`} label="Location" initial={dlg.m.locationId} onClose={() => setDlg(null)}
        options={locations.map((l) => ({ value: l.id, label: locationPath(locations, l.id).join(' / ') }))} onSubmit={(v) => moveMachine(dlg.m.id, v)} />}
      {dlg?.kind === 'delete' && <ConfirmDialog title="Machine 삭제" message={`"${dlg.m.name}"과(와) 모든 Part가 삭제됩니다. 되돌릴 수 없습니다.`} onClose={() => setDlg(null)} onConfirm={() => deleteMachine(dlg.m.id)} />}
    </div>
  )
}

