'use client'
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { AlertCircle, Box, Cog, Package, Plus, Search, Upload } from 'lucide-react'
import { typeOfApi } from '@/domain/models/config'
import { useConfigStore, useExpanded, useValidation } from '@/stores/config-store'
import { AddResourceDialog } from './add-resource-dialog'
import { ImportMjcfDialog } from './import-mjcf-dialog'

type Filter = 'all' | 'component' | 'service' | 'module'

export function ResourceList() {
  const { session, selected, select } = useConfigStore()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const draft = session!.draft
  const issues = useValidation(draft)
  const ex = useExpanded(draft)
  const fromFragment = [...ex.config.components, ...ex.config.services].filter((r) => ex.provenance[r.name])
  const bad = new Set(issues.filter((i) => i.severity === 'error').map((i) => i.resource))
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase())

  const comps = filter === 'all' || filter === 'component' ? draft.components.filter((r) => match(r.name) || match(r.model) || match(typeOfApi(r.api))) : []
  const svcs = filter === 'all' || filter === 'service' ? draft.services.filter((r) => match(r.name) || match(r.model)) : []
  const mods = filter === 'all' || filter === 'module' ? draft.modules.filter((m) => match(m.name) || match(m.module_id)) : []

  const Row = ({ name, sub, icon }: { name: string; sub: string; icon: React.ReactNode }) => (
    <li>
      <button onClick={() => select(name)} aria-current={selected === name}
        className={clsx('flex w-full items-center gap-2 rounded px-2 py-1.5 text-left', selected === name ? 'bg-accent-soft text-accent' : 'hover:bg-bg')}>
        {icon}<span className="min-w-0 flex-1"><span className="block truncate font-medium">{name || '(이름 없음)'}</span><span className="block truncate text-xs text-muted">{sub}</span></span>
        {bad.has(name) && <AlertCircle size={14} className="text-err" aria-label="검증 오류" />}
      </button>
    </li>
  )
  const Group = ({ title, n, children }: { title: string; n: number; children: React.ReactNode }) => n === 0 ? null : (
    <div className="mb-3"><div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title} ({n})</div><ul>{children}</ul></div>
  )

  return (
    <div className="p-2">
      <div className="mb-2 flex gap-1">
        <div className="relative flex-1"><Search size={13} className="absolute left-2 top-2.5 text-muted" />
          <input aria-label="리소스 검색" className="input !pl-7" placeholder="이름·유형·모델 검색" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn btn-primary !px-2" aria-label="리소스 추가" onClick={() => setAdding(true)}><Plus size={14} /></button>
        <button className="btn !px-2" aria-label="MJCF 가져오기" title="MJCF 가져오기" onClick={() => setImporting(true)}><Upload size={14} /></button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="유형 필터">
        {(['all', 'component', 'service', 'module'] as Filter[]).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={clsx('rounded-full border px-2.5 py-0.5 text-xs', filter === f ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-bg')}>{f}</button>
        ))}
      </div>
      <Group title="Components" n={comps.length}>{comps.map((r) => <Row key={r.name} name={r.name} sub={`${typeOfApi(r.api)} · ${r.model}`} icon={<Cog size={15} className="shrink-0" />} />)}</Group>
      <Group title="Services" n={svcs.length}>{svcs.map((r) => <Row key={r.name} name={r.name} sub={`${typeOfApi(r.api)} · ${r.model}`} icon={<Box size={15} className="shrink-0" />} />)}</Group>
      <Group title="Modules" n={mods.length}>{mods.map((m) => <li key={m.name} className="flex items-center gap-2 px-2 py-1.5 text-muted"><Package size={15} /><span><span className="block font-medium text-ink">{m.name}</span><span className="text-xs">{m.module_id}@{m.version}</span></span></li>)}</Group>
      <Group title="Fragment 리소스 (읽기 전용)" n={fromFragment.filter((r) => match(r.name) || match(r.model)).length}>
        {fromFragment.filter((r) => match(r.name) || match(r.model)).map((r) => <Row key={r.name} name={r.name} sub={`${ex.provenance[r.name]!.fragmentName} v${ex.provenance[r.name]!.version} · ${typeOfApi(r.api)}`} icon={<Package size={15} className="shrink-0 text-accent" />} />)}
      </Group>
      {comps.length + svcs.length + mods.length + fromFragment.length === 0 && (
        <p className="px-2 py-6 text-center text-muted">{draft.components.length + draft.services.length + fromFragment.length === 0 ? '리소스가 없습니다. + 버튼으로 추가하세요.' : '조건에 맞는 리소스가 없습니다.'}</p>
      )}
      {adding && <AddResourceDialog onClose={() => setAdding(false)} />}
      {importing && <ImportMjcfDialog onClose={() => setImporting(false)} />}
    </div>
  )
}
