import { MachineConfigSchema, type MachineConfig } from '@/domain/models/config'
import { pickRevision, refsOf, type Fragment, type FragmentRef, type FragmentRevision } from '@/domain/fragment'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { FragmentRepository } from '@/repositories/admin-repository'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { ConfigService, FragmentSnapshot, FragmentSource } from './config-service'

export interface FragmentUsage { partId: string; machineId: string; machineName: string; ref: FragmentRef; resolvesTo: number | null }

const NAME_RE = /^[A-Za-z0-9_-]+$/

/**
 * Fragment CRUD + 머신 적용. 적용은 "머신 설정의 fragments[] 참조 추가"이며 ConfigService.save(source='fragment')를 거친다.
 * Fragment 새 revision이 생기면 참조 중인 머신(최신 따라가기/태그가 옮겨간 경우)만 'fragment.changed'로 알린다.
 */
export class FragmentService implements FragmentSource {
  constructor(private repo: FragmentRepository, private configs: ConfigService, private fleet: FleetRepository, private bus: EventBus, private now: () => number = Date.now) {}

  async snapshot(): Promise<FragmentSnapshot> {
    const [frags, revs] = await Promise.all([this.repo.fragments.all(), this.repo.revisions.all()])
    const revisions: FragmentSnapshot['revisions'] = {}
    for (const r of revs) (revisions[r.fragmentId] ??= []).push(r)
    return { revisions, names: Object.fromEntries(frags.map((f) => [f.id, f.name])) }
  }
  list() { return this.repo.fragments.all().then((l) => l.sort((a, b) => a.name.localeCompare(b.name))) }
  async revisions(id: string) { return (await this.repo.revisions.all()).filter((r) => r.fragmentId === id).sort((a, b) => b.version - a.version) }

  async create(input: { name: string; description?: string; config?: MachineConfig; variables?: Record<string, unknown> }): Promise<Fragment> {
    const name = input.name.trim()
    if (!NAME_RE.test(name)) throw new DomainError('FRAGMENT_NAME', 'Fragment 이름은 영문, 숫자, -, _ 만 사용할 수 있습니다.')
    if ((await this.list()).some((f) => f.name === name)) throw new DomainError('FRAGMENT_DUP', `이미 "${name}" Fragment가 있습니다.`)
    const t = this.now()
    const f: Fragment = { id: newId('frag'), name, description: input.description ?? '', config: MachineConfigSchema.parse(input.config ?? {}), variables: input.variables ?? {}, version: 1, createdAt: t, updatedAt: t }
    await this.repo.fragments.put(f)
    await this.repo.revisions.put(this.rev(f))
    this.bus.emit({ type: 'org.changed' })
    return f
  }

  /** 새 revision 저장. 변경 없으면 null. 영향받는 머신에는 reconfigure가 전파된다. */
  async saveVersion(id: string, next: { config: MachineConfig; variables: Record<string, unknown>; description?: string }, tag?: string): Promise<FragmentRevision | null> {
    const f = await this.repo.fragments.get(id)
    if (!f) throw new DomainError('FRAGMENT_NOT_FOUND', 'Fragment를 찾을 수 없습니다.')
    const config = MachineConfigSchema.parse(next.config)
    const same = JSON.stringify(f.config) === JSON.stringify(config) && JSON.stringify(f.variables) === JSON.stringify(next.variables)
    if (same && !tag) return null
    const before = await this.usage(id)
    let rev: FragmentRevision
    if (same) { rev = (await this.revisions(id))[0]!; rev = { ...rev, tag } }
    else {
      const upd: Fragment = { ...f, config, variables: next.variables, description: next.description ?? f.description, version: f.version + 1, updatedAt: this.now() }
      await this.repo.fragments.put(upd); rev = this.rev(upd, tag)
    }
    await this.repo.revisions.put(rev)
    if (tag) await this.untagOthers(id, tag, rev.id)
    await this.notify(id, before)
    return rev
  }

