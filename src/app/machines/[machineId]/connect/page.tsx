'use client'
import { useParams } from 'next/navigation'
import { ConnectView } from '@/components/connect/connect-view'
import { useFleetStore } from '@/stores/fleet-store'

export default function Page() {
  const { machineId } = useParams<{ machineId: string }>()
  const machine = useFleetStore((s) => s.machines.find((m) => m.id === machineId))
  const part = useFleetStore((s) => s.parts.find((p) => p.machineId === machineId && p.isMain))
  return machine ? <ConnectView machine={machine} part={part} /> : null
}
