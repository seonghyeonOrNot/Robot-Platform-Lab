'use client'
import { useParams } from 'next/navigation'
import { FleetView } from '@/components/fleet/fleet-view'
import { EmptyState } from '@/components/common/ui'
import { useFleetStore } from '@/stores/fleet-store'

export default function Page() {
  const { locationId } = useParams<{ locationId: string }>()
  const exists = useFleetStore((s) => s.locations.some((l) => l.id === locationId))
  if (!exists) return <EmptyState title="Location을 찾을 수 없습니다" hint="삭제되었거나 잘못된 주소입니다. Fleet으로 돌아가세요." />
  return <FleetView locationId={locationId} />
}
