import { attributeRefs, attributesSchema, findModel } from '../models/catalog'
import { RESERVED_NAMES, kindOfApi, typeOfApi, type MachineConfig } from '../models/config'
import { buildDependencyGraph, allResources, findCycle } from '../graphs/dependency'
import { REGISTRY_MODULES, moduleProvides } from '../registry/catalog'
import { WORLD, buildFrameGraph, findFrameCycle, hasFrame, parentOf } from '../graphs/frame'
import { validateSemantics, type SemanticIssueCode } from '../graphs/semantic'
import { validateCapabilities, type CapabilityIssueCode } from '../capability'

export type IssueCode =
  | 'NAME_REQUIRED' | 'NAME_FORMAT' | 'NAME_DUP' | 'NAME_RESERVED'
  | 'API_INVALID' | 'MODEL_UNKNOWN' | 'ATTR_INVALID'
  | 'DEP_SELF' | 'DEP_MISSING' | 'DEP_CYCLE' | 'DEP_TYPE'
  | SemanticIssueCode | CapabilityIssueCode | 'MODULE_MISSING' | 'FRAME_SELF' | 'FRAME_PARENT_MISSING' | 'FRAME_PARENT_FRAMELESS' | 'FRAME_CYCLE' | 'FRAME_GEOMETRY'
export interface Issue { code: IssueCode; severity: 'error' | 'warning'; resource?: string; path?: string; message: string }

const NAME_RE = /^[A-Za-z0-9_-]+$/ // 🧪 학습용 규칙(공식 허용 문자 집합은 미확인)

export function validateConfig(config: MachineConfig): Issue[] {
  const issues: Issue[] = []
  const push = (i: Issue) => issues.push(i)
  const resources = allResources(config)

  // 이름: 머신 전체에서 유일(components+services), 'builtin' 예약 — docs.viam.com/hardware/machine-configuration
  const count = new Map<string, number>()
  for (const r of resources) count.set(r.name, (count.get(r.name) ?? 0) + 1)

  resources.forEach((r, idx) => {
    const at = r.name || `#${idx + 1}`
    if (!r.name.trim()) return push({ code: 'NAME_REQUIRED', severity: 'error', resource: r.name, message: `이름이 비어 있는 리소스가 있습니다 (#${idx + 1}).` })
    if (!NAME_RE.test(r.name)) push({ code: 'NAME_FORMAT', severity: 'error', resource: r.name, message: `"${r.name}": 이름은 영문, 숫자, -, _ 만 사용할 수 있습니다.` })
    if ((RESERVED_NAMES as readonly string[]).includes(r.name)) push({ code: 'NAME_RESERVED', severity: 'error', resource: r.name, message: `"${r.name}"은(는) 예약된 이름입니다.` })
    if ((count.get(r.name) ?? 0) > 1) push({ code: 'NAME_DUP', severity: 'error', resource: r.name, message: `이름 "${r.name}"이(가) 중복됩니다. 이름은 머신 전체에서 유일해야 합니다.` })

    if (!kindOfApi(r.api)) { push({ code: 'API_INVALID', severity: 'error', resource: at, message: `${at}: api "${r.api}"는 rdk:component:* 또는 rdk:service:* 형식이어야 합니다.` }); return }
    const def = findModel(r.api, r.model)
    const moduleIds = config.modules.map((m) => m.module_id)
    const owner = !def ? REGISTRY_MODULES.find((m) => m.models.some((x) => x.api === r.api && x.model === r.model)) : undefined
    if (!def && owner && !moduleProvides(moduleIds, r.api, r.model)) {
      push({ code: 'MODULE_MISSING', severity: 'warning', resource: at, message: `${at}: 모델 "${r.model}"은(는) 모듈 "${owner.moduleId}"이(가) 제공합니다. modules[]에 추가해야 실제로 로드됩니다(Registry에서 Add to Machine).` })
    } else if (!def && owner) {
      // 설정에 포함된 모듈이 제공하는 모델 — 정상
    } else if (!def) {
      // 외부 모듈이 제공하는 모델일 수 있으므로 오류가 아닌 경고.
      push({ code: 'MODEL_UNKNOWN', severity: 'warning', resource: at, message: `${at}: 모델 "${r.model}"은(는) 이 카탈로그에 없습니다(모듈 모델이면 정상).` })
    } else {
      const res = attributesSchema(def).safeParse(r.attributes ?? {})
      if (!res.success) for (const iss of res.error.issues) {
        const key = iss.path.join('.')
        push({ code: 'ATTR_INVALID', severity: 'error', resource: at, path: `attributes.${key}`, message: `${at}.${key || 'attributes'}: ${iss.code === 'invalid_type' && iss.message.includes('undefined') ? '필수 값입니다' : iss.message}` })
      }
    }

    for (const d of r.depends_on ?? []) {
      if (d === r.name) push({ code: 'DEP_SELF', severity: 'error', resource: at, path: 'depends_on', message: `${at}: 자기 자신에 의존할 수 없습니다.` })
      else if (!resources.some((x) => x.name === d)) push({ code: 'DEP_MISSING', severity: 'error', resource: at, path: 'depends_on', message: `${at}: depends_on의 "${d}"이(가) 존재하지 않습니다.` })
    }
    for (const ref of attributeRefs(r)) {
      const target = resources.find((x) => x.name === ref.target)
      if (!target) push({ code: 'DEP_MISSING', severity: 'error', resource: at, path: `attributes.${ref.field}`, message: `${at}.${ref.field}: "${ref.target}"이(가) 존재하지 않습니다.` })
      else if (ref.refType && typeOfApi(target.api) !== ref.refType) push({ code: 'DEP_TYPE', severity: 'error', resource: at, path: `attributes.${ref.field}`, message: `${at}.${ref.field}: "${ref.target}"은(는) ${ref.refType}이(가) 아닙니다.` })
      else if (ref.target === r.name) push({ code: 'DEP_SELF', severity: 'error', resource: at, path: `attributes.${ref.field}`, message: `${at}.${ref.field}: 자기 자신을 참조할 수 없습니다.` })
    }
  })

  const cycle = findCycle(buildDependencyGraph(config))
  if (cycle) push({ code: 'DEP_CYCLE', severity: 'error', resource: cycle[0], message: `의존성 순환: ${cycle.join(' → ')}` })

  issues.push(...validateFrames(config))
  issues.push(...validateSemantics(config)) // Semantic Graph는 위 두 그래프와 독립
  issues.push(...validateCapabilities(config)) // 동작 정의(한계 수치) 검증
  return issues
}

