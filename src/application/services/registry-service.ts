import { applyMlModel, applyModule } from '@/domain/registry/apply'
import { REGISTRY_MODULES, type RegistryKind, type RegistryModule } from '@/domain/registry/catalog'
import { compareSemver, type MlModel } from '@/domain/models/data'
import { DomainError } from '@/domain/validation/fleet'
import type { DataRepository } from '@/repositories/data-repository'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { ConfigService } from './config-service'

export interface RegistryModelItem {
  kind: 'model'
  id: string
  name: string
  publisher: string
  description: string
  versions: string[]
  versionData: Record<string, MlModel>
}
export type RegistryItem = RegistryModule | RegistryModelItem

export interface AddResult { added: string[]; moduleChange: string; version: number; partId: string }

/** Registry = 가상 모듈 카탈로그(정적) + 내가 학습한 Model(Training 결과). Add to Machine은 Configuration을 바꾸는 한 가지 경로다. */
export class RegistryService {
  constructor(private data: DataRepository, private configs: ConfigService, private fleet: FleetRepository) {}

  async items(): Promise<RegistryItem[]> {
    const byName = new Map<string, MlModel[]>()
    for (const m of await this.data.models.all()) byName.set(m.name, [...(byName.get(m.name) ?? []), m])
    const models: RegistryModelItem[] = [...byName.entries()].map(([name, list]) => {
      const sorted = list.sort((a, b) => compareSemver(b.version, a.version))
      return {
        kind: 'model', id: `model:${name}`, name, publisher: 'me (MOCK)',
        description: `${sorted[0]!.kind === 'classification' ? '분류' : '검출'} 모델 · Dataset "${sorted[0]!.datasetName}" 학습 결과(MOCK).`,
        versions: sorted.map((m) => m.version), versionData: Object.fromEntries(sorted.map((m) => [m.version, m])),
      }
    })
    return [...REGISTRY_MODULES, ...models]
  }

  async search(query: string, kind: RegistryKind | 'all'): Promise<RegistryItem[]> {
    const q = query.trim().toLowerCase()
    return (await this.items()).filter((i) => (kind === 'all' || i.kind === kind) &&
      (!q || `${i.name} ${i.description} ${i.publisher}`.toLowerCase().includes(q) || (i.kind === 'module' && i.models.some((m) => m.model.toLowerCase().includes(q)))))
  }

  /**
   * Add to Machine: 선택한 Machine의 Main Part Configuration에 모듈/서비스를 추가해 새 revision(source=registry)으로 저장한다.
   * version이 null이면 모듈은 "latest"로 기록(자동 최신).
   */
  async addToMachine(machineId: string, itemId: string, opts: { version: string | null; models?: string[] }): Promise<AddResult> {
    const machine = await this.fleet.machines.get(machineId)
    if (!machine) throw new DomainError('MACHINE_NOT_FOUND', 'Machine을 찾을 수 없습니다.')
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    if (!part) throw new DomainError('PART_NOT_FOUND', 'Part가 없습니다.')
    const item = (await this.items()).find((i) => i.id === itemId)
    if (!item) throw new DomainError('REGISTRY_NOT_FOUND', 'Registry 항목을 찾을 수 없습니다.')
    if (opts.version && !item.versions.includes(opts.version)) throw new DomainError('VERSION_NOT_FOUND', `버전 ${opts.version}이(가) 없습니다.`)

    const { config } = await this.configs.load(part.id)
    const res = item.kind === 'module'
      ? applyModule(config, item, opts.version, opts.models ?? item.models.map((m) => m.model))
      : applyMlModel(config, item.versionData[opts.version ?? item.versions[0]!]!)
    const rev = await this.configs.save(part.id, res.config, 'registry')
    return { added: res.added, moduleChange: res.moduleChange, version: rev?.version ?? 0, partId: part.id }
  }
}
