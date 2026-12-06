'use client'
import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import { INSTALL, LANGS, connectCode, generateExample, mockCredentials, type Lang } from '@/domain/codegen'
import { typeOfApi } from '@/domain/models/config'
import type { Machine, MachinePart } from '@/domain/models/fleet'
import { MockBadge, StatusBadge } from '@/components/common/ui'
import { useExpanded, useConfigStore } from '@/stores/config-store'
import { useUiStore } from '@/stores/ui-store'

function CodeBlock({ code, label }: { code: string; label: string }) {
  const [done, setDone] = useState(false)
  const toast = useUiStore((s) => s.toast)
  return (
    <div className="relative">
      <button className="btn absolute right-2 top-2 !px-2 !py-1 text-xs" aria-label={`${label} 복사`}
        onClick={async () => { await navigator.clipboard.writeText(code); setDone(true); toast('success', '코드를 복사했습니다.'); setTimeout(() => setDone(false), 1500) }}>
        {done ? <Check size={13} /> : <Copy size={13} />}{done ? 'Copied' : 'Copy'}</button>
      <pre className="overflow-auto rounded-lg border border-line bg-white p-4 pr-24 font-mono text-xs leading-5" aria-label={label}>{code}</pre>
    </div>
  )
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="flex items-center gap-3 border-t border-line py-2 first:border-0"><dt className="w-32 shrink-0 text-muted">{k}</dt><dd className="min-w-0 flex-1 truncate font-mono text-xs">{children}</dd></div>

export function ConnectView({ machine, part }: { machine: Machine; part: MachinePart | undefined }) {
  const { load, session } = useConfigStore()
  const [lang, setLang] = useState<Lang>('python')
  const [reveal, setReveal] = useState(false)
  useEffect(() => { if (part) void load(part.id) }, [part, load])
  const expanded = useExpanded(session?.saved)
  const cred = useMemo(() => mockCredentials(machine.id), [machine.id])
  if (!session) return <div className="p-6 text-muted" role="status">불러오는 중…</div>
  const examples = expanded.config.components.map((r) => ({ r, ex: generateExample(r, lang) })).filter((x) => x.ex)

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        이 화면의 주소·API 키는 <b>가상(Mock) 데이터</b>이며 실제 서비스에 접속하지 않습니다. 예제 코드는 학습용이며 SDK 시그니처는 공식 문서로 확인하세요(Python 연결부만 공식 문서 확인).
      </div>

      <section className="card p-4" aria-label="연결 정보">
        <div className="mb-2 flex items-center gap-2"><h2 className="font-semibold">Connection details</h2><MockBadge /><span className="ml-auto"><StatusBadge status={machine.status} /></span></div>
        <dl>
          <Row k="Machine ID">{machine.id}</Row>
          <Row k="Part ID">{part?.id ?? '-'}</Row>
          <Row k="Machine address">{cred.address}</Row>
          <Row k="API key ID">{cred.keyId}</Row>
          <Row k="API key"><span className="inline-flex items-center gap-2">{reveal ? cred.key : '•'.repeat(24)}
            <button aria-label={reveal ? 'API 키 숨기기' : 'API 키 보기'} onClick={() => setReveal((v) => !v)} className="text-muted hover:text-ink">{reveal ? <EyeOff size={14} /> : <Eye size={14} />}</button></span></Row>
        </dl>
        <p className="mt-2 text-xs text-muted">연결 상태는 Mock입니다: Machine이 Online일 때만 &quot;연결 가능&quot;으로 간주합니다. 실제 키는 한 번만 표시되며 이후 조회할 수 없습니다(Organization &gt; API Keys에서 만든 키도 같은 규칙입니다).</p>
      </section>

      <div className="flex gap-1" role="tablist" aria-label="SDK 선택">
        {LANGS.map((l) => <button key={l.id} role="tab" aria-selected={lang === l.id} onClick={() => setLang(l.id)} className={clsx('rounded-full border px-4 py-1 text-sm font-medium', lang === l.id ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-bg')}>{l.label}</button>)}
      </div>

      <section className="space-y-2"><h2 className="font-semibold">1. SDK 설치</h2><CodeBlock label="설치 명령" code={INSTALL[lang]} /></section>
      <section className="space-y-2"><h2 className="font-semibold">2. Machine에 연결</h2><p className="text-xs text-muted">&lt;…&gt; 자리표시자는 Mock 값이 아닌 본인의 실제 값으로 바꿔야 합니다.</p><CodeBlock label="연결 코드" code={connectCode(lang)} /></section>
      <section className="space-y-3">
        <h2 className="font-semibold">3. 리소스 사용 예제 <span className="text-xs font-normal text-muted">(저장된 설정의 컴포넌트 {examples.length}개)</span></h2>
        {examples.length === 0 ? <p className="rounded border border-dashed border-line p-4 text-sm text-muted">Configure에서 컴포넌트를 추가하고 Save하면 해당 리소스 이름으로 예제가 생성됩니다.</p>
          : examples.map(({ r, ex }) => <div key={r.name}><div className="mb-1 text-xs"><b>{r.name}</b> <span className="text-muted">· {typeOfApi(r.api)}</span></div><CodeBlock label={`${r.name} 예제`} code={ex!.code} /></div>)}
      </section>
    </div>
  )
}
