'use client'
import { useEffect, type ReactNode } from 'react'
import { useFleetStore } from '@/stores/fleet-store'
import { ToastHost } from '@/components/common/ui'
import { GlobalNav } from './global-nav'

export function AppShell({ children }: { children: ReactNode }) {
  const { init, ready } = useFleetStore()
  useEffect(() => { void init() }, [init])
  return (
    <div className="flex h-screen flex-col">
      <GlobalNav />
      <div className="flex min-h-0 flex-1 flex-col">
        {ready ? children : <div className="p-8 text-muted" role="status">Loading…</div>}
      </div>
      <ToastHost />
    </div>
  )
}
