import { MAX_LOCATION_DEPTH, type Location, type Machine } from '../models/fleet'

export class DomainError extends Error {
  constructor(public code: string, message: string) {
    super(message)
    this.name = 'DomainError'
  }
}

export function normalizeName(name: string): string {
  return name.trim()
}

export function assertValidName(name: string, label: string): string {
  const n = normalizeName(name)
  if (!n) throw new DomainError('NAME_REQUIRED', `${label} 이름을 입력하세요.`)
  if (n.length > 64) throw new DomainError('NAME_TOO_LONG', `${label} 이름은 64자 이하여야 합니다.`)
  return n
}

/** 루트 Location의 깊이를 1로 센다. */
export function locationDepth(locations: Location[], id: string): number {
  const byId = new Map(locations.map((l) => [l.id, l]))
  let depth = 0
  let cur: Location | undefined = byId.get(id)
  const seen = new Set<string>()
  while (cur) {
    if (seen.has(cur.id)) throw new DomainError('LOCATION_CYCLE', 'Location 계층에 순환이 있습니다.')
    seen.add(cur.id)
    depth++
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return depth
}

/** id를 루트로 하는 서브트리의 최대 높이(자기 자신 = 1). */
export function subtreeHeight(locations: Location[], id: string): number {
  const kids = locations.filter((l) => l.parentId === id)
  return 1 + Math.max(0, ...kids.map((k) => subtreeHeight(locations, k.id)))
}

export function descendantIds(locations: Location[], id: string): string[] {
  const out: string[] = []
  const walk = (pid: string) => {
    for (const l of locations) if (l.parentId === pid) { out.push(l.id); walk(l.id) }
  }
  walk(id)
  return out
}

/** 새 부모 아래에 id를 두었을 때 깊이/순환 규칙 검증. */
export function assertCanPlaceLocation(locations: Location[], id: string | null, newParentId: string | null) {
  if (newParentId === null) return
  if (id && (newParentId === id || descendantIds(locations, id).includes(newParentId))) {
    throw new DomainError('LOCATION_CYCLE', '자기 자신이나 하위 Location 아래로 이동할 수 없습니다.')
  }
  const parentDepth = locationDepth(locations, newParentId)
  const height = id ? subtreeHeight(locations, id) : 1
  if (parentDepth + height > MAX_LOCATION_DEPTH) {
    throw new DomainError('LOCATION_DEPTH', `Location은 최대 ${MAX_LOCATION_DEPTH}단계까지 중첩할 수 있습니다.`)
  }
}

export function assertUniqueLocationName(locations: Location[], name: string, parentId: string | null, selfId?: string) {
  const dup = locations.some((l) => l.id !== selfId && l.parentId === parentId && l.name.toLowerCase() === name.toLowerCase())
  if (dup) throw new DomainError('LOCATION_NAME_DUP', `같은 위치에 "${name}" Location이 이미 있습니다.`)
}

export function assertUniqueMachineName(machines: Machine[], name: string, locationId: string, selfId?: string) {
  const dup = machines.some((m) => m.id !== selfId && m.locationId === locationId && m.name.toLowerCase() === name.toLowerCase())
  if (dup) throw new DomainError('MACHINE_NAME_DUP', `이 Location에 "${name}" Machine이 이미 있습니다.`)
}
