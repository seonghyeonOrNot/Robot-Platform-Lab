'use client'
import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import clsx from 'clsx'
import { PackagePlus, Search } from 'lucide-react'
import { registryService } from '@/application/container'
import type { AddResult, RegistryItem } from '@/application/services/registry-service'
import { Dialog, EmptyState, Field, MockBadge } from '@/components/common/ui'
import type { RegistryKind } from '@/domain/registry/catalog'
import { useDataStore } from '@/stores/data-store'
import { useFleetStore } from '@/stores/fleet-store'
import { useUiStore } from '@/stores/ui-store'

const KINDS: { id: RegistryKind | 'all'; label: string }[] = [{ id: 'all', label: '전체' }, { id: 'module', label: 'Module' }, { id: 'model', label: 'Model' }, { id: 'fragment', label: 'Fragment' }]

function AddDialog({ item, onClose }: { item: RegistryItem; onClose: () => void }) {
  const machines = useFleetStore((s) => s.machines)
  const toast = useUiStore((s) => s.toast)
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '')
  const [version, setVersion] = useState<string>('latest')
  const [picked, setPicked] = useState<string[]>(item.kind === 'module' ? item.models.map((m) => m.model) : [])
  const [result, setResult] = useState<AddResult | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    try { setResult(await registryService.addToMachine(machineId, item.id, { version: version === 'latest' ? null : version, models: picked })) }
    catch (e) { toast('error', e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Dialog title={`Add to Machine — ${item.name}`} onClose={onClose}
      footer={result ? <button className="btn btn-primary" onClick={onClose}>닫기</button> : <><button className="btn" onClick={onClose}>취소</button>
        <button className="btn btn-primary" disabled={!machineId || busy} onClick={submit}>추가하고 저장</button></>}>
      {result ? (
        <div className="space-y-2 text-sm" role="status">
          <p>Configuration v{result.version}으로 저장했습니다 (source=registry).</p>
          {result.added.length > 0 && <p>추가된 리소스: <b>{result.added.join(', ')}</b></p>}
          {result.moduleChange !== 'unchanged' && <p>modules[] 항목이 {result.moduleChange === 'added' ? '추가' : '갱신'}되었습니다.</p>}
          <Link className="text-accent underline" href={`/machines/${machineId}/configure?view=json`} onClick={onClose}>Configure(JSON)에서 확인</Link>
        </div>
      ) : (
        <>
          <Field label="Machine"><select className="input" aria-label="대상 Machine" value={machineId} onChange={(e) => setMachineId(e.target.value)}>{machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
          <Field label="버전"><select className="input" aria-label="버전" value={version} onChange={(e) => setVersion(e.target.value)}>
            <option value="latest">최신 따라가기 (고정 안 함)</option>{item.versions.map((v) => <option key={v} value={v}>{v} (고정)</option>)}</select></Field>
          {item.kind === 'module' ? (
            <fieldset className="space-y-1"><legend className="mb-1 text-xs font-medium text-muted">함께 추가할 리소스</legend>
              {item.models.map((m) => <label key={m.model} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(m.model)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.model] : picked.filter((x) => x !== m.model))} />{m.label} <code className="text-xs text-muted">{m.model}</code></label>)}
              <p className="text-[11px] text-muted">모듈 항목(modules[])은 항상 추가됩니다. 리소스를 체크하지 않으면 모듈만 설치됩니다.</p></fieldset>
          ) : <p className="text-sm text-muted">mlmodel 서비스 하나가 추가됩니다(🧪 학습용 표현).</p>}
          <p className="text-[11px] text-muted">저장하면 Runtime에 바로 reconfigure됩니다. (학습용 단순화: 추가와 저장을 한 번에 처리합니다. 실제 Viam의 Registry→설정 반영 UX는 확인하지 못했습니다 🟡)</p>
        </>)}
    </Dialog>
  )
}

