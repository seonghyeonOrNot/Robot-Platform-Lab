'use client'
import { Suspense } from 'react'
import { DataView } from '@/components/data/data-view'
export default function Page() { return <Suspense fallback={null}><DataView /></Suspense> }
