'use client'
import { useMemo, useState } from 'react'
import { Lightbulb, Plus, Trash2 } from 'lucide-react'
import { allResources } from '@/domain/graphs/dependency'
import {
  RELATION_INFO, RELATION_TYPES, addGroup, addRelation, applySuggestion, removeGroup, removeRelation, semanticsOf, subsystemTree, suggestSemantics,
  type RelationType, type SemRelation, type SubsystemNode, type SemanticSuggestion,
} from '@/domain/graphs/semantic'
import { MockBadge } from '@/components/common/ui'
import { useConfigStore, useExpanded, useValidation } from '@/stores/config-store'

const key = (r: SemRelation) => `${r.from}|${r.type}|${r.to}`

function Tree({ node, depth }: { node: SubsystemNode; depth: number }) {
  return (
    <li>
      <div style={{ paddingLeft: depth * 14 }} className="flex items-center gap-1.5 py-0.5 text-sm">
        <span className={node.kind === 'group' ? 'font-semibold text-accent' : ''}>{node.name}</span>
        <span className="text-[10px] uppercase text-muted">{node.kind === 'group' ? 'group' : ''}</span>
      </div>
      {node.children.length > 0 && <ul>{node.children.map((c) => <Tree key={c.name} node={c} depth={depth + 1} />)}</ul>}
    </li>
  )
}

/**
 * Semantic Graph 편집 화면(🧪 학습용). 관계는 config.semantics에 저장되고 draft → Save 경로를 그대로 따른다.
 * Dependency Graph(준비 순서)·Frame Graph(공간)와 별개로, "무엇의 일부인지·무엇과 짝인지·무엇을 측정하는지"를 정의한다.
 */
