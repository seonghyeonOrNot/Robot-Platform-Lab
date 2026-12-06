import { allResources } from './dependency'
import { typeOfApi, type MachineConfig } from '../models/config'

/**
 * ④ Semantic Graph — "이것은 무엇이고, 무엇과 어떤 관계인가".
 * Dependency Graph(준비 순서), Frame Graph(공간 위치)와 별개의 자료구조다. 섞지 말 것.
 * 🧪 학습용 설계: Viam에는 이런 개념이 확인되지 않았다(공식 문서 미확인 🟡). 설정의 선택 필드 `semantics`로 저장한다.
 * 노드 = 리소스 이름 또는 그룹(하위 시스템) 이름. 간선 = 타입 있는 관계.
 */
export const RELATION_TYPES = ['part_of', 'mirror_of', 'senses', 'actuates', 'kind_of'] as const
export type RelationType = (typeof RELATION_TYPES)[number]

export const RELATION_INFO: Record<RelationType, { label: string; hint: string }> = {
  part_of: { label: '~의 일부 (part_of)', hint: '리소스/그룹이 더 큰 그룹(하위 시스템)에 속함. 예: left_knee part_of left_leg' },
  mirror_of: { label: '~와 대칭 (mirror_of)', hint: '좌우 등 거울 짝. 같은 유형끼리. 예: left_knee mirror_of right_knee' },
  senses: { label: '~를 측정 (senses)', hint: '센서/카메라가 무엇을 관측하는지. 예: imu senses base' },
  actuates: { label: '~를 구동 (actuates)', hint: '모터/서보가 무엇을 움직이는지. 예: left_knee actuates left_ankle' },
  kind_of: { label: '~의 종류 (kind_of)', hint: '분류. 예: left_knee kind_of joint' },
}

export interface SemGroup { name: string; label?: string }
export interface SemRelation { from: string; to: string; type: RelationType }
export interface Semantics { groups: SemGroup[]; relations: SemRelation[] }

export const emptySemantics = (): Semantics => ({ groups: [], relations: [] })

export function semanticsOf(config: MachineConfig): Semantics {
  const raw = (config as Record<string, unknown>).semantics as Partial<Semantics> | undefined
  const groups = Array.isArray(raw?.groups) ? raw!.groups.filter((g): g is SemGroup => !!g && typeof g.name === 'string') : []
  const relations = Array.isArray(raw?.relations)
    ? raw!.relations.filter((r): r is SemRelation => !!r && typeof r.from === 'string' && typeof r.to === 'string' && (RELATION_TYPES as readonly string[]).includes(r.type))
    : []
  return { groups, relations }
}

/** semantics를 설정에 쓴다(불변). 비어 있으면 키 자체를 지운다. */
export function withSemantics(config: MachineConfig, sem: Semantics): MachineConfig {
  const next = { ...config } as MachineConfig & { semantics?: Semantics }
  if (sem.groups.length === 0 && sem.relations.length === 0) delete next.semantics
  else next.semantics = sem
  return next
}

const sameRel = (a: SemRelation, b: SemRelation) => a.type === b.type && a.from === b.from && a.to === b.to
const symmetricSame = (a: SemRelation, b: SemRelation) => a.type === 'mirror_of' && b.type === 'mirror_of' && ((a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from))
export const hasRelation = (sem: Semantics, r: SemRelation) => sem.relations.some((x) => sameRel(x, r) || symmetricSame(x, r))

