'use client'
import { FleetTabs } from '@/components/fleet/fleet-view'
import { MachineTable } from '@/components/fleet/machine-table'
export default function Page() { return <><FleetTabs active="/fleet/machines" /><div className="flex-1 overflow-auto"><MachineTable locationId={null} /></div></> }
