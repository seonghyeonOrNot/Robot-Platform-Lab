'use client'
import { useState } from 'react'
import { Dialog, Field } from '@/components/common/ui'
import { CATALOG, modelsForApi } from '@/domain/models/catalog'
import { addResource, suggestName } from '@/domain/models/config-ops'
import { kindOfApi, typeOfApi } from '@/domain/models/config'
import { useConfigStore } from '@/stores/config-store'

const APIS = [...new Set(CATALOG.map((m) => m.api))]

export function AddResourceDialog({ onClose }: { onClose: () => void }) {
  const { session, edit, select } = useConfigStore()
  const [api, setApi] = useState(APIS[1]!)
  const [model, setModel] = useState(modelsForApi(APIS[1]!)[0]!.model)
  const [name, setName] = useState(() => suggestName(session!.draft, typeOfApi(APIS[1]!)))
  const def = modelsForApi(api).find((m) => m.model === model)!

  const pickApi = (a: string) => {
    setApi(a); setModel(modelsForApi(a)[0]!.model)
    setName(suggestName(session!.draft, typeOfApi(a)))
  }
  const submit = () => { edit((c) => addResource(c, def, name.trim())); select(name.trim()); onClose() }
  return (
    <Dialog title="Add resource" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>취소</button>
      <button className="btn btn-primary" disabled={!name.trim()} onClick={submit}>Create</button>
    </>}>
      <div role="group" aria-labelledby="api-type-label">
        <span id="api-type-label" className="mb-1 block text-xs font-medium text-muted">유형 (API)</span>
        <div className="flex flex-wrap gap-1.5">
          {APIS.map((a) => (
            <button key={a} onClick={() => pickApi(a)} aria-pressed={a === api}
              className={`rounded-full border px-3 py-1 text-xs ${a === api ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-bg'}`}>
              {kindOfApi(a) === 'service' ? 'service · ' : ''}{typeOfApi(a)}
            </button>
          ))}
        </div>
      </div>
      <Field label="모델">
        <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
          {modelsForApi(api).map((m) => <option key={m.model} value={m.model}>{m.label} — {m.model}</option>)}
        </select>
      </Field>
      <p className="text-xs text-muted">{def.description}</p>
      <Field label="이름 (머신 전체에서 유일)">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && submit()} />
      </Field>
    </Dialog>
  )
}