export function SemanticsView() {
  const { session, edit } = useConfigStore()
  const draft = session!.draft
  const ex = useExpanded(draft)
  const issues = useValidation(draft).filter((i) => i.code.startsWith('SEM_'))
  const sem = semanticsOf(draft)
  const tree = useMemo(() => subsystemTree(ex.config), [ex.config])
  const resourceNames = useMemo(() => allResources(ex.config).map((r) => r.name), [ex.config])
  const nodeNames = useMemo(() => [...sem.groups.map((g) => g.name), ...resourceNames], [sem.groups, resourceNames])

  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [type, setType] = useState<RelationType>('part_of')
  const [groupName, setGroupName] = useState('')
  const [suggestion, setSuggestion] = useState<SemanticSuggestion | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const openSuggest = () => {
    const s = suggestSemantics(ex.config)
    setSuggestion(s); setPicked(new Set(s.relations.map(key)))
  }
  const applyPicked = () => {
    if (!suggestion) return
    edit((c) => applySuggestion(c, suggestion, suggestion.relations.filter((r) => picked.has(key(r)))))
    setSuggestion(null)
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Semantics</h2><MockBadge>학습용 🧪</MockBadge></div>
          <p className="mt-1 text-sm text-muted">리소스가 <b>무엇의 일부인지, 무엇과 짝인지, 무엇을 측정·구동하는지</b>를 정의합니다. Dependency Graph(준비 순서), Frame Graph(공간)와 별개이며 Viam에서 확인된 기능이 아닙니다. 저장하면 설정의 <code>semantics</code> 필드로 revision에 남습니다.</p>
        </header>

        {issues.length > 0 && (
          <ul role="alert" className="space-y-0.5 rounded border border-line bg-panel p-3 text-xs" aria-label="Semantics 검증">
            {issues.map((i, n) => <li key={n} className={i.severity === 'error' ? 'text-err' : 'text-amber-800'}>{i.severity === 'error' ? '오류' : '경고'} · {i.message}</li>)}
          </ul>)}

        <section className="card p-4" aria-label="이름 규칙 제안">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">자동 제안</h3>
            <button className="btn ml-auto" onClick={openSuggest}><Lightbulb size={14} />이름 규칙으로 제안 받기</button>
          </div>
          {suggestion && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted">{suggestion.notes.join(' ')}</p>
              {suggestion.relations.length > 0 && (
                <>
                  <ul className="max-h-60 space-y-0.5 overflow-y-auto rounded border border-line p-2 text-sm" aria-label="제안 목록">
                    {suggestion.relations.map((r) => (
                      <li key={key(r)}><label className="flex items-center gap-2">
                        <input type="checkbox" checked={picked.has(key(r))} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(key(r)); else n.delete(key(r)); return n })} />
                        <code>{r.from}</code> <span className="text-muted">{r.type}</span> <code>{r.to}</code></label></li>))}
                  </ul>
                  <div className="flex gap-2"><button className="btn btn-primary" disabled={picked.size === 0} onClick={applyPicked}>선택한 {picked.size}개 적용</button>
                    <button className="btn" onClick={() => setSuggestion(null)}>닫기</button></div>
                </>)}
              {suggestion.relations.length === 0 && <button className="btn" onClick={() => setSuggestion(null)}>닫기</button>}
            </div>)}
        </section>

        <div className="grid grid-cols-2 gap-6">
          <section aria-label="하위 시스템 트리">
            <h3 className="mb-1 text-sm font-semibold">하위 시스템 (part_of)</h3>
            {tree.roots.length === 0 ? <p className="text-sm text-muted">그룹이 없습니다. 제안을 받거나 그룹을 추가하세요.</p>
              : <ul>{tree.roots.map((n) => <Tree key={n.name} node={n} depth={0} />)}</ul>}
            {tree.ungrouped.length > 0 && tree.roots.length > 0 && (
              <p className="mt-2 text-xs text-muted">그룹 없음: {tree.ungrouped.join(', ')}</p>)}
            <div className="mt-3 flex gap-1">
              <input className="input" aria-label="새 그룹 이름" placeholder="새 그룹 이름 (예: left_leg)" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
              <button className="btn" disabled={!/^[A-Za-z0-9_-]+$/.test(groupName)} onClick={() => { edit((c) => addGroup(c, groupName)); setGroupName('') }}><Plus size={14} />그룹</button>
            </div>
            {sem.groups.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1" aria-label="그룹 목록">
                {sem.groups.map((g) => <li key={g.name} className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs">{g.name}
                  <button aria-label={`그룹 ${g.name} 삭제`} className="text-muted hover:text-err" onClick={() => edit((c) => removeGroup(c, g.name))}><Trash2 size={11} /></button></li>)}
              </ul>)}
          </section>

          <section aria-label="관계 목록">
            <h3 className="mb-1 text-sm font-semibold">관계 ({sem.relations.length})</h3>
            {sem.relations.length === 0 ? <p className="text-sm text-muted">관계가 없습니다.</p> : (
              <ul className="max-h-72 overflow-y-auto rounded border border-line text-sm">
                {sem.relations.map((r) => (
                  <li key={key(r)} className="flex items-center gap-1.5 border-b border-line px-2 py-1 last:border-b-0">
                    <code>{r.from}</code><span className="text-xs text-muted">{r.type}</span><code>{r.to}</code>
                    <button aria-label={`관계 삭제 ${r.from} ${r.type} ${r.to}`} className="ml-auto text-muted hover:text-err" onClick={() => edit((c) => removeRelation(c, r))}><Trash2 size={13} /></button>
                  </li>))}
              </ul>)}
            <div className="mt-3 space-y-1.5" role="group" aria-label="관계 추가">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                <select className="input" aria-label="관계 시작" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">(선택)</option>{nodeNames.map((n) => <option key={n} value={n}>{n}</option>)}</select>
                <select className="input" aria-label="관계 유형" value={type} onChange={(e) => setType(e.target.value as RelationType)}>{RELATION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
                <select className="input" aria-label="관계 대상" value={to} onChange={(e) => setTo(e.target.value)}><option value="">(선택)</option>{nodeNames.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </div>
              <p className="text-[11px] text-muted">{RELATION_INFO[type].hint}</p>
              <button className="btn" disabled={!from || !to || from === to} onClick={() => { edit((c) => addRelation(c, { from, to, type })); setFrom(''); setTo('') }}><Plus size={14} />관계 추가</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
