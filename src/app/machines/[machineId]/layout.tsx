'use client'
import { useParams, usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { Breadcrumb } from '@/components/layout/breadcrumb'
import { MachineNav, canOpenTab } from '@/components/layout/machine-nav'
import { EmptyState, StatusBadge } from '@/components/common/ui'
import { locationPath, useFleetStore } from '@/stores/fleet-store'
import { useUiStore } from '@/stores/ui-store'

export default function MachineLayout({ children }: { children: ReactNode }) {
  const { machineId } = useParams<{ machineId: string }>()
  const path = usePathname()
  const { machines, locations, parts, setStatus } = useFleetStore()
  const role = useUiStore((s) => s.role)
  const m = machines.find((x) => x.id === machineId)
  if (!m) return <EmptyState title="Machine을 찾을 수 없습니다" hint="삭제되었거나 잘못된 주소입니다. Fleet 목록으로 돌아가세요." />
  const slug = path.split('/')[3] ?? ''
  const main = parts.find((p) => p.machineId === m.id && p.isMain)
  const crumbs = [{ label: 'Fleet', href: '/fleet' },
    ...locationPath(locations, m.locationId).map((l) => ({ label: l })), { label: m.name }]
  return (
    <>
      <div className="flex items-center gap-4 border-b border-line bg-panel px-4 pt-3 pb-2">
        <div>
          <Breadcrumb items={crumbs} />
          <div className="mt-1 flex items-center gap-3"><h1 className="text-lg font-semibold">{m.name}</h1><StatusBadge status={m.status} />
            {main && <span className="text-xs text-muted">Part: {main.name}</span>}</div>
        </div>
        <button className="btn ml-auto" onClick={() => setStatus(m.id, m.status === 'online' ? 'offline' : 'online')}>
          {m.status === 'online' ? 'Go offline (mock)' : 'Go online (mock)'}
        </button>
      </div>
      <MachineNav machineId={m.id} role={role} />
      <div className="min-h-0 flex-1 overflow-auto">
        {canOpenTab(role, slug) ? children : <EmptyState title="이 역할은 이 탭을 볼 수 없습니다" hint="Operator는 Control 탭만 사용할 수 있습니다(Mock 권한, 실제 보안 아님)." />}
      </div>
    </>
  )
}
