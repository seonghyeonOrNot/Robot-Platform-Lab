'use client'
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { Copy, Plus, ShieldAlert } from 'lucide-react'
import { eventBus, orgService } from '@/application/container'
import { Dialog, EmptyState, Field, MockBadge } from '@/components/common/ui'
import { ACTIONS, ROLES, can, scopeLabel, type Action, type ApiKey, type Member, type Role, type Scope } from '@/domain/organization'
import { useFleetStore } from '@/stores/fleet-store'
import { useUiStore } from '@/stores/ui-store'

const TABS: { id: string; label: string; action: Action }[] = [
  { id: 'settings', label: 'Settings', action: 'fleet.view' }, { id: 'members', label: 'Members', action: 'org.members' }, { id: 'roles', label: 'Roles', action: 'fleet.view' },
  { id: 'api-keys', label: 'API Keys', action: 'org.apikeys' }, { id: 'billing', label: 'Billing', action: 'org.billing' },
]
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

function useScopeOptions() {
  const { locations, machines } = useFleetStore()
  const options: { value: string; label: string; scope: Scope }[] = [{ value: 'org', label: '조직 전체', scope: { type: 'org' } },
    ...locations.map((l) => ({ value: `location:${l.id}`, label: `Location: ${l.name}`, scope: { type: 'location', id: l.id } as Scope })),
    ...machines.map((m) => ({ value: `machine:${m.id}`, label: `Machine: ${m.name}`, scope: { type: 'machine', id: m.id } as Scope }))]
  const names = Object.fromEntries([...locations, ...machines].map((x) => [x.id, x.name]))
  return { options, names }
}

function Denied({ action }: { action: Action }) {
  const role = useUiStore((s) => s.role)
  return <div role="alert" className="m-6 flex max-w-xl items-start gap-3 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><ShieldAlert size={18} className="mt-0.5 shrink-0" />
    <div><b>접근 권한이 없습니다.</b> 현재 Role(<code>{role}</code>)은 <code>{action}</code> 권한이 없습니다.<p className="mt-1 text-xs">이 화면 가드는 UX일 뿐 보안이 아닙니다. 실제 서비스는 서버가 매 요청마다 권한을 검사해야 합니다.</p></div></div>
}

function Settings() {
  const org = useFleetStore((s) => s.organizations[0]); const role = useUiStore((s) => s.role)
  return <div className="max-w-xl space-y-3 p-6"><h3 className="font-semibold">Organization 설정</h3>
    <Field label="이름"><input className="input" aria-label="Organization 이름" readOnly value={org?.name ?? ''} /></Field>
    <Field label="Namespace"><input className="input" aria-label="Namespace" readOnly value={org?.namespace ?? ''} /></Field>
    <p className="text-xs text-muted">{can(role, 'org.settings') ? '이름/Namespace 변경은 이번 범위에서 제외했습니다(읽기 전용).' : '설정 변경은 Owner만 가능합니다.'}</p></div>
}

