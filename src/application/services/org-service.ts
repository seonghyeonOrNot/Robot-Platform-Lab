import { EMAIL_RE, newSecret, type ApiKey, type Member, type Role, type Scope } from '@/domain/organization'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { OrgRepository } from '@/repositories/admin-repository'

/** 조직 관리. 권한 체크는 UI(UX 가드)에서 하며 이 서비스는 데이터 규칙만 지킨다(🧪 서버가 없으므로). */
export class OrgService {
  constructor(private repo: OrgRepository, private bus: EventBus, private now: () => number = Date.now) {}

  async seedIfEmpty() {
    if ((await this.repo.members.all()).length > 0) return
    const t = this.now()
    await this.repo.members.put({ id: 'mem_me', name: 'Me (Mock)', email: 'me@example.test', role: 'owner', scope: { type: 'org' }, addedAt: t })
    await this.repo.members.put({ id: 'mem_op', name: 'Operator Kim (Mock)', email: 'operator@example.test', role: 'operator', scope: { type: 'org' }, addedAt: t })
  }
  async members(): Promise<Member[]> { return (await this.repo.members.all()).sort((a, b) => a.addedAt - b.addedAt) }
  async apiKeys(): Promise<ApiKey[]> { return (await this.repo.apiKeys.all()).sort((a, b) => b.createdAt - a.createdAt) }

  async addMember(input: { name: string; email: string; role: Role; scope: Scope }): Promise<Member> {
    const email = input.email.trim().toLowerCase()
    if (!input.name.trim()) throw new DomainError('NAME_REQUIRED', '이름을 입력하세요.')
    if (!EMAIL_RE.test(email)) throw new DomainError('EMAIL_INVALID', '이메일 형식이 올바르지 않습니다.')
    if ((await this.members()).some((m) => m.email === email)) throw new DomainError('MEMBER_DUP', '이미 추가된 이메일입니다.')
    const m: Member = { id: newId('mem'), name: input.name.trim(), email, role: input.role, scope: input.scope, addedAt: this.now() }
    await this.repo.members.put(m); this.bus.emit({ type: 'org.changed' }); return m
  }

  async changeRole(id: string, role: Role): Promise<void> {
    const m = await this.repo.members.get(id)
    if (!m) throw new DomainError('MEMBER_NOT_FOUND', '멤버를 찾을 수 없습니다.')
    await this.guardLastOwner(m, role)
    await this.repo.members.put({ ...m, role }); this.bus.emit({ type: 'org.changed' })
  }

  async removeMember(id: string): Promise<void> {
    const m = await this.repo.members.get(id)
    if (!m) return
    await this.guardLastOwner(m, null)
    await this.repo.members.delete(id); this.bus.emit({ type: 'org.changed' })
  }

  /** Owner가 0명이 되면 아무도 조직을 관리할 수 없다 → 마지막 Owner는 강등/삭제 불가. */
  private async guardLastOwner(m: Member, next: Role | null) {
    if (m.role !== 'owner' || next === 'owner') return
    const owners = (await this.members()).filter((x) => x.role === 'owner')
    if (owners.length <= 1) throw new DomainError('LAST_OWNER', '마지막 Owner는 삭제하거나 역할을 낮출 수 없습니다.')
  }

  /** 비밀값은 반환값에 한 번만 담긴다(저장 안 함). */
  async createApiKey(input: { name: string; scope: Scope; role: Role }): Promise<{ key: ApiKey; secret: string }> {
    if (!input.name.trim()) throw new DomainError('NAME_REQUIRED', '키 이름을 입력하세요.')
    const secret = newSecret()
    const key: ApiKey = { id: newId('key'), name: input.name.trim(), scope: input.scope, role: input.role, prefix: secret.slice(0, 8), last4: secret.slice(-4), createdAt: this.now() }
    await this.repo.apiKeys.put(key); this.bus.emit({ type: 'org.changed' })
    return { key, secret }
  }
  async revokeApiKey(id: string): Promise<void> {
    const k = await this.repo.apiKeys.get(id)
    if (!k || k.revokedAt) return
    await this.repo.apiKeys.put({ ...k, revokedAt: this.now() }); this.bus.emit({ type: 'org.changed' })
  }
}
