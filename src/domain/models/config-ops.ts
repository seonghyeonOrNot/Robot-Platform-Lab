import { findModel, type ModelDef } from './catalog'
import { apiFor, kindOfApi, type MachineConfig, type ResourceConfig } from './config'
import { attributeRefs } from './catalog'
import { pruneResource, renameInSemantics } from '../graphs/semantic'
import { pruneCapabilityResource, renameCapabilityResource } from '../capability'

/** 설정에 대한 순수 편집 연산. 항상 새 객체를 반환(불변). Builder/JSON/Scene 모두 이 연산을 거친다. */
const clone = <T,>(v: T): T => structuredClone(v)

export function listOf(c: MachineConfig, api: string): ResourceConfig[] {
  return kindOfApi(api) === 'service' ? c.services : c.components
}

export function findResource(c: MachineConfig, name: string) {
  return [...c.components, ...c.services].find((r) => r.name === name)
}

export function suggestName(c: MachineConfig, type: string): string {
  const names = new Set([...c.components, ...c.services].map((r) => r.name))
  for (let i = 1; ; i++) { const n = `${type}-${i}`; if (!names.has(n)) return n }
}

export function addResource(c: MachineConfig, def: ModelDef, name: string): MachineConfig {
  const next = clone(c)
  const r: ResourceConfig = { name, api: def.api, model: def.model, attributes: defaultAttributes(def) }
  if (kindOfApi(def.api) === 'service') next.services.push(r); else next.components.push(r)
  return next
}

export function defaultAttributes(def: ModelDef): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of def.attrs) if (f.required && f.kind === 'number') out[f.key] = f.min ?? 1
  if (def.api === apiFor('component', 'motor')) out.max_rpm = 100
  return out
}

export function removeResource(c: MachineConfig, name: string): MachineConfig {
  const next = clone(c)
  next.components = next.components.filter((r) => r.name !== name)
  next.services = next.services.filter((r) => r.name !== name)
  return pruneCapabilityResource(pruneResource(next, name), name) // Semantic 관계·동작 정의도 함께 정리
}

export function updateResource(c: MachineConfig, name: string, fn: (r: ResourceConfig) => void): MachineConfig {
  const next = clone(c)
  const r = findResource(next, name)
  if (r) fn(r)
  return next
}

/** 이름 변경 시 다른 리소스의 depends_on과 attribute 참조도 함께 갱신한다. */
export function renameResource(c: MachineConfig, oldName: string, newName: string): MachineConfig {
  const next = clone(c)
  for (const r of [...next.components, ...next.services]) {
    if (r.name === oldName) r.name = newName
    if (r.depends_on) r.depends_on = r.depends_on.map((d) => (d === oldName ? newName : d))
    if (r.frame?.parent === oldName) r.frame.parent = newName // Frame Graph 참조도 함께 갱신
    for (const ref of attributeRefs(r)) if (ref.target === oldName) r.attributes[ref.field] = newName
  }
  return renameCapabilityResource(renameInSemantics(next, oldName, newName), oldName, newName)
}

export function setDependsOn(c: MachineConfig, name: string, deps: string[]): MachineConfig {
  return updateResource(c, name, (r) => { if (deps.length) r.depends_on = [...new Set(deps)]; else delete r.depends_on })
}

export function changeModel(c: MachineConfig, name: string, model: string): MachineConfig {
  return updateResource(c, name, (r) => {
    const def = findModel(r.api, model)
    r.model = model
    r.attributes = def ? defaultAttributes(def) : {}
  })
}

// ── Frame 편집 (Phase 4) ─────────────────────────────────────────
import { WORLD } from '../graphs/frame'
import type { Frame } from './config'

/** frame이 없던 리소스에 기본 frame(parent=world, 원점)을 추가한다. */
export function addFrame(c: MachineConfig, name: string, at: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }): MachineConfig {
  return updateResource(c, name, (r) => { if (!r.frame) r.frame = { parent: WORLD, translation: { ...at } } })
}

export function removeFrame(c: MachineConfig, name: string): MachineConfig {
  // 자식이 있으면 자식의 parent를 world로 돌리지 않는다 — 검증(FRAME_PARENT_FRAMELESS)이 알려 준다.
  return updateResource(c, name, (r) => { delete r.frame })
}

export function setFrame(c: MachineConfig, name: string, patch: Partial<Frame>): MachineConfig {
  return updateResource(c, name, (r) => { r.frame = { ...(r.frame ?? { parent: WORLD }), ...patch } })
}

export function setTranslation(c: MachineConfig, name: string, t: { x: number; y: number; z: number }): MachineConfig {
  return setFrame(c, name, { translation: { ...t } })
}
