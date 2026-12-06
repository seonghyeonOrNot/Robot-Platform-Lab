'use client'
import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import type { OnMount } from '@monaco-editor/react'
import { Copy, Download, Upload, Undo2, Wand2 } from 'lucide-react'
import { stringify } from '@/application/config-session'
import { useConfigStore } from '@/stores/config-store'
import { useUiStore } from '@/stores/ui-store'

const Monaco = dynamic(() => import('@monaco-editor/react').then((m) => m.default), { ssr: false, loading: () => <div className="p-4 text-muted">에디터 로딩 중…</div> })

export function JsonEditor({ machineName }: { machineName: string }) {
  const { session, setJsonText } = useConfigStore()
  const toast = useUiStore((s) => s.toast)
  const editor = useRef<Parameters<OnMount>[0] | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [fallback, setFallback] = useState(false)
  const s = session!

  // Monaco는 CDN에서 로드된다. 오프라인이면 textarea로 대체해 편집 기능을 잃지 않는다.
  useEffect(() => { const t = setTimeout(() => { if (!editor.current) setFallback(true) }, 8000); return () => clearTimeout(t) }, [])

  const download = () => {
    const url = URL.createObjectURL(new Blob([stringify(s.draft)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `${machineName}-config.json` }).click()
    URL.revokeObjectURL(url)
  }
  const format = () => { try { setJsonText(JSON.stringify(JSON.parse(s.jsonText), null, 2)) } catch { toast('error', '구문 오류가 있어 정렬할 수 없습니다.') } }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line bg-panel px-4 py-2">
        <button className="btn" onClick={() => editor.current?.trigger('toolbar', 'undo', null)} disabled={fallback}><Undo2 size={14} />Undo</button>
        <button className="btn" onClick={format}><Wand2 size={14} />Format</button>
        <button className="btn" onClick={async () => { await navigator.clipboard.writeText(s.jsonText); toast('success', '복사했습니다.') }}><Copy size={14} />Copy</button>
        <button className="btn" onClick={() => file.current?.click()}><Upload size={14} />Import</button>
        <button className="btn" onClick={download}><Download size={14} />Export</button>
        <input ref={file} type="file" accept="application/json,.json" hidden aria-label="JSON 가져오기"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setJsonText(await f.text()); e.target.value = '' }} />
        <span className="ml-auto text-xs text-muted">Builder와 같은 설정을 편집합니다 (별도 저장소 없음)</span>
      </div>
      {s.jsonError && <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs text-err">{s.jsonError} — Builder에는 마지막 유효 상태가 유지됩니다.</div>}
      <div className="min-h-0 flex-1">
        {fallback ? (
          <textarea aria-label="JSON 편집" spellCheck={false} className="h-full w-full resize-none p-3 font-mono text-xs outline-none" value={s.jsonText} onChange={(e) => setJsonText(e.target.value)} />
        ) : (
          <Monaco language="json" value={s.jsonText} onChange={(v) => setJsonText(v ?? '')} onMount={(e) => { editor.current = e }}
            options={{ minimap: { enabled: false }, fontSize: 13, tabSize: 2, automaticLayout: true, scrollBeyondLastLine: false, formatOnPaste: true }} />
        )}
      </div>
    </div>
  )
}
