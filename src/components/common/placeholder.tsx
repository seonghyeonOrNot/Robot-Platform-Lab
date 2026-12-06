import { EmptyState } from './ui'
export function PhasePlaceholder({ title, phase, note }: { title: string; phase: number; note?: string }) {
  return (
    <div className="p-8"><div className="card"><EmptyState title={`${title} — Phase ${phase}에서 구현 예정`} hint={note ?? 'docs/IMPLEMENTATION_PLAN.md 참고'} /></div></div>
  )
}
