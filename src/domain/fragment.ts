/**
 * Phase 6 도메인: Fragment = 여러 머신이 공유하는 재사용 설정 조각.
 * 머신 설정은 `fragments: [{id, variables?, version?}]`로 Fragment를 "참조"만 하고,
 * 실제로 돌아가는 설정(effective config)은 로컬 설정 + 펼쳐진(expanded) Fragment 리소스다.
 * 공식 문서(hardware/fragments) ✅: fragment는 설정 일부를 공유, 머신에서 추가/수정 가능, 변수 치환 지원.
 * 🧪 학습용 단순화: 버전은 정수 revision + 선택 태그, 이름 충돌은 오류(Viam의 fragment_mods 덮어쓰기는 구현하지 않음).
 */
import type { MachineConfig, ResourceConfig } from './models/config'

export interface Fragment {
  id: string
  name: string
  description: string
  /** 조각의 설정. components/services/modules 일부(로컬 설정과 같은 모양). `${var}`, `$var` 치환 가능. */
  config: MachineConfig
  /** 변수 기본값. 머신이 variables로 덮어쓴다. */
  variables: Record<string, unknown>
  /** 최신 revision 번호(1부터). */
  version: number
  createdAt: number
  updatedAt: number
}

/** 저장된 Fragment 스냅샷(append-only). tag로 안정 버전을 가리킨다(예: "stable"). */
export interface FragmentRevision {
  id: string
  fragmentId: string
  version: number
  config: MachineConfig
  variables: Record<string, unknown>
  tag?: string
  savedAt: number
}

/** 머신 설정 안의 Fragment 참조. version 생략 = 최신 따라가기, 숫자 문자열 = 고정, 그 외 = 태그. */
export interface FragmentRef { id: string; variables?: Record<string, unknown>; version?: string }

export const refsOf = (config: MachineConfig): FragmentRef[] => {
  const raw = (config as Record<string, unknown>).fragments
  return Array.isArray(raw) ? (raw as FragmentRef[]).filter((r) => r && typeof r.id === 'string') : []
}

export type FragmentIssueCode = 'FRAGMENT_MISSING' | 'FRAGMENT_VERSION_MISSING' | 'FRAGMENT_VAR_MISSING' | 'FRAGMENT_NAME_CONFLICT'
export interface FragmentIssue { code: FragmentIssueCode; severity: 'error' | 'warning'; resource?: string; message: string }

const TOKEN = /\$\{(\w+)\}|\$([A-Za-z_]\w*)/g

/** 문자열 안의 변수 치환. 값 전체가 변수 하나면 타입(숫자 등)을 유지한다. 없는 변수는 missing에 기록. */
export function substitute<T>(value: T, vars: Record<string, unknown>, missing: Set<string>): T {
  if (typeof value === 'string') {
    const whole = /^\$\{(\w+)\}$|^\$([A-Za-z_]\w*)$/.exec(value)
    if (whole) {
      const k = (whole[1] ?? whole[2])!
      if (k in vars) return vars[k] as T
      missing.add(k); return value
    }
    return value.replace(TOKEN, (m, a: string | undefined, b: string | undefined) => {
      const k = (a ?? b)!
      if (k in vars) return String(vars[k])
      missing.add(k); return m
    }) as T
  }
  if (Array.isArray(value)) return value.map((v) => substitute(v, vars, missing)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substitute(v, vars, missing)])) as T
  return value
}

/** version 문자열 → revision. 없으면 최신. 못 찾으면 undefined. */
export function pickRevision(revs: FragmentRevision[], version?: string): FragmentRevision | undefined {
  const sorted = [...revs].sort((a, b) => b.version - a.version)
  if (!version || version === 'latest') return sorted[0]
  if (/^\d+$/.test(version)) return sorted.find((r) => r.version === Number(version))
  return sorted.find((r) => r.tag === version)
}

export interface Expanded {
  config: MachineConfig
  /** 리소스 이름 → 출처 Fragment 이름 (로컬 리소스는 없음). */
  provenance: Record<string, { fragmentId: string; fragmentName: string; version: number }>
  issues: FragmentIssue[]
}

/**
 * 순수 함수: 로컬 설정 + Fragment 리비전 → effective config.
 * @param revisionsOf fragmentId → 그 Fragment의 모든 revision
 * @param nameOf fragmentId → 표시 이름
 */
export function expandFragments(
  local: MachineConfig,
  revisionsOf: (id: string) => FragmentRevision[],
  nameOf: (id: string) => string | undefined,
): Expanded {
  const refs = refsOf(local)
  const out: MachineConfig = { ...local, components: [...local.components], services: [...local.services], modules: [...local.modules] }
  const provenance: Expanded['provenance'] = {}
  const issues: FragmentIssue[] = []
  const taken = new Set([...local.components, ...local.services].map((r) => r.name))

  for (const ref of refs) {
    const revs = revisionsOf(ref.id)
    const name = nameOf(ref.id) ?? ref.id
    if (revs.length === 0) { issues.push({ code: 'FRAGMENT_MISSING', severity: 'error', message: `Fragment "${name}"을(를) 찾을 수 없습니다(삭제되었을 수 있습니다).` }); continue }
    const rev = pickRevision(revs, ref.version)
    if (!rev) { issues.push({ code: 'FRAGMENT_VERSION_MISSING', severity: 'error', message: `Fragment "${name}"에 "${ref.version}" 버전/태그가 없습니다.` }); continue }
    const vars = { ...rev.variables, ...(ref.variables ?? {}) }
    const missing = new Set<string>()
    const cfg = substitute(rev.config, vars, missing)
    for (const k of missing) issues.push({ code: 'FRAGMENT_VAR_MISSING', severity: 'error', message: `Fragment "${name}": 변수 $${k}의 값이 없습니다. 머신 설정에서 variables로 지정하세요.` })
    const add = (list: ResourceConfig[], target: ResourceConfig[]) => {
      for (const r of list) {
        if (taken.has(r.name)) { issues.push({ code: 'FRAGMENT_NAME_CONFLICT', severity: 'error', resource: r.name, message: `Fragment "${name}"의 리소스 "${r.name}"이(가) 이미 있는 이름과 충돌합니다.` }); continue }
        taken.add(r.name); target.push(r)
        provenance[r.name] = { fragmentId: ref.id, fragmentName: name, version: rev.version }
      }
    }
    add(cfg.components, out.components); add(cfg.services, out.services)
    for (const m of cfg.modules) if (!out.modules.some((x) => x.module_id === m.module_id)) out.modules.push(m)
  }
  return { config: out, provenance, issues }
}

/** 설정이 이 Fragment를 어떻게 참조하는지(영향 분석용). */
export const refTo = (config: MachineConfig, fragmentId: string) => refsOf(config).find((r) => r.id === fragmentId)

/** 이 참조가 revision v를 가리키는가(최신 따라가기/고정/태그 모두 고려). */
export const refResolvesTo = (ref: FragmentRef, revs: FragmentRevision[], v: number) => pickRevision(revs, ref.version)?.version === v

/** 설정 안에서 쓰인 변수 이름(중복 제거, 등장 순서). 적용 화면의 입력칸을 만드는 데 쓴다. */
export function variablesIn(config: MachineConfig): string[] {
  const out = new Set<string>()
  const walk = (v: unknown) => {
    if (typeof v === 'string') { for (const m of v.matchAll(TOKEN)) out.add((m[1] ?? m[2])!) }
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(config)
  return [...out]
}