  /** 기존 revision에 태그 지정/해제. 같은 태그는 한 revision만 가진다(태그가 "옮겨간다"). */
  async setTag(id: string, version: number, tag: string | null): Promise<void> {
    if (tag !== null && !/^[A-Za-z][\w.-]*$/.test(tag)) throw new DomainError('TAG_INVALID', '태그는 영문으로 시작하고 영문/숫자/./-/_ 만 사용할 수 있습니다(숫자만은 버전과 헷갈려 불가).')
    const before = await this.usage(id)
    const revs = await this.revisions(id)
    const r = revs.find((x) => x.version === version)
    if (!r) throw new DomainError('REVISION_NOT_FOUND', '해당 버전이 없습니다.')
    await this.repo.revisions.put({ ...r, tag: tag ?? undefined })
    if (tag) await this.untagOthers(id, tag, r.id)
    await this.notify(id, before)
  }

  /** 사용 중인 Fragment는 삭제할 수 없다(참조가 깨지므로). */
  async delete(id: string): Promise<void> {
    const used = await this.usage(id)
    if (used.length > 0) throw new DomainError('FRAGMENT_IN_USE', `${used.map((u) => u.machineName).join(', ')}에서 사용 중이라 삭제할 수 없습니다. 먼저 해당 머신에서 제거하세요.`)
    for (const r of await this.revisions(id)) await this.repo.revisions.delete(r.id)
    await this.repo.fragments.delete(id)
    this.bus.emit({ type: 'org.changed' })
  }

  /** 이 Fragment를 참조하는 머신(Part) 목록. resolvesTo = 지금 참조가 가리키는 revision. */
  async usage(id: string): Promise<FragmentUsage[]> {
    const [parts, machines, revs] = await Promise.all([this.fleet.parts.all(), this.fleet.machines.all(), this.revisions(id)])
    const out: FragmentUsage[] = []
    for (const p of parts.filter((x) => x.isMain)) {
      const { config } = await this.configs.load(p.id)
      const ref = refsOf(config).find((r) => r.id === id)
      if (ref) out.push({ partId: p.id, machineId: p.machineId, machineName: machines.find((m) => m.id === p.machineId)?.name ?? p.machineId, ref, resolvesTo: pickRevision(revs, ref.version)?.version ?? null })
    }
    return out
  }

  /** 머신에 Fragment 적용(참조 추가 또는 갱신). 저장 = 새 Configuration revision(source='fragment'). */
  async apply(machineId: string, fragmentId: string, opts: { version?: string; variables?: Record<string, unknown> }) {
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    if (!part) throw new DomainError('PART_NOT_FOUND', 'Part가 없습니다.')
    const f = await this.repo.fragments.get(fragmentId)
    if (!f) throw new DomainError('FRAGMENT_NOT_FOUND', 'Fragment를 찾을 수 없습니다.')
    const { config } = await this.configs.load(part.id)
    const ref: FragmentRef = { id: fragmentId, ...(opts.version && opts.version !== 'latest' ? { version: opts.version } : {}), ...(opts.variables && Object.keys(opts.variables).length ? { variables: opts.variables } : {}) }
    const next = { ...config, fragments: [...refsOf(config).filter((r) => r.id !== fragmentId), ref] } as MachineConfig
    return this.configs.save(part.id, next, 'fragment')
  }

  async detach(machineId: string, fragmentId: string) {
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    if (!part) throw new DomainError('PART_NOT_FOUND', 'Part가 없습니다.')
    const { config } = await this.configs.load(part.id)
    const rest = refsOf(config).filter((r) => r.id !== fragmentId)
    const next = { ...config, fragments: rest } as MachineConfig
    if (rest.length === 0) delete (next as Record<string, unknown>).fragments
    return this.configs.save(part.id, next, 'fragment')
  }

  private rev(f: Fragment, tag?: string): FragmentRevision {
    return { id: newId('frev'), fragmentId: f.id, version: f.version, config: structuredClone(f.config), variables: structuredClone(f.variables), tag, savedAt: this.now() }
  }
  private async untagOthers(id: string, tag: string, keep: string) {
    for (const r of await this.revisions(id)) if (r.tag === tag && r.id !== keep) await this.repo.revisions.put({ ...r, tag: undefined })
  }
  /** 변경 전/후 resolvesTo가 달라진 머신만 알린다. */
  private async notify(id: string, before: FragmentUsage[]) {
    const after = await this.usage(id)
    const changed = after.filter((a) => before.find((b) => b.partId === a.partId)?.resolvesTo !== a.resolvesTo)
    this.bus.emit({ type: 'org.changed' })
    if (changed.length) this.bus.emit({ type: 'fragment.changed', fragmentId: id, partIds: changed.map((c) => c.partId) })
  }
}
