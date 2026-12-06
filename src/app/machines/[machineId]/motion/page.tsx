'use client'
import { useParams } from 'next/navigation'
import { MotionView } from '@/components/scene/motion-view'
import { useFleetStore } from '@/stores/fleet-store'

export default function Page() {
  const { machineId } = useParams<{ machineId: string }>()
  const machine = useFleetStore((s) => s.machines.find((m) => m.id === machineId))
  const part = useFleetStore((s) => s.parts.find((p) => p.machineId === machineId && p.isMain))
  if (!machine) return null
  return <MotionView machine={machine} part={part} />
}
