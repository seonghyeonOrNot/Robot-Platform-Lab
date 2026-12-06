'use client'
import { useState } from 'react'
import { Dialog, Field } from '@/components/common/ui'
import { locationPath, useFleetStore } from '@/stores/fleet-store'

export function NameDialog({ title, label, initial = '', submitLabel = '저장', onSubmit, onClose }: {
  title: string; label: string; initial?: string; submitLabel?: string
  onSubmit: (name: string) => Promise<boolean>; onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    const ok = await onSubmit(name)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Dialog title={title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" disabled={busy || !name.trim()} onClick={submit}>{submitLabel}</button>
    </>}>
      <Field label={label}>
        <input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && submit()} />
      </Field>
    </Dialog>
  )
}

export function SelectDialog({ title, label, options, initial, onSubmit, onClose }: {
  title: string; label: string; options: { value: string; label: string }[]; initial?: string
  onSubmit: (value: string) => Promise<boolean>; onClose: () => void
}) {
  const [v, setV] = useState(initial ?? options[0]?.value ?? '')
  return (
    <Dialog title={title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" onClick={async () => (await onSubmit(v)) && onClose()}>이동</button>
    </>}>
      <Field label={label}>
        <select className="input" value={v} onChange={(e) => setV(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
    </Dialog>
  )
}

export function ConfirmDialog({ title, message, confirmLabel = '삭제', onConfirm, onClose }: {
  title: string; message: string; confirmLabel?: string; onConfirm: () => Promise<boolean>; onClose: () => void
}) {
  return (
    <Dialog title={title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary !bg-err !border-err" onClick={async () => (await onConfirm()) && onClose()}>{confirmLabel}</button>
    </>}>
      <p>{message}</p>
    </Dialog>
  )
}

export function CreateMachineDialog({ defaultLocationId, onSubmit, onClose }: {
  defaultLocationId: string | null; onSubmit: (locationId: string, name: string) => Promise<boolean>; onClose: () => void
}) {
  const locations = useFleetStore((s) => s.locations)
  const [loc, setLoc] = useState(defaultLocationId ?? locations[0]?.id ?? '')
  const [name, setName] = useState('')
  const submit = async () => { if (await onSubmit(loc, name)) onClose() }
  return (
    <Dialog title="Machine 추가" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" disabled={!name.trim() || !loc} onClick={submit}>추가</button>
    </>}>
      <Field label="이름"><input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && submit()} /></Field>
      <Field label="Location">
        <select className="input" value={loc} onChange={(e) => setLoc(e.target.value)}>
          {locations.map((l) => <option key={l.id} value={l.id}>{locationPath(locations, l.id).join(' / ')}</option>)}
        </select>
      </Field>
      <p className="text-xs text-muted">새 Machine은 Awaiting setup 상태로 시작하며 main Part가 함께 생성됩니다.</p>
    </Dialog>
  )
}
