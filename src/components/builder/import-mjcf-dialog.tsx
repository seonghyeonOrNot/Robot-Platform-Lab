'use client'
import { useState } from 'react'
import { importMjcf, mergeImported, type MjcfImportResult } from '@/domain/mjcf'
import { Dialog, Field } from '@/components/common/ui'
import { useConfigStore } from '@/stores/config-store'

/** MJCF 파일을 읽어 미리보기 → 초안(draft)에 합치고 ConfigService.save()(source=import)로 저장한다. 파일은 서버로 가지 않고 브라우저에서만 처리된다. */
export function ImportMjcfDialog({ onClose }: { onClose: () => void }) {
  const { edit, save, session } = useConfigStore()
  const [fileName, setFileName] = useState('')
  const [result, setResult] = useState<MjcfImportResult | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'skip' | 'replace'>('skip')
  const [busy, setBusy] = useState(false)

  const onFile = async (f: File | undefined) => {
    setResult(null); setError('')
    if (!f) return
    setFileName(f.name)
    try { setResult(importMjcf(await f.text())) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  const draft = session?.draft
  const clash = result && draft ? result.components.filter((c) => [...draft.components, ...draft.services].some((r) => r.name === c.name)).map((c) => c.name) : []

  const apply = async () => {
    if (!result) return
    setBusy(true)
    edit((c) => mergeImported(c, result.components, mode).config)
    const ok = await save('import')
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog title="MJCF 가져오기" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>취소</button>
        <button className="btn btn-primary" disabled={!result || result.components.length === 0 || busy} onClick={apply}>가져와서 저장</button></>}>
      <p className="text-xs text-muted">MuJoCo XML(.xml)의 body·joint·site를 컴포넌트와 Frame으로 변환합니다. 메시·충돌체·액추에이터는 가져오지 않습니다. 변환 규칙은 학습용입니다 🧪.</p>
      <Field label="MJCF 파일"><input className="input" type="file" accept=".xml,text/xml" aria-label="MJCF 파일" onChange={(e) => void onFile(e.target.files?.[0])} /></Field>
      {error && <p className="text-sm text-err" role="alert">{error}</p>}
      {result && (
        <div className="space-y-2 text-sm" role="status">
          <p><b>{result.modelName}</b> ({fileName}) — 컴포넌트 <b>{result.components.length}</b>개 (관절 {result.stats.joints}, site {result.stats.sites}, 합쳐진 중간 body {result.stats.mergedBodies})</p>
          <ul className="max-h-40 overflow-y-auto rounded border border-line p-2 text-xs" aria-label="가져올 리소스">
            {result.components.map((c) => <li key={c.name}><code>{c.name}</code> <span className="text-muted">{c.api.split(':')[2]} ← {c.frame?.parent}</span></li>)}
          </ul>
          {clash.length > 0 && (
            <Field label={`이미 있는 이름 ${clash.length}개`}>
              <select className="input" aria-label="이름 충돌 처리" value={mode} onChange={(e) => setMode(e.target.value as 'skip' | 'replace')}>
                <option value="skip">건너뛰기 (기존 유지)</option><option value="replace">교체</option>
              </select>
            </Field>)}
          {result.warnings.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-800" aria-label="변환 경고">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        </div>)}
    </Dialog>
  )
}
