'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { Plus, Tag, Trash2 } from 'lucide-react'
import { fragmentService } from '@/application/container'
import { Dialog, EmptyState, Field, MockBadge } from '@/components/common/ui'
import { ConfirmDialog } from '@/components/fleet/dialogs'
import { variablesIn, type Fragment } from '@/domain/fragment'
import { MachineConfigSchema } from '@/domain/models/config'
import { can } from '@/domain/organization'
import { useFleetStore } from '@/stores/fleet-store'
import { useFragmentStore } from '@/stores/fragment-store'
import { useUiStore } from '@/stores/ui-store'

const pretty = (v: unknown) => JSON.stringify(v, null, 2)
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

function CreateDialog({ onClose, onDone }: { onClose: () => void; onDone: (f: Fragment) => void }) {
  const toast = useUiStore((s) => s.toast)
  const [name, setName] = useState(''); const [desc, setDesc] = useState('')
  const submit = async () => { try { onDone(await fragmentService.create({ name, description: desc })); onClose() } catch (e) { toast('error', errMsg(e)) } }
  return (
    <Dialog title="새 Fragment" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn btn-primary" onClick={submit} disabled={!name.trim()}>만들기</button></>}>
      <Field label="이름"><input className="input" aria-label="Fragment 이름" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: base-motor" autoFocus /></Field>
      <Field label="설명"><input className="input" aria-label="Fragment 설명" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
    </Dialog>
  )
}

function ApplyDialog({ fragment, onClose }: { fragment: Fragment; onClose: () => void }) {
  const machines = useFleetStore((s) => s.machines)
  const revs = useFragmentStore((s) => s.revisions[fragment.id] ?? [])
  const toast = useUiStore((s) => s.toast)
  const names = useMemo(() => variablesIn(fragment.config), [fragment])
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '')
  const [version, setVersion] = useState('latest')
  const [vars, setVars] = useState<Record<string, string>>({})
  const [done, setDone] = useState<string | null>(null)
  const tags = [...new Set(revs.map((r) => r.tag).filter((t): t is string => !!t))]
  const submit = async () => {
    const variables: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(vars)) if (v !== '') variables[k] = v !== '' && !isNaN(Number(v)) ? Number(v) : v
    try { const r = await fragmentService.apply(machineId, fragment.id, { version, variables }); setDone(r ? `Configuration v${r.version} 저장 (source=fragment)` : '변경 사항이 없습니다.') } catch (e) { toast('error', errMsg(e)) }
  }
  return (
    <Dialog title={`Apply — ${fragment.name}`} onClose={onClose} footer={done ? <button className="btn btn-primary" onClick={onClose}>닫기</button> : <><button className="btn" onClick={onClose}>취소</button><button className="btn btn-primary" onClick={submit} disabled={!machineId}>적용하고 저장</button></>}>
      {done ? <p role="status" className="text-sm">{done}. 머신 설정에는 Fragment <b>참조</b>만 저장되며, 실행 설정(effective)에 리소스가 합쳐집니다.</p> : <>
        <Field label="Machine"><select className="input" aria-label="대상 Machine" value={machineId} onChange={(e) => setMachineId(e.target.value)}>{machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
        <Field label="버전"><select className="input" aria-label="Fragment 버전" value={version} onChange={(e) => setVersion(e.target.value)}>
          <option value="latest">최신 따라가기 (v{fragment.version})</option>
          {tags.map((t) => <option key={t} value={t}>태그 {t}</option>)}
          {revs.map((r) => <option key={r.version} value={String(r.version)}>v{r.version} 고정</option>)}</select></Field>
        {names.length > 0 && <fieldset className="space-y-2"><legend className="mb-1 text-xs font-medium text-muted">변수 (비우면 Fragment 기본값 사용)</legend>
          {names.map((n) => <Field key={n} label={`$${n}${n in fragment.variables ? ` (기본 ${String(fragment.variables[n])})` : ' (기본값 없음)'}`}><input className="input" aria-label={`변수 ${n}`} value={vars[n] ?? ''} onChange={(e) => setVars({ ...vars, [n]: e.target.value })} /></Field>)}</fieldset>}
      </>}
    </Dialog>
  )
}