export function addGroup(config: MachineConfig, name: string, label?: string): MachineConfig {
  const sem = semanticsOf(config)
  if (sem.groups.some((g) => g.name === name)) return config
  return withSemantics(config, { ...sem, groups: [...sem.groups, label ? { name, label } : { name }] })
}
export function removeGroup(config: MachineConfig, name: string): MachineConfig {
  const sem = semanticsOf(config)
  return withSemantics(config, { groups: sem.groups.filter((g) => g.name !== name), relations: sem.relations.filter((r) => r.from !== name && r.to !== name) })
}
export function addRelation(config: MachineConfig, rel: SemRelation): MachineConfig {
  const sem = semanticsOf(config)
  if (hasRelation(sem, rel)) return config
  return withSemantics(config, { ...sem, relations: [...sem.relations, rel] })
}
export function removeRelation(config: MachineConfig, rel: SemRelation): MachineConfig {
  const sem = semanticsOf(config)
  return withSemantics(config, { ...sem, relations: sem.relations.filter((x) => !sameRel(x, rel)) })
}
/** 리소스가 삭제되면 그 리소스를 가리키는 관계도 지운다. */
export function pruneResource(config: MachineConfig, name: string): MachineConfig {
  const sem = semanticsOf(config)
  if (!sem.relations.some((r) => r.from === name || r.to === name)) return config
  return withSemantics(config, { ...sem, relations: sem.relations.filter((r) => r.from !== name && r.to !== name) })
}
/** 리소스 이름이 바뀌면 관계도 따라간다. */
export function renameInSemantics(config: MachineConfig, oldName: string, newName: string): MachineConfig {
  const sem = semanticsOf(config)
  if (!sem.relations.some((r) => r.from === oldName || r.to === oldName)) return config
  const m = (n: string) => (n === oldName ? newName : n)
  return withSemantics(config, { ...sem, relations: sem.relations.map((r) => ({ ...r, from: m(r.from), to: m(r.to) })) })
}

// ───────── 검증 ─────────
export type SemanticIssueCode = 'SEM_NODE_MISSING' | 'SEM_SELF' | 'SEM_GROUP_NAME' | 'SEM_PART_CYCLE' | 'SEM_MIRROR_TYPE' | 'SEM_SENSES_SOURCE' | 'SEM_ACTUATES_SOURCE'
export interface SemanticIssue { code: SemanticIssueCode; severity: 'error' | 'warning'; resource?: string; message: string }

const SENSOR_TYPES = ['sensor', 'camera']
const ACTUATOR_TYPES = ['motor', 'servo', 'arm', 'gripper', 'base']

export function validateSemantics(config: MachineConfig): SemanticIssue[] {
  const sem = semanticsOf(config)
  if (sem.groups.length === 0 && sem.relations.length === 0) return []
  const out: SemanticIssue[] = []
  const resources = allResources(config)
  const typeOf = (n: string) => { const r = resources.find((x) => x.name === n); return r ? typeOfApi(r.api) : undefined }
  const resNames = new Set(resources.map((r) => r.name))
  const groupNames = new Set(sem.groups.map((g) => g.name))
  for (const g of sem.groups) {
    if (resNames.has(g.name)) out.push({ code: 'SEM_GROUP_NAME', severity: 'error', resource: g.name, message: `그룹 "${g.name}"은(는) 같은 이름의 리소스가 있어 사용할 수 없습니다.` })
  }
  const exists = (n: string) => resNames.has(n) || groupNames.has(n)
  for (const r of sem.relations) {
    const label = `${r.from} ${r.type} ${r.to}`
    if (!exists(r.from) || !exists(r.to)) { out.push({ code: 'SEM_NODE_MISSING', severity: 'error', resource: r.from, message: `관계 "${label}": 존재하지 않는 이름이 있습니다.` }); continue }
    if (r.from === r.to) { out.push({ code: 'SEM_SELF', severity: 'error', resource: r.from, message: `관계 "${label}": 자기 자신과 관계를 맺을 수 없습니다.` }); continue }
    if (r.type === 'mirror_of' && typeOf(r.from) !== typeOf(r.to) && resNames.has(r.from) && resNames.has(r.to))
      out.push({ code: 'SEM_MIRROR_TYPE', severity: 'warning', resource: r.from, message: `관계 "${label}": 대칭 짝은 보통 같은 유형이어야 합니다(${typeOf(r.from)} ≠ ${typeOf(r.to)}).` })
    if (r.type === 'senses' && resNames.has(r.from) && !SENSOR_TYPES.includes(typeOf(r.from) ?? ''))
      out.push({ code: 'SEM_SENSES_SOURCE', severity: 'warning', resource: r.from, message: `관계 "${label}": "${r.from}"은(는) sensor/camera가 아닙니다.` })
    if (r.type === 'actuates' && resNames.has(r.from) && !ACTUATOR_TYPES.includes(typeOf(r.from) ?? ''))
      out.push({ code: 'SEM_ACTUATES_SOURCE', severity: 'warning', resource: r.from, message: `관계 "${label}": "${r.from}"은(는) 구동 가능한 유형이 아닙니다.` })
  }
  // part_of 순환
  const up = new Map<string, string[]>()
  for (const r of sem.relations) if (r.type === 'part_of') up.set(r.from, [...(up.get(r.from) ?? []), r.to])
  const state = new Map<string, 1 | 2>()
  let cyc: string[] | null = null
  const dfs = (n: string, path: string[]) => {
    if (cyc) return
    state.set(n, 1)
    for (const m of up.get(n) ?? []) {
      if (state.get(m) === 1) { cyc = [...path.slice(path.indexOf(m)), n, m]; return }
      if (!state.has(m)) dfs(m, [...path, n])
    }
    state.set(n, 2)
  }
  for (const n of up.keys()) if (!state.has(n)) dfs(n, [])
  if (cyc) out.push({ code: 'SEM_PART_CYCLE', severity: 'error', resource: (cyc as string[])[0], message: `part_of 순환: ${(cyc as string[]).join(' → ')}` })
  return out
}

