import type { Metadata } from 'next'
import './globals.css'
import { AppShell } from '@/components/layout/app-shell'

export const metadata: Metadata = { title: 'Robot Simulation Club', description: '로봇 개발 플랫폼 학습용 클론 (Mock)' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body><AppShell>{children}</AppShell></body></html>
}
