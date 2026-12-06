'use client'
import { useMemo, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { buildDependencyGraph, dependentsOf } from '@/domain/graphs/dependency'
import { findModel, modelsForApi, type AttrField } from '@/domain/models/catalog'
import { changeModel, findResource, removeResource, renameResource, setDependsOn, updateResource } from '@/domain/models/config-ops'
import { typeOfApi } from '@/domain/models/config'
import { ConfirmDialog } from '@/components/fleet/dialogs'
import { Field } from '@/components/common/ui'
import { useConfigStore, useExpanded, useValidation } from '@/stores/config-store'

export function DetailsPanel() {
  const { session, selected, edit, select } = useConfigStore()
  const [confirmDel, setConfirmDel] = useState(false)
  const draft = session!.draft
  const r = selected ? findResource(draft, selected) : undefined
  const ex = useExpanded(draft)
  const all = useValidation(draft)
  const issues = useMemo(() => all.filter((i) => i.resource === selected), [all, selected])
  const graph = useMemo(() => buildDependencyGraph(ex.config), [ex])
  const owner = selected ? ex.provenance[selected] : undefined
  const fr = !r && selected ? findResource(ex.config, selected) : undefined

  if (!r && fr && owner) return (
    <div className="space-y-3 p-4" aria-label="Fragment 리소스">
      <div className="flex items-start justify-between"><div><div className="text-xs uppercase tracking-wide text-muted">{typeOfApi(fr.api)} · Fragment</div><h2 className="text-base font-semibold">{fr.name}</h2></div>
        <button aria-label="닫기" onClick={() => select(null)} className="text-muted hover:text-ink"><X size={16} /></button></div>
      <p className="rounded border border-line bg-bg p-2 text-xs">이 리소스는 Fragment <b>{owner.fragmentName}</b> v{owner.version}에서 왔습니다. 머신 설정에는 복사되지 않고 참조만 저장되므로 여기서 편집할 수 없습니다. Fragments 화면에서 수정하면 이 참조를 쓰는 모든 머신에 반영됩니다.</p>
      <pre className="overflow-auto rounded border border-line bg-white p-2 text-xs">{JSON.stringify(fr, null, 2)}</pre>
    </div>
  )
  if (!r) return <div className="p-4 text-muted">리소스를 선택하면 상세 설정이 표시됩니다.</div>
  const def = findModel(r.api, r.model)
  const dependents = dependentsOf(graph, r.name)
  const others = [...ex.config.components, ...ex.config.services].map((x) => x.name).filter((n) => n && n !== r.name && !(r.depends_on ?? []).includes(n))

  const setAttr = (key: string, v: unknown) => edit((c) => updateResource(c, r.name, (x) => { if (v === undefined || v === '') delete x.attributes[key]; else x.attributes[key] = v }))

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-start justify-between">
        <div><div className="text-xs uppercase tracking-wide text-muted">{typeOfApi(r.api)}</div><h2 className="text-base font-semibold">{r.name}</h2></div>
        <button aria-label="닫기" onClick={() => select(null)} className="text-muted hover:text-ink"><X size={16} /></button>
      </div>

      {issues.length > 0 && (
        <ul className="space-y-1 rounded border border-red-200 bg-red-50 p-2 text-xs text-err" aria-label="이 리소스의 검증 이슈">
          {issues.map((i, k) => <li key={k} className={i.severity === 'warning' ? 'text-amber-700' : ''}>{i.message}</li>)}
        </ul>
      )}

      <Field label="이름">
        <input className="input" value={r.name} onChange={(e) => { const n = e.target.value; edit((c) => renameResource(c, r.name, n)); select(n) }} />
      </Field>
      <Field label="API"><input className="input bg-bg" readOnly value={r.api} /></Field>
      <Field label="모델">
        {modelsForApi(r.api).length > 0 && def ? (
          <select className="input" value={r.model} onChange={(e) => edit((c) => changeModel(c, r.name, e.target.value))}>
            {modelsForApi(r.api).map((m) => <option key={m.model} value={m.model}>{m.model}</option>)}
          </select>
        ) : <input className="input bg-bg" readOnly value={r.model} />}
      </Field>

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Attributes</h3>
        {def && def.attrs.length > 0 ? (
          <div className="space-y-3">{def.attrs.map((f) => <AttrInput key={f.key} f={f} value={r.attributes[f.key]} onChange={(v) => setAttr(f.key, v)} candidates={[...draft.components, ...draft.services].filter((x) => typeOfApi(x.api) === f.refType).map((x) => x.name)} />)}</div>
        ) : <p className="text-xs text-muted">{def ? '이 모델은 설정할 속성이 없습니다.' : '카탈로그에 없는 모델입니다. JSON 탭에서 attributes를 직접 편집하세요.'}</p>}
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Depends on</h3>
        <p className="mb-2 text-xs text-muted">이 리소스가 동작하려면 먼저 준비되어야 하는 리소스. (공간 부모를 뜻하는 frame.parent와 별개)</p>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {(r.depends_on ?? []).map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">{d}
              <button aria-label={`${d} 의존성 제거`} onClick={() => edit((c) => setDependsOn(c, r.name, (r.depends_on ?? []).filter((x) => x !== d)))}><X size={12} /></button></span>
          ))}
          {(r.depends_on ?? []).length === 0 && <span className="text-xs text-muted">없음</span>}
        </div>
        <select aria-label="의존성 추가" className="input" value="" onChange={(e) => e.target.value && edit((c) => setDependsOn(c, r.name, [...(r.depends_on ?? []), e.target.value]))}>
          <option value="">+ 의존성 추가…</option>
          {others.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        {graph.edges.filter((e) => e.to === r.name && e.kind === 'attribute').map((e) => (
          <p key={e.from} className="mt-1 text-xs text-muted">암시적: <b>{e.from}</b> ← attributes.{e.via}</p>
        ))}
        {dependents.length > 0 && <p className="mt-1 text-xs text-muted">이 리소스에 의존: {dependents.join(', ')}</p>}
      </section>

      <button className="btn btn-danger w-full justify-center" onClick={() => setConfirmDel(true)}><Trash2 size={14} />리소스 삭제</button>
      {confirmDel && <ConfirmDialog title="리소스 삭제" onClose={() => setConfirmDel(false)}
        message={dependents.length ? `"${r.name}"에 의존하는 ${dependents.join(', ')}에 끊어진 참조가 남아 검증 오류가 표시됩니다.` : `"${r.name}"을(를) 삭제할까요? (저장 전까지 Discard로 되돌릴 수 있습니다)`}
        onConfirm={async () => { edit((c) => removeResource(c, r.name)); select(null); return true }} />}
    </div>
  )
}

function AttrInput({ f, value, onChange, candidates }: { f: AttrField; value: unknown; onChange: (v: unknown) => void; candidates: string[] }) {
  const label = `${f.label}${f.required ? ' *' : ''}`
  return (
    <Field label={label}>
      {f.kind === 'number' ? (
        <input type="number" className="input" value={typeof value === 'number' ? value : ''} min={f.min} max={f.max}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
      ) : f.kind === 'boolean' ? (
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      ) : f.kind === 'select' ? (
        <select className="input" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>{(f.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>
      ) : f.kind === 'resource' ? (
        <select className="input" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">(없음)</option>
          {typeof value === 'string' && value && !candidates.includes(value) && <option value={value}>{value} (존재하지 않음)</option>}
          {candidates.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      ) : <input className="input" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />}
      {f.hint && <span className="mt-0.5 block text-[11px] text-muted">{f.hint}</span>}
    </Field>
  )
}
