'use client'
import { FleetTabs } from '@/components/fleet/fleet-view'
import { DashboardView } from '@/components/dashboard/dashboard-view'
export default function Page() { return <div className="flex h-full flex-col"><FleetTabs active="/fleet/dashboards" /><div className="min-h-0 flex-1 overflow-y-auto"><DashboardView /></div></div> }
