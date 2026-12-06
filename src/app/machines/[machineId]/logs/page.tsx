'use client'
import { useParams } from 'next/navigation'
import { LogsView } from '@/components/logs/logs-view'
import { useFleetStore } from '@/stores/fleet-store'

export default function Page() {
  const { machineId } = useParams<{ machineId: string }>()
  const machine = useFleetStore((s) => s.machines.find((m) => m.id === machineId))
  return machine ? <LogsView machine={machine} /> : null
}
