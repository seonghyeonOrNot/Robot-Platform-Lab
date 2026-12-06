'use client'
import { useState } from 'react'
import { Play, ShieldCheck } from 'lucide-react'
import { LANGS, generateExample, type Lang } from '@/domain/codegen'
import type { ResourceConfig } from '@/domain/models/config'
import { useRuntimeStore } from '@/stores/runtime-store'
import { MockBadge } from '@/components/common/ui'

/** 코드는 실행하지 않는다. 표시된 예제와 같은 동작을 하는 "사전에 정의된 가상 명령"만 ControlService로 보낸다. */
export function CodeSandbox({ machineId, resources, disabled }: { machineId: string; resources: ResourceConfig[]; disabled: boolean }) {
  const exec = useRuntimeStore((s) => s.execute)
  const [lang, setLang] = useState<Lang>('python')
  const [name, setName] = useState(resources[0]?.name ?? '')
  const [out, setOut] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const r = resources.find((x) => x.name === name) ?? resources[0]
  const ex = r ? generateExample(r, lang) : null
  if (!r || !ex) return <div className="p-6 text-muted">예제를 만들 수 있는 컴포넌트가 없습니다. Configure에서 추가하세요.</div>

  const runIt = async () => {
    setBusy(true); setOut([`▶ ${r.name} (${lang}) — 가상 실행`])
    for (const step of ex.steps) {
      const rec = await exec(machineId, r.name, step.method, step.args)
      setOut((o) => [...o, rec ? `${rec.status === 'succeeded' ? '✓' : '✗'} ${step.method}(${JSON.stringify(step.args)})${rec.error ? ` → ${rec.error}` : ''}` : `✗ ${step.method} → 전송 실패`])
      if (!rec || rec.status === 'failed') break
      await new Promise((res) => setTimeout(res, 400))
    }
    setOut((o) => [...o, '■ 완료 (Logs 탭에서 기록 확인)']); setBusy(false)
  }
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <div className="flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"><ShieldCheck size={14} />
        코드를 실제로 실행하지 않습니다. 아래 예제에 대응하는 <b>미리 정의된 가상 명령</b>{'만'} Mock Runtime에 전달합니다. <MockBadge /></div>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="리소스" className="input !w-auto" value={r.name} onChange={(e) => setName(e.target.value)}>{resources.map((x) => <option key={x.name}>{x.name}</option>)}</select>
        <div className="flex gap-1" role="tablist">{LANGS.map((l) => <button key={l.id} role="tab" aria-selected={lang === l.id} onClick={() => setLang(l.id)} className={`rounded-full border px-3 py-1 text-xs ${lang === l.id ? 'border-accent bg-accent-soft text-accent' : 'border-line'}`}>{l.label}</button>)}</div>
        <button className="btn btn-primary ml-auto" disabled={disabled || busy} onClick={runIt}><Play size={14} />Run (virtual)</button>
      </div>
      <pre className="overflow-auto rounded-lg border border-line bg-white p-4 font-mono text-xs leading-5" aria-label="예제 코드">{ex.code}</pre>
      <pre className="min-h-20 overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-xs leading-5 text-slate-100" aria-label="실행 출력">{out.length ? out.join('\n') : '출력이 여기에 표시됩니다.'}</pre>
      {disabled && <p className="text-xs text-muted">Machine이 Online일 때만 실행할 수 있습니다.</p>}
    </div>
  )
}
