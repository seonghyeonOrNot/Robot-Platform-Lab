'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import { Bot } from 'lucide-react'
import { useFleetStore } from '@/stores/fleet-store'
import { useUiStore, type Role } from '@/stores/ui-store'

const NAV = [
  { href: '/fleet', label: 'Fleet' },
  { href: '/data', label: 'Data' },
  { href: '/registry', label: 'Registry' },
  { href: '/organization', label: 'Organization' },
  { href: '/manual', label: 'Manual' },
]

export function GlobalNav() {
  const path = usePathname()
  const org = useFleetStore((s) => s.organizations[0])
  const { role, setRole } = useUiStore()
  const active = (h: string) => path === h || path.startsWith(h + '/') || (h === '/fleet' && path.startsWith('/machines'))
  return (
    <header className="flex h-12 shrink-0 items-center gap-6 border-b border-line bg-panel px-4">
      <Link href="/fleet" className="flex items-center gap-2 font-semibold"><Bot size={18} className="text-accent" />Robot Simulation Club</Link>
      <nav className="flex gap-1" aria-label="Global">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href}
            className={clsx('rounded px-3 py-1.5 font-medium', active(n.href) ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink')}>
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3 text-xs text-muted">
        <span>{org?.name ?? '…'}</span>
        <label className="flex items-center gap-1">Role <span className="rounded border border-dashed border-amber-500 px-1 text-[10px] text-amber-700">MOCK</span>
          <select aria-label="Mock role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded border border-line bg-white px-1 py-0.5">
            <option value="owner">Owner</option><option value="operator">Operator</option><option value="member">Member</option>
          </select>
        </label>
      </div>
    </header>
  )
}