// ───────── 조회 ─────────
export interface SubsystemNode { name: string; kind: 'group' | 'resource'; children: SubsystemNode[] }

/** part_of로 만든 하위 시스템 트리. 어떤 그룹에도 속하지 않은 리소스는 ungrouped로 따로 모은다. */
export function subsystemTree(config: MachineConfig): { roots: SubsystemNode[]; ungrouped: string[] } {
  const sem = semanticsOf(config)
  const resNames = allResources(config).map((r) => r.name)
  const groupNames = new Set(sem.groups.map((g) => g.name))
  const members = new Map<string, string[]>()
  const hasParent = new Set<string>()
  for (const r of sem.relations) if (r.type === 'part_of' && groupNames.has(r.to)) {
    members.set(r.to, [...(members.get(r.to) ?? []), r.from]); hasParent.add(r.from)
  }
  const build = (name: string, seen: Set<string>): SubsystemNode => {
    const isGroup = groupNames.has(name)
    if (!isGroup || seen.has(name)) return { name, kind: isGroup ? 'group' : 'resource', children: [] }
    const nextSeen = new Set(seen).add(name)
    return { name, kind: 'group', children: (members.get(name) ?? []).map((m) => build(m, nextSeen)) }
  }
  const roots = sem.groups.filter((g) => !hasParent.has(g.name)).map((g) => build(g.name, new Set()))
  const ungrouped = resNames.filter((n) => !hasParent.has(n))
  return { roots, ungrouped }
}

/** 이 이름이 속한 모든 상위 그룹(전이). 영향 분석 등에서 쓴다. */
export function ancestorsOf(config: MachineConfig, name: string): string[] {
  const sem = semanticsOf(config)
  const out: string[] = []; const q = [name]
  while (q.length) {
    const n = q.shift()!
    for (const r of sem.relations) if (r.type === 'part_of' && r.from === n && !out.includes(r.to)) { out.push(r.to); q.push(r.to) }
  }
  return out
}

// ───────── 이름 규칙 기반 제안 ─────────
export interface SemanticSuggestion { groups: SemGroup[]; relations: SemRelation[]; notes: string[] }

const SIDE_RE = /^(left|right)[_-](.+)$/
const FAMILIES: [string, RegExp][] = [['leg', /hip|knee|ankle|foot|thigh|shin|leg/], ['arm', /shoulder|elbow|wrist|hand|arm/]]
const HEAD_RE = /neck|head/

/**
 * 🧪 이름·구조 규칙으로 초안을 제안한다(확정 아님, 사용자가 확인한다).
 *  - left_/right_ 접두사 + 다리/팔 관련 이름 → `{side}_leg`/`{side}_arm` 그룹의 part_of, 양쪽 그룹은 `legs`/`arms`의 part_of
 *  - neck/head 이름 → `head` 그룹(리소스와 이름이 겹치면 `head_group`)
 *  - left_X ↔ right_X(같은 유형) → mirror_of
 *  - sensor가 frame.parent(리소스)에 붙어 있으면 그 부모를 senses
 * 이미 있는 그룹·관계는 제외한다.
 */
