'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { ConfigureView } from '@/components/builder/configure-view'
import { useFleetStore } from '@/stores/fleet-store'

export default function Page() {
  const { machineId } = useParams<{ machineId: string }>()
  const machine = useFleetStore((s) => s.machines.find((m) => m.id === machineId))
  const part = useFleetStore((s) => s.parts.find((p) => p.machineId === machineId && p.isMain))
  if (!machine) return null
  return <Suspense fallback={null}><ConfigureView machine={machine} part={part} /></Suspense>
}
