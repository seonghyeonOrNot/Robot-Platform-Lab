'use client'
import { FleetTabs } from '@/components/fleet/fleet-view'
import { FragmentsView } from '@/components/fragments/fragments-view'
export default function Page() { return <div className="flex h-full flex-col"><FleetTabs active="/fleet/fragments" /><div className="min-h-0 flex-1"><FragmentsView /></div></div> }