/** Frame Graph 검증 — Dependency Graph 검증과 독립적으로 수행한다. */
export function validateFrames(config: MachineConfig): Issue[] {
  const out: Issue[] = []
  const resources = allResources(config)
  for (const r of resources.filter(hasFrame)) {
    const parent = parentOf(r)
    const path = 'frame.parent'
    if (parent === r.name) out.push({ code: 'FRAME_SELF', severity: 'error', resource: r.name, path, message: `${r.name}: frame.parent가 자기 자신입니다.` })
    else if (parent !== WORLD) {
      const p = resources.find((x) => x.name === parent)
      if (!p) out.push({ code: 'FRAME_PARENT_MISSING', severity: 'error', resource: r.name, path, message: `${r.name}: frame.parent "${parent}"이(가) 존재하지 않습니다.` })
      else if (!hasFrame(p)) out.push({ code: 'FRAME_PARENT_FRAMELESS', severity: 'error', resource: r.name, path, message: `${r.name}: 부모 "${parent}"에 frame이 없습니다. 부모에 먼저 frame을 추가하세요.` })
    }
    const g = r.frame?.geometry as { type?: string } | undefined
    if (g && Object.keys(g).length > 0 && !['box', 'sphere', 'capsule'].includes(String(g.type)))
      out.push({ code: 'FRAME_GEOMETRY', severity: 'warning', resource: r.name, path: 'frame.geometry', message: `${r.name}: geometry.type "${String(g.type)}"은(는) 이 학습용 Scene이 그리지 못합니다(box/sphere/capsule).` })
  }
  const cycle = findFrameCycle(buildFrameGraph(config))
  if (cycle) out.push({ code: 'FRAME_CYCLE', severity: 'error', resource: cycle[0], message: `Frame 순환: ${cycle.join(' → ')}` })
  return out
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.severity === 'error')
