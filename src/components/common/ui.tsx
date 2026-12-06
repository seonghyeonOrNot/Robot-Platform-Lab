'use client'
import { useEffect, type ReactNode } from 'react'
import clsx from 'clsx'
import { X } from 'lucide-react'
import type { MachineStatus } from '@/domain/models/fleet'
import { useUiStore } from '@/stores/ui-store'

const STATUS: Record<MachineStatus, { label: string; cls: string }> = {
  online: { label: 'Online', cls: 'bg-green-100 text-green-800' },
  offline: { label: 'Offline', cls: 'bg-gray-200 text-gray-700' },
  awaiting_setup: { label: 'Awaiting setup', cls: 'bg-amber-100 text-amber-800' },
}
export function StatusBadge({ status }: { status: MachineStatus }) {
  const s = STATUS[status]
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', s.cls)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />{s.label}
    </span>
  )
}

export const MockBadge = ({ children = 'MOCK' }: { children?: ReactNode }) => (
  <span className="rounded border border-dashed border-amber-500 px-1.5 text-[10px] font-semibold tracking-wide text-amber-700">{children}</span>
)

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-14 text-center">
      <div className="font-medium">{title}</div>
      {hint && <div className="max-w-sm text-muted">{hint}</div>}
      {action}
    </div>
  )
}

export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onMouseDown={onClose}>
      <div role="dialog" aria-label={title} className="card w-[440px] max-w-[92vw] shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="font-semibold">{title}</div>
          <button aria-label="닫기" onClick={onClose} className="text-muted hover:text-ink"><X size={16} /></button>
        </div>
        <div className="space-y-3 p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block text-xs font-medium text-muted">{label}</span>{children}</label>
}

export function ToastHost() {
  const { toasts, dismiss } = useUiStore()
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} onClick={() => dismiss(t.id)} role="status"
          className={clsx('card cursor-pointer px-3 py-2 shadow-lg', t.kind === 'error' && 'border-red-300 text-err', t.kind === 'success' && 'border-green-300')}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