function Detail({ fragment }: { fragment: Fragment }) {
  const role = useUiStore((s) => s.role)
  const toast = useUiStore((s) => s.toast)
  const revs = useFragmentStore((s) => s.revisions[fragment.id] ?? [])
  const usage = useFragmentStore((s) => s.usage[fragment.id] ?? [])
  const editable = can(role, 'fragment.edit')
  const [cfgText, setCfgText] = useState(pretty(fragment.config))
  const [varText, setVarText] = useState(pretty(fragment.variables))
  const [tag, setTag] = useState('')
  const [applying, setApplying] = useState(false); const [del, setDel] = useState(false)
  useEffect(() => { setCfgText(pretty(fragment.config)); setVarText(pretty(fragment.variables)) }, [fragment])

  type Parsed = { error: string } | { config: Fragment['config']; variables: Record<string, unknown> }
  const parsed = useMemo((): Parsed => {
    try {
      const config = MachineConfigSchema.parse(JSON.parse(cfgText)); const variables = JSON.parse(varText) as unknown
      if (!variables || typeof variables !== 'object' || Array.isArray(variables)) return { error: 'variables는 객체여야 합니다.' }
      return { config, variables: variables as Record<string, unknown> }
    } catch (e) { return { error: errMsg(e) } }
  }, [cfgText, varText])
  const dirty = JSON.stringify(fragment.config) !== JSON.stringify('config' in parsed ? parsed.config : null) || JSON.stringify(fragment.variables) !== JSON.stringify('variables' in parsed ? parsed.variables : null)

  const save = async () => {
    if (!('config' in parsed)) return
    try {
      const r = await fragmentService.saveVersion(fragment.id, { config: parsed.config, variables: parsed.variables }, tag.trim() || undefined)
      toast(r ? 'success' : 'info', r ? `v${r.version} 저장됨${r.tag ? ` (태그 ${r.tag})` : ''}` : '변경 사항이 없습니다.'); setTag('')
    } catch (e) { toast('error', errMsg(e)) }
  }
  const guard = (fn: () => Promise<unknown>) => async () => { try { await fn() } catch (e) { toast('error', errMsg(e)) } }

  return (
    <div className="max-w-3xl space-y-5 p-6">
      <div className="flex items-start gap-3">
        <div><div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{fragment.name}</h2><MockBadge /><span className="rounded bg-bg px-1.5 text-xs text-muted">최신 v{fragment.version}</span></div>
          <p className="text-sm text-muted">{fragment.description || '설명 없음'}</p></div>
        <div className="ml-auto flex gap-2">
          <button className="btn btn-primary" disabled={!editable} onClick={() => setApplying(true)}>Apply to Machine</button>
          <button className="btn" aria-label="Fragment 삭제" disabled={!editable} onClick={() => setDel(true)}><Trash2 size={14} /></button>
        </div>
      </div>
      {!editable && <p role="note" className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">현재 Role({role})은 Fragment를 편집할 수 없습니다(UX 가드 — 실제 보안은 서버 검사가 필요합니다).</p>}

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">설정 (components / services / modules)</h3>
        <textarea aria-label="Fragment 설정 JSON" className="input h-56 w-full font-mono text-xs" spellCheck={false} readOnly={!editable} value={cfgText} onChange={(e) => setCfgText(e.target.value)} />
        <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">변수 기본값 — 설정 안에서 <code>$name</code> 또는 <code>{'${name}'}</code>로 사용</h3>
        <textarea aria-label="변수 기본값 JSON" className="input h-20 w-full font-mono text-xs" spellCheck={false} readOnly={!editable} value={varText} onChange={(e) => setVarText(e.target.value)} />
        {'error' in parsed && <p role="alert" className="mt-1 text-xs text-err">{parsed.error}</p>}
        <div className="mt-2 flex items-center gap-2">
          <input className="input !w-40" aria-label="태그(선택)" placeholder="태그(선택) 예: stable" value={tag} onChange={(e) => setTag(e.target.value)} disabled={!editable} />
          <button className="btn btn-primary" disabled={!editable || 'error' in parsed || (!dirty && !tag.trim())} onClick={save}>새 버전으로 저장</button>
          {dirty && <span className="text-xs text-amber-700">저장하지 않은 변경</span>}
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">버전 이력 (append-only)</h3>
        <ul className="divide-y divide-line rounded border border-line" aria-label="버전 이력">
          {revs.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-sm"><b>v{r.version}</b>
              {r.tag && <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 text-xs text-accent"><Tag size={11} />{r.tag}</span>}
              <span className="text-xs text-muted">{new Date(r.savedAt).toLocaleString()}</span>
              {editable && <span className="ml-auto flex gap-2">
                <button className="text-xs text-accent underline" onClick={() => { const t = window.prompt('이 버전에 붙일 태그(영문으로 시작)', r.tag ?? 'stable'); if (t) void guard(() => fragmentService.setTag(fragment.id, r.version, t))() }}>태그 지정</button>
                {r.tag && <button className="text-xs text-muted underline" onClick={guard(() => fragmentService.setTag(fragment.id, r.version, null))}>태그 해제</button>}</span>}
            </li>))}
        </ul>
        <p className="mt-1 text-[11px] text-muted">같은 태그는 한 버전만 가집니다. 태그를 다른 버전으로 옮기면 그 태그를 쓰는 머신이 바뀐 버전으로 reconfigure됩니다.</p>
      </section>

      <section>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">사용 중인 머신 ({usage.length})</h3>
        {usage.length === 0 ? <p className="text-sm text-muted">아직 어떤 머신도 이 Fragment를 쓰지 않습니다.</p> : (
          <table className="w-full text-sm" aria-label="Fragment 사용 현황"><thead><tr className="text-left text-xs text-muted"><th>Machine</th><th>참조</th><th>현재 적용 버전</th><th /></tr></thead>
            <tbody>{usage.map((u) => (
              <tr key={u.partId} className="border-t border-line"><td className="py-1.5"><Link className="text-accent underline" href={`/machines/${u.machineId}/configure?view=json`}>{u.machineName}</Link></td>
                <td>{u.ref.version ? <span title="고정/태그">{/^\d+$/.test(u.ref.version) ? `v${u.ref.version} 고정` : `태그 ${u.ref.version}`}</span> : '최신 따라가기'}</td>
                <td>{u.resolvesTo ? `v${u.resolvesTo}` : <span className="text-err">해석 실패</span>}{u.resolvesTo && u.resolvesTo < fragment.version && <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] text-amber-800">최신 아님</span>}</td>
                <td className="text-right">{editable && <button className="text-xs text-muted underline" onClick={guard(() => fragmentService.detach(u.machineId, fragment.id))}>제거</button>}</td></tr>))}</tbody></table>)}
      </section>
      {applying && <ApplyDialog fragment={fragment} onClose={() => setApplying(false)} />}
      {del && <ConfirmDialog title="Fragment 삭제" message={`"${fragment.name}"과(와) 모든 버전 이력을 삭제합니다. 사용 중인 Fragment는 삭제할 수 없습니다.`} confirmLabel="삭제" onClose={() => setDel(false)} onConfirm={async () => { try { await fragmentService.delete(fragment.id); return true } catch (e) { toast('error', errMsg(e)); return false } }} />}
    </div>
  )
}

