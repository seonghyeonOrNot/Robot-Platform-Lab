import { Suspense } from 'react'
import { ManualView } from '@/components/manual/manual-view'
export default function Page() { return <Suspense fallback={null}><ManualView /></Suspense> }
