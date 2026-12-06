import { expandFragments, type Expanded, type FragmentIssue, type FragmentRevision } from '@/domain/fragment'
import { diffConfigs, summarize } from '@/domain/config-diff'
import { MachineConfigSchema, emptyConfig, type ConfigRevision, type MachineConfig, type RevisionSource } from '@/domain/models/config'
import { DomainError } from '@/domain/validation/fleet'
import { hasErrors, validateConfig, type Issue } from '@/domain/validation/config'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { ConfigRepository } from '@/repositories/config-repository'

/** Fragment 조회 포트. ConfigService는 구현(FragmentService)을 모른다. */
export interface FragmentSnapshot { revisions: Record<string, FragmentRevision[]>; names: Record<string, string> }
export interface FragmentSource { snapshot(): Promise<FragmentSnapshot> }

const asIssue = (i: FragmentIssue): Issue => ({ code: i.code as Issue['code'], severity: i.severity, resource: i.resource, message: i.message })

export class ConfigValidationError extends DomainError {
  constructor(public issues: Issue[]) {
    super('CONFIG_INVALID', `검증 오류 ${issues.filter((i) => i.severity === 'error').length}건이 있어 저장할 수 없습니다.`)
  }
}

/** Configuration의 유일한 확정 경로. Builder/JSON/Scene/Registry는 모두 save()를 거친다. */
export class ConfigService {
  private fragments: FragmentSource | null = null
  constructor(private repo: ConfigRepository, private bus: EventBus, private now: () => number = Date.now) {}

  setFragmentSource(src: FragmentSource) { this.fragments = src }

  /** 로컬 설정 + Fragment → 실제로 실행/검증되는 effective config. */
  async expand(config: MachineConfig): Promise<Expanded> {
    const snap = (await this.fragments?.snapshot()) ?? { revisions: {}, names: {} }
    return expandFragments(config, (id) => snap.revisions[id] ?? [], (id) => snap.names[id])
  }
  /** 저장된 설정의 effective 버전. Runtime/Motion은 이것을 쓴다. */
  async loadEffective(partId: string) {
    const { config, version } = await this.load(partId)
    return { ...(await this.expand(config)), local: config, version }
  }
  /** effective 설정에 대한 전체 검증 이슈(Fragment 이슈 포함). */
  async validate(config: MachineConfig): Promise<Issue[]> {
    const ex = await this.expand(config)
    return [...ex.issues.map(asIssue), ...validateConfig(ex.config)]
  }

  async load(partId: string): Promise<{ config: MachineConfig; version: number }> {
    const s = await this.repo.configs.get(partId)
    return s ? { config: MachineConfigSchema.parse(s.config), version: s.version } : { config: emptyConfig(), version: 0 }
  }

  async revisions(partId: string): Promise<ConfigRevision[]> {
    return (await this.repo.revisions.all()).filter((r) => r.partId === partId).sort((a, b) => b.version - a.version)
  }

  /** 저장. 오류 수준 검증 이슈가 있으면 거부, 변경이 없으면 null. */
  async save(partId: string, next: MachineConfig, source: RevisionSource, by = 'me'): Promise<ConfigRevision | null> {
    const issues = await this.validate(next)
    if (hasErrors(issues)) throw new ConfigValidationError(issues)
    return this.commit(partId, MachineConfigSchema.parse(next), source, by)
  }

  /** 이전 리비전 복구. 이력은 지우지 않고 새 리비전으로 추가한다(append-only). */
  async restore(partId: string, revisionId: string, by = 'me'): Promise<ConfigRevision> {
    const rev = await this.repo.revisions.get(revisionId)
    if (!rev || rev.partId !== partId) throw new DomainError('REVISION_NOT_FOUND', '리비전을 찾을 수 없습니다.')
    const out = await this.commit(partId, structuredClone(rev.config), 'restore', by, `v${rev.version}으로 복구`)
    if (!out) throw new DomainError('NO_CHANGE', '현재 설정이 이미 이 리비전과 같습니다.')
    return out
  }

  async purge(partIds: string[]) {
    const revs = await this.repo.revisions.all()
    for (const id of partIds) {
      await this.repo.configs.delete(id)
      for (const r of revs.filter((r) => r.partId === id)) await this.repo.revisions.delete(r.id)
    }
  }

  private async commit(partId: string, next: MachineConfig, source: RevisionSource, by: string, note?: string) {
    const cur = await this.load(partId)
    if (JSON.stringify(cur.config) === JSON.stringify(next)) return null
    const version = cur.version + 1
    const rev: ConfigRevision = {
      id: newId('rev'), partId, version, config: structuredClone(next), savedAt: this.now(), savedBy: by, source,
      summary: note ?? summarize(diffConfigs(cur.config, next)),
    }
    await this.repo.revisions.put(rev)
    await this.repo.configs.put({ id: partId, config: next, version })
    this.bus.emit({ type: 'config.saved', partId, version, source })
    return rev
  }
}