export function suggestSemantics(config: MachineConfig): SemanticSuggestion {
  const sem = semanticsOf(config)
  const rs = allResources(config)
  const names = new Set(rs.map((r) => r.name))
  const groups: SemGroup[] = []; const relations: SemRelation[] = []; const notes: string[] = []
  const takenGroup = new Set(sem.groups.map((g) => g.name))
  const gname = (base: string) => (names.has(base) ? `${base}_group` : base)
  const ensureGroup = (base: string, label: string) => {
    const n = gname(base)
    if (!takenGroup.has(n)) { takenGroup.add(n); groups.push({ name: n, label }) }
    return n
  }
  const pushRel = (r: SemRelation) => { if (!hasRelation(sem, r) && !hasRelation({ groups: [], relations }, r)) relations.push(r) }

  const sideGroups = new Map<string, Set<string>>() // family → sides
  for (const r of rs) {
    const m = SIDE_RE.exec(r.name)
    if (m) {
      const [, side, rest] = m as unknown as [string, string, string]
      const fam = FAMILIES.find(([, re]) => re.test(rest))
      if (fam) {
        const g = ensureGroup(`${side}_${fam[0]}`, `${side === 'left' ? '왼쪽' : '오른쪽'} ${fam[0] === 'leg' ? '다리' : '팔'}`)
        pushRel({ from: r.name, to: g, type: 'part_of' })
        sideGroups.set(fam[0], (sideGroups.get(fam[0]) ?? new Set()).add(side))
        continue
      }
    }
    if (HEAD_RE.test(r.name)) { const g = ensureGroup('head', '머리·목'); pushRel({ from: r.name, to: g, type: 'part_of' }) }
  }
  for (const [fam, sides] of sideGroups) {
    if (sides.size === 2) {
      const parent = ensureGroup(`${fam}s`, fam === 'leg' ? '다리' : '팔')
      pushRel({ from: gname(`left_${fam}`), to: parent, type: 'part_of' }); pushRel({ from: gname(`right_${fam}`), to: parent, type: 'part_of' })
      pushRel({ from: gname(`left_${fam}`), to: gname(`right_${fam}`), type: 'mirror_of' })
    }
  }
  for (const r of rs) {
    const m = /^left[_-](.+)$/.exec(r.name); if (!m) continue
    const other = rs.find((x) => x.name === `right${r.name[4]}${m[1]}`)
    if (other && typeOfApi(other.api) === typeOfApi(r.api)) pushRel({ from: r.name, to: other.name, type: 'mirror_of' })
  }
  for (const r of rs) {
    if (!['sensor', 'camera'].includes(typeOfApi(r.api))) continue
    const parent = r.frame?.parent
    if (parent && parent !== 'world' && names.has(parent)) pushRel({ from: r.name, to: parent, type: 'senses' })
  }
  if (groups.length + relations.length === 0) notes.push('제안할 만한 이름 규칙(left_/right_, neck/head, sensor의 frame 부모)을 찾지 못했습니다.')
  else notes.push('이름 규칙에 따른 추정입니다. 확인 후 적용하세요.')
  return { groups, relations, notes }
}

/** 제안 중 선택한 것만 설정에 합친다. 관계가 가리키는 그룹은 함께 추가한다. */
export function applySuggestion(config: MachineConfig, s: SemanticSuggestion, picked: SemRelation[]): MachineConfig {
  const sem = semanticsOf(config)
  const need = new Set(picked.flatMap((r) => [r.from, r.to]))
  const groups = [...sem.groups]
  for (const g of s.groups) if (need.has(g.name) && !groups.some((x) => x.name === g.name)) groups.push(g)
  const relations = [...sem.relations]
  for (const r of picked) if (!hasRelation({ groups, relations }, r)) relations.push(r)
  return withSemantics(config, { groups, relations })
}
