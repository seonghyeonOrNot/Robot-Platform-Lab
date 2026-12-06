import type { MachineConfig, ModuleConfig } from '../models/config'
import { apiFor } from '../models/config'
import { suggestName } from '../models/config-ops'
import type { MlModel } from '../models/data'
import type { RegistryModule } from './catalog'

/** Add to Machine의 순수 부분: Configuration을 어떻게 바꿀지만 계산한다(저장은 ConfigService). */
export interface ApplyResult { config: MachineConfig; added: string[]; moduleChange: 'added' | 'updated' | 'unchanged' }

const typeFromApi = (api: string) => api.split(':')[2] ?? 'generic'

/** `version`이 null이면 "최신 따라가기"(공식: 버전을 고정하지 않으면 최신 사용 ✅). */
export function applyModule(config: MachineConfig, mod: RegistryModule, version: string | null, modelKeys: string[]): ApplyResult {
  const next = structuredClone(config)
  const want = version ?? 'latest'
  const entry: ModuleConfig = { type: 'registry', name: mod.name, module_id: mod.moduleId, version: want }
  const cur = next.modules.find((m) => m.module_id === mod.moduleId)
  let moduleChange: ApplyResult['moduleChange'] = 'unchanged'
  if (!cur) { next.modules.push(entry); moduleChange = 'added' }
  else if (cur.version !== want) { cur.version = want; moduleChange = 'updated' }

  const added: string[] = []
  for (const key of modelKeys) {
    const m = mod.models.find((x) => x.model === key)
    if (!m) continue
    const name = suggestName(next, typeFromApi(m.api))
    const r = { name, api: m.api, model: m.model, attributes: {} as Record<string, unknown> }
    if (m.api.startsWith('rdk:service:')) next.services.push(r); else next.components.push(r)
    added.push(name)
  }
  return { config: next, added, moduleChange }
}

/** 학습된 ML Model → mlmodel 서비스 하나(🧪 학습용 표현: Viam의 실제 mlmodel/vision 서비스 속성과 같다고 주장하지 않음). */
export function applyMlModel(config: MachineConfig, model: MlModel): ApplyResult {
  const next = structuredClone(config)
  const name = suggestName(next, 'mlmodel')
  next.services.push({ name, api: apiFor('service', 'mlmodel'), model: 'mock:tflite', attributes: { model_id: `me:${model.name}`, model_version: model.version } })
  return { config: next, added: [name], moduleChange: 'unchanged' }
}
