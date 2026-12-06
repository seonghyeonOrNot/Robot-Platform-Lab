'use client'
import { useRef, useState } from 'react'
import { assetService } from '@/application/container'
import { importMjcf, mergeImported, type MjcfImportResult } from '@/domain/mjcf'
import { Dialog, Field } from '@/components/common/ui'
import { useConfigStore } from '@/stores/config-store'
import { useUiStore } from '@/stores/ui-store'

interface Parsed { name: string; result: MjcfImportResult }

/**
 * MJCF 가져오기. XML 하나와(선택) STL 파일들을 함께 고르면 3D Scene에 형상이 보인다.
 *  - 설정(Configuration): body/joint/site → 컴포넌트·Frame → ConfigService.save(source=import)
 *  - 형상(Asset): mesh geom + STL 바이트 → AssetService (설정과 별도 저장소, 이 브라우저에만 저장)
 * 파일은 서버로 가지 않는다. STL은 저장소에 올리지 말고(라이선스) 이 화면으로만 가져오세요.
 */
export function ImportMjcfDialog({ onClose }: { onClose: () => void }) {
  const { edit, save, session, partId } = useConfigStore()
  const toast = useUiStore((s) => s.toast)
  const [files, setFiles] = useState<File[]>([])
  const [parsed, setParsed] = useState<Parsed[]>([])
  const [pick, setPick] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'skip' | 'replace'>('skip')
  const [busy, setBusy] = useState(false)
  const dirRef = useRef<HTMLInputElement>(null)

  const onFiles = async (list: FileList | null) => {
    setError(''); setParsed([]); setPick('')
    const all = [...(list ?? [])]
    setFiles(all)
    const out: Parsed[] = []
    for (const f of all.filter((x) => x.name.toLowerCase().endsWith('.xml'))) {
      try {
        const text = await f.text()
        if (!/<worldbody[\s>]/.test(text)) continue // scene 파일 등(include만 있는 XML)은 건너뜀
        const result = importMjcf(text)
        if (result.components.length > 0) out.push({ name: f.name, result })
      } catch (e) { if (all.length === 1) setError(e instanceof Error ? e.message : String(e)) }
    }
    if (out.length === 0 && !error && all.length > 0) setError('변환할 수 있는 MJCF(.xml, <worldbody> 포함)를 찾지 못했습니다.')
    setParsed(out); setPick(out[0]?.name ?? '')
  }

  const cur = parsed.find((p) => p.name === pick)
  const result = cur?.result
  const stlByName = new Map(files.filter((f) => f.name.toLowerCase().endsWith('.stl')).map((f) => [f.name.toLowerCase(), f]))
  const needed = result?.meshFiles ?? []
  const have = needed.filter((n) => stlByName.has(n.toLowerCase()))
  const draft = session?.draft
  const clash = result && draft ? result.components.filter((c) => [...draft.components, ...draft.services].some((r) => r.name === c.name)).map((c) => c.name) : []

  const apply = async () => {
    if (!result || !partId) return
    setBusy(true)
    edit((c) => mergeImported(c, result.components, mode).config)
    const ok = await save('import')
    if (ok && have.length > 0) {
      try {
        const buffers = new Map<string, ArrayBuffer>()
        for (const n of have) buffers.set(n, await stlByName.get(n.toLowerCase())!.arrayBuffer())
        const r = await assetService.saveVisuals({ partId, visuals: result.visuals, source: pick, files: buffers })
        toast('success', `형상 ${r.savedFiles.length}개를 저장했습니다${r.missingFiles.length ? ` (STL 없음 ${r.missingFiles.length}개)` : ''}.`)
      } catch (e) { toast('error', `형상 저장 실패: ${e instanceof Error ? e.message : String(e)}`) }
    }
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog title="MJCF 가져오기" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>취소</button>
        <button className="btn btn-primary" disabled={!result || busy} onClick={apply}>가져와서 저장</button></>}>
      <p className="text-xs text-muted">MuJoCo XML의 body·joint·site를 컴포넌트와 Frame으로 바꿉니다. <b>STL 파일을 함께 고르면</b> 3D Scene에 형상이 보입니다(설정과 별도로 이 브라우저에만 저장). 변환 규칙은 학습용입니다 🧪.</p>
      <Field label="MJCF(.xml)와 STL 파일 (여러 개 선택)"><input className="input" type="file" multiple accept=".xml,.stl,text/xml" aria-label="MJCF 파일" onChange={(e) => void onFiles(e.target.files)} /></Field>
      <div>
        <button type="button" className="btn text-xs" onClick={() => dirRef.current?.click()}>폴더에서 선택</button>
        <input ref={dirRef} hidden type="file" aria-label="MJCF 폴더" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} onChange={(e) => void onFiles(e.target.files)} />
        <span className="ml-2 text-[11px] text-muted">assets 폴더가 있는 폴더를 고르면 XML과 STL을 한 번에 읽습니다.</span>
      </div>
      {error && <p className="text-sm text-err" role="alert">{error}</p>}
      {parsed.length > 1 && (
        <Field label="가져올 MJCF"><select className="input" aria-label="가져올 MJCF" value={pick} onChange={(e) => setPick(e.target.value)}>{parsed.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select></Field>)}
      {result && (
        <div className="space-y-2 text-sm" role="status">
          <p><b>{result.modelName}</b> ({pick}) — 컴포넌트 <b>{result.components.length}</b>개 (관절 {result.stats.joints}, site {result.stats.sites}, 합쳐진 중간 body {result.stats.mergedBodies})</p>
          <p>형상: mesh geom <b>{result.stats.visualGeoms}</b>개, STL <b>{have.length}/{needed.length}</b>개 확인{needed.length > have.length && <span className="text-amber-800"> — 빠진 파일은 3D에서 마커로만 보입니다</span>}</p>
          <ul className="max-h-32 overflow-y-auto rounded border border-line p-2 text-xs" aria-label="가져올 리소스">
            {result.components.map((c) => <li key={c.name}><code>{c.name}</code> <span className="text-muted">{c.api.split(':')[2]} ← {c.frame?.parent}{result.visuals[c.name] ? ` · 형상 ${result.visuals[c.name]!.length}` : ''}</span></li>)}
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