function Inner() {
  const router = useRouter()
  const params = useSearchParams()
  const { init, ready, registry } = useDataStore()
  const [q, setQ] = useState(''); const [kind, setKind] = useState<RegistryKind | 'all'>('all')
  const [adding, setAdding] = useState(false)
  useEffect(() => { void init() }, [init])
  const list = useMemo(() => registry.filter((i) => (kind === 'all' || i.kind === kind) &&
    (!q.trim() || `${i.name} ${i.description} ${i.publisher}`.toLowerCase().includes(q.trim().toLowerCase()) || (i.kind === 'module' && i.models.some((m) => m.model.includes(q.trim().toLowerCase()))))), [registry, q, kind])
  const selId = params.get('item')
  const item = registry.find((i) => i.id === selId) ?? (kind === 'fragment' ? undefined : list[0])
  if (!ready) return <div className="p-6 text-muted" role="status">불러오는 중…</div>

  return (
    <div className="grid h-full grid-cols-[320px_1fr]">
      <div className="flex min-h-0 flex-col border-r border-line bg-panel">
        <div className="space-y-2 border-b border-line p-3">
          <div className="relative"><Search size={14} className="absolute left-2 top-2.5 text-muted" /><input aria-label="Registry 검색" className="input !pl-7" placeholder="이름·모델 검색" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="flex gap-1" role="tablist" aria-label="유형">{KINDS.map((k) => <button key={k.id} role="tab" aria-selected={kind === k.id} onClick={() => setKind(k.id)} className={clsx('rounded-full border px-2.5 py-0.5 text-xs', kind === k.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted')}>{k.label}</button>)}</div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto" aria-label="Registry 목록">
          {list.map((i) => (
            <li key={i.id}><button onClick={() => router.replace(`/registry?item=${encodeURIComponent(i.id)}`)} className={clsx('flex w-full flex-col gap-0.5 border-b border-line px-3 py-2 text-left hover:bg-bg', item?.id === i.id && 'bg-accent-soft')}>
              <span className="flex items-center gap-2"><b>{i.name}</b><span className="rounded bg-bg px-1.5 text-[10px] uppercase text-muted">{i.kind}</span></span>
              <span className="text-xs text-muted">{i.publisher} · {i.versions[i.kind === 'model' ? 0 : i.versions.length - 1]}</span></button></li>
          ))}
          {list.length === 0 && <li className="p-4 text-xs text-muted">{kind === 'fragment' ? <>Fragment는 <Link className="text-accent underline" href="/fleet/fragments">Fleet &gt; Fragments</Link>에서 만들고 적용합니다(Registry 공개 기능은 범위 밖).</> : '검색 결과가 없습니다.'}</li>}
        </ul>
      </div>
      <div className="overflow-y-auto p-6">
        {!item ? <EmptyState title="항목을 선택하세요" hint="학습한 Model은 Data > Training이 끝나면 여기에 나타납니다." /> : (
          <div className="max-w-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div><div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{item.name}</h2><MockBadge /></div><div className="text-sm text-muted">{item.publisher} · {item.kind === 'module' ? item.moduleId : '학습된 ML Model'}</div></div>
              <button className="btn btn-primary ml-auto" onClick={() => setAdding(true)}><PackagePlus size={14} />Add to Machine</button>
            </div>
            <p className="text-sm">{item.description}</p>
            <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">버전 (semver)</h3>
              <ul className="flex flex-wrap gap-1.5">{[...item.versions].reverse().map((v, k) => <li key={v} className="rounded-full border border-line px-2 py-0.5 text-xs">{v}{(item.kind === 'module' ? k === 0 : v === item.versions[0]) && <span className="ml-1 text-accent">latest</span>}</li>)}</ul></section>
            {item.kind === 'module' && <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">제공하는 모델</h3>
              <table className="w-full text-sm"><tbody>{item.models.map((m) => <tr key={m.model} className="border-t border-line"><td className="py-1.5">{m.label}</td><td><code className="text-xs">{m.api}</code></td><td><code className="text-xs">{m.model}</code></td></tr>)}</tbody></table></section>}
            {item.kind === 'model' && (() => { const m = item.versionData[item.versions[0]!]!; return (
              <section><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">최신 버전 정보 <MockBadge>가상 지표</MockBadge></h3>
                <dl className="grid grid-cols-3 gap-2 text-sm"><div className="card p-2"><dt className="text-xs text-muted">{m.metrics.accuracy !== undefined ? 'accuracy' : 'mAP'}</dt><dd className="font-semibold">{m.metrics.accuracy ?? m.metrics.map}</dd></div>
                  <div className="card p-2"><dt className="text-xs text-muted">loss</dt><dd className="font-semibold">{m.metrics.finalLoss}</dd></div><div className="card p-2"><dt className="text-xs text-muted">라벨</dt><dd className="font-semibold">{m.labels.join(', ')}</dd></div></dl></section>) })()}
            <p className="text-xs text-muted">버전을 고정하지 않으면 최신 버전을 따라갑니다(공식 문서 ✅). 가상 카탈로그이며 실제 Viam Registry의 모듈이 아닙니다.</p>
          </div>)}
      </div>
      {adding && item && <AddDialog item={item} onClose={() => setAdding(false)} />}
    </div>
  )
}
export function RegistryView() { return <Suspense fallback={null}><Inner /></Suspense> }
