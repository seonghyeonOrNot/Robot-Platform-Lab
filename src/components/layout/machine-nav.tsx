'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import type { Role } from '@/stores/ui-store'

export const MACHINE_TABS = [
  { slug: 'configure', label: 'Configure' }, { slug: 'control', label: 'Control' }, { slug: 'logs', label: 'Logs' },
  { slug: 'connect', label: 'Connect' }, { slug: 'scene', label: '3D Scene' }, { slug: 'motion', label: 'Motion' },
] as const

/** Operator는 Control 탭만 접근(공식 RBAC). 클라이언트 가드일 뿐 보안이 아님. */
export const canOpenTab = (role: Role, slug: string) => role !== 'operator' || slug === 'control'

export function MachineNav({ machineId, role }: { machineId: string; role: Role }) {
  const path = usePathname()
  return (
    <nav className="flex gap-1 border-b border-line bg-panel px-4" aria-label="Machine" role="tablist">
      {MACHINE_TABS.map((t) => {
        const href = `/machines/${machineId}/${t.slug}`
        const on = path.startsWith(href)
        const ok = canOpenTab(role, t.slug)
        return (
          <Link key={t.slug} href={href} role="tab" aria-selected={on} aria-disabled={!ok}
            className={clsx('border-b-2 px-3 py-2 font-medium', on ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink', !ok && 'opacity-50')}>
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