export function FragmentsView() {
  const { ready, fragments, refresh } = useFragmentStore()
  const role = useUiStore((s) => s.role)
  const [sel, setSel] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  useEffect(() => { void refresh() }, [refresh])
  const current = fragments.find((f) => f.id === sel) ?? fragments[0]
  if (!ready) return <div className="p-6 text-muted" role="status">불러오는 중…</div>
  return (
    <div className="grid h-full grid-cols-[280px_1fr]">
      <div className="flex min-h-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center gap-2 border-b border-line p-3"><b>Fragments</b>
          <button className="btn btn-primary ml-auto !px-2" aria-label="새 Fragment" disabled={!can(role, 'fragment.edit')} onClick={() => setCreating(true)}><Plus size={14} /></button></div>
        <ul className="min-h-0 flex-1 overflow-y-auto" aria-label="Fragment 목록">
          {fragments.map((f) => <li key={f.id}><button onClick={() => setSel(f.id)} className={clsx('flex w-full flex-col border-b border-line px-3 py-2 text-left hover:bg-bg', current?.id === f.id && 'bg-accent-soft')}><b>{f.name}</b><span className="text-xs text-muted">v{f.version} · 리소스 {f.config.components.length + f.config.services.length}개</span></button></li>)}
          {fragments.length === 0 && <li className="p-4 text-xs text-muted">Fragment가 없습니다.</li>}
        </ul>
      </div>
      <div className="overflow-y-auto">{current ? <Detail key={current.id} fragment={current} /> : <EmptyState title="Fragment를 만들어 보세요" hint="여러 머신이 공유할 설정 조각입니다. 왼쪽 + 버튼." />}</div>
      {creating && <CreateDialog onClose={() => setCreating(false)} onDone={(f) => setSel(f.id)} />}
    </div>
  )
}