function Members() {
  const role = useUiStore((s) => s.role); const toast = useUiStore((s) => s.toast)
  const { options, names } = useScopeOptions()
  const [list, setList] = useState<Member[]>([]); const [adding, setAdding] = useState(false)
  const load = useCallback(() => { void orgService.members().then(setList) }, [])
  useEffect(() => { load(); return eventBus.subscribe((e) => { if (e.type === 'org.changed') load() }) }, [load])
  const run = async (fn: () => Promise<unknown>) => { try { await fn() } catch (e) { toast('error', errMsg(e)) } }
  return (
    <div className="space-y-3 p-6">
      <div className="flex items-center"><h3 className="font-semibold">Members ({list.length})</h3><button className="btn btn-primary ml-auto" onClick={() => setAdding(true)}><Plus size={14} />멤버 추가</button></div>
      <table className="w-full text-sm" aria-label="멤버 목록"><thead><tr className="text-left text-xs text-muted"><th>이름</th><th>이메일</th><th>Role</th><th>범위</th><th /></tr></thead>
        <tbody>{list.map((m) => <tr key={m.id} className="border-t border-line"><td className="py-1.5">{m.name}</td><td>{m.email}</td>
          <td><select className="input !w-32" aria-label={`${m.name} Role`} disabled={!can(role, 'org.members')} value={m.role} onChange={(e) => void run(() => orgService.changeRole(m.id, e.target.value as Role))}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
          <td className="text-xs">{scopeLabel(m.scope, names)}</td><td className="text-right"><button className="text-xs text-err underline" onClick={() => void run(() => orgService.removeMember(m.id))}>제거</button></td></tr>)}</tbody></table>
      <p className="text-xs text-muted">마지막 Owner는 제거하거나 낮출 수 없습니다. 범위를 좁히면 해당 Location/Machine 아래에서만 권한이 적용됩니다(🧪 학습용 표시 — 실제 적용은 서버 몫).</p>
      {adding && <MemberDialog options={options} onClose={() => setAdding(false)} />}
    </div>)
}
function MemberDialog({ options, onClose }: { options: ReturnType<typeof useScopeOptions>['options']; onClose: () => void }) {
  const toast = useUiStore((s) => s.toast)
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('member'); const [scope, setScope] = useState('org')
  const submit = async () => { try { await orgService.addMember({ name, email, role, scope: options.find((o) => o.value === scope)!.scope }); onClose() } catch (e) { toast('error', errMsg(e)) } }
  return <Dialog title="멤버 추가" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn btn-primary" onClick={submit}>추가</button></>}>
    <Field label="이름"><input className="input" aria-label="멤버 이름" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
    <Field label="이메일(가상)"><input className="input" aria-label="멤버 이메일" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.test" /></Field>
    <Field label="Role"><select className="input" aria-label="멤버 Role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
    <Field label="범위"><select className="input" aria-label="멤버 범위" value={scope} onChange={(e) => setScope(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
    <p className="text-[11px] text-muted">초대 메일은 발송되지 않습니다(MOCK).</p></Dialog>
}

function Roles() {
  const role = useUiStore((s) => s.role)
  return <div className="space-y-3 p-6"><h3 className="font-semibold">Roles & 권한</h3>
    <table className="text-sm" aria-label="권한 매트릭스"><thead><tr className="text-left text-xs text-muted"><th className="pr-6">기능</th>{ROLES.map((r) => <th key={r} className={clsx('px-4', r === role && 'text-accent')}>{r}{r === role && ' (현재)'}</th>)}</tr></thead>
      <tbody>{ACTIONS.map((a) => <tr key={a.id} className="border-t border-line"><td className="py-1.5 pr-6">{a.label} <code className="text-xs text-muted">{a.id}</code></td>{ROLES.map((r) => <td key={r} className="px-4 text-center" data-testid={`perm-${r}-${a.id}`}>{can(r, a.id) ? '✓' : '—'}</td>)}</tr>)}</tbody></table>
    <p className="text-xs text-muted">🧪 Owner/Operator/Member 3종은 학습용 단순화입니다(실제 Viam의 역할 이름·세분화는 공식 RBAC 문서로 확인하세요). 상단 Role Switcher로 화면 가드를 체험할 수 있으며 <b>보안 경계가 아닙니다</b>.</p></div>
}

function ApiKeys() {
  const role = useUiStore((s) => s.role); const toast = useUiStore((s) => s.toast)
  const { options, names } = useScopeOptions()
  const [keys, setKeys] = useState<ApiKey[]>([]); const [creating, setCreating] = useState(false); const [shown, setShown] = useState<{ key: ApiKey; secret: string } | null>(null)
  const load = useCallback(() => { void orgService.apiKeys().then(setKeys) }, [])
  useEffect(() => { load(); return eventBus.subscribe((e) => { if (e.type === 'org.changed') load() }) }, [load])
  const [name, setName] = useState(''); const [scope, setScope] = useState('org'); const [krole, setKrole] = useState<Role>('member')
  const create = async () => { try { setShown(await orgService.createApiKey({ name, scope: options.find((o) => o.value === scope)!.scope, role: krole })); setCreating(false); setName('') } catch (e) { toast('error', errMsg(e)) } }
  return (
    <div className="space-y-3 p-6">
      <div className="flex items-center"><h3 className="font-semibold">API Keys</h3><MockBadge /><button className="btn btn-primary ml-auto" disabled={!can(role, 'org.apikeys')} onClick={() => setCreating(true)}><Plus size={14} />키 만들기</button></div>
      {keys.length === 0 ? <EmptyState title="API Key가 없습니다" hint="키를 만들면 비밀값은 그 순간 한 번만 표시됩니다." /> :
        <table className="w-full text-sm" aria-label="API Key 목록"><thead><tr className="text-left text-xs text-muted"><th>이름</th><th>키</th><th>Role</th><th>범위</th><th>상태</th><th /></tr></thead>
          <tbody>{keys.map((k) => <tr key={k.id} className="border-t border-line"><td className="py-1.5">{k.name}</td><td><code className="text-xs">{k.prefix}…{k.last4}</code></td><td>{k.role}</td><td className="text-xs">{scopeLabel(k.scope, names)}</td>
            <td>{k.revokedAt ? <span className="text-err">폐기됨</span> : '활성'}</td><td className="text-right">{!k.revokedAt && <button className="text-xs text-err underline" onClick={() => void orgService.revokeApiKey(k.id)}>폐기</button>}</td></tr>)}</tbody></table>}
      <p className="text-xs text-muted">비밀값은 저장하지 않고(목록엔 앞 8자/뒤 4자만) 다시 볼 수 없습니다. 잃어버리면 폐기 후 새로 만들어야 합니다 ✅(공식 문서: 키는 생성 시 한 번만 표시). 이 키는 가상이며 어떤 서비스에도 쓸 수 없습니다.</p>
      {creating && <Dialog title="API Key 만들기" onClose={() => setCreating(false)} footer={<><button className="btn" onClick={() => setCreating(false)}>취소</button><button className="btn btn-primary" disabled={!name.trim()} onClick={create}>만들기</button></>}>
        <Field label="이름"><input className="input" aria-label="키 이름" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="범위"><select className="input" aria-label="키 범위" value={scope} onChange={(e) => setScope(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
        <Field label="Role"><select className="input" aria-label="키 Role" value={krole} onChange={(e) => setKrole(e.target.value as Role)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field></Dialog>}
      {shown && <Dialog title="API Key가 만들어졌습니다" onClose={() => setShown(null)} footer={<button className="btn btn-primary" onClick={() => setShown(null)}>저장했습니다</button>}>
        <p className="text-sm" role="alert">지금 복사해 두세요. <b>이 비밀값은 다시 표시되지 않습니다.</b></p>
        <div className="flex items-center gap-2"><code data-testid="api-key-secret" className="min-w-0 flex-1 break-all rounded border border-line bg-bg p-2 text-xs">{shown.secret}</code>
          <button className="btn" aria-label="비밀값 복사" onClick={async () => { await navigator.clipboard.writeText(shown.secret); toast('success', '복사했습니다.') }}><Copy size={14} /></button></div></Dialog>}
    </div>)
}

function Billing() {
  return <div className="max-w-xl space-y-3 p-6"><div className="flex items-center gap-2"><h3 className="font-semibold">Billing</h3><MockBadge /></div>
    <div className="card p-4 text-sm"><div className="flex justify-between"><span>플랜</span><b>Learning (무료)</b></div><div className="mt-2 flex justify-between"><span>이번 달 청구 예상</span><b>$0.00</b></div><div className="mt-2 flex justify-between"><span>결제 수단</span><span className="text-muted">없음</span></div></div>
    <p className="text-xs text-muted">결제·청구 연동은 없습니다. Billing은 Owner 전용이라는 <b>접근 제어 개념</b>만 보여 줍니다(🧪).</p></div>
}

function Inner() {
  const role = useUiStore((s) => s.role)
  const tab = useSearchParams().get('tab') ?? 'settings'
  const cur = TABS.find((t) => t.id === tab) ?? TABS[0]!
  const allowed = can(role, cur.action)
  useEffect(() => { void orgService.seedIfEmpty().then(() => eventBus.emit({ type: 'org.changed' })) }, [])
  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-1 border-b border-line bg-panel px-4" role="tablist">
        {TABS.map((t) => <Link key={t.id} role="tab" aria-selected={t.id === cur.id} href={`/organization?tab=${t.id}`} replace
          className={clsx('border-b-2 px-3 py-2 font-medium', t.id === cur.id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink', !can(role, t.action) && 'opacity-60')}>{t.label}{!can(role, t.action) && ' 🔒'}</Link>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!allowed ? <Denied action={cur.action} /> : cur.id === 'settings' ? <Settings /> : cur.id === 'members' ? <Members /> : cur.id === 'roles' ? <Roles /> : cur.id === 'api-keys' ? <ApiKeys /> : <Billing />}
      </div>
    </div>)
}
export function OrganizationView() { return <Suspense fallback={null}><Inner /></Suspense> }
