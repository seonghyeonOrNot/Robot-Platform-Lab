'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ResizablePanels } from '@/components/layout/resizable-panels'
import { LocationTree } from './location-tree'
import { MachineTable } from './machine-table'

const TABS = [
  { href: '/fleet', label: 'Locations' }, { href: '/fleet/machines', label: 'Machines' },
  { href: '/fleet/fragments', label: 'Fragments' }, { href: '/fleet/dashboards', label: 'Dashboards' },
]

export function FleetTabs({ active }: { active: string }) {
  return (
    <div className="flex gap-1 border-b border-line bg-panel px-4" role="tablist">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} role="tab" aria-selected={t.href === active}
          className={clsx('border-b-2 px-3 py-2 font-medium', t.href === active ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink')}>{t.label}</Link>
      ))}
    </div>
  )
}

export function FleetView({ locationId }: { locationId: string | null }) {
  const router = useRouter()
  return (
    <>
      <FleetTabs active="/fleet" />
      <ResizablePanels storageKey="fleet-left" left={<LocationTree selectedId={locationId} onSelect={(id) => router.push(id ? `/fleet/locations/${id}` : '/fleet')} />}>
        <MachineTable locationId={locationId} />
      </ResizablePanels>
    </>
  )
}
