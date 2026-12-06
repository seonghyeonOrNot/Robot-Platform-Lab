/**
 * Phase 6 도메인: Organization 관리(Members / Roles / API Keys / Billing).
 * 공식 문서(organization/rbac, api-keys) ✅: 역할 기반 접근, API 키는 org/location/machine 범위, 비밀값은 생성 시 한 번만 표시.
 * 🧪 학습용: 역할은 owner/operator/member 3종으로 단순화. 이 권한 체크(can)는 UX 가드일 뿐 보안이 아니다 —
 * 실제 서비스는 서버가 모든 요청에서 다시 검사해야 한다.
 */
export type Role = 'owner' | 'operator' | 'member'
export const ROLES: Role[] = ['owner', 'operator', 'member']

export type Action =
  | 'fleet.view' | 'machine.control' | 'config.edit' | 'data.manage' | 'fragment.edit'
  | 'org.members' | 'org.apikeys' | 'org.billing' | 'org.settings'

const MATRIX: Record<Role, Action[]> = {
  owner: ['fleet.view', 'machine.control', 'config.edit', 'data.manage', 'fragment.edit', 'org.members', 'org.apikeys', 'org.billing', 'org.settings'],
  member: ['fleet.view', 'machine.control', 'config.edit', 'data.manage', 'fragment.edit'],
  operator: ['fleet.view', 'machine.control'],
}
export const can = (role: Role, action: Action) => MATRIX[role].includes(action)
export const ACTIONS: { id: Action; label: string }[] = [
  { id: 'fleet.view', label: 'Fleet 조회' }, { id: 'machine.control', label: 'Control·Motion 실행' }, { id: 'config.edit', label: 'Configure 편집·저장' },
  { id: 'data.manage', label: 'Data·Dataset·Training' }, { id: 'fragment.edit', label: 'Fragment 편집·적용' },
  { id: 'org.members', label: '멤버 관리' }, { id: 'org.apikeys', label: 'API Key 관리' }, { id: 'org.billing', label: 'Billing' }, { id: 'org.settings', label: 'Organization 설정' },
]

/** 범위(scope): 조직 전체이거나 특정 Location/Machine. */
export type Scope = { type: 'org' } | { type: 'location'; id: string } | { type: 'machine'; id: string }
export const scopeLabel = (s: Scope, names: Record<string, string> = {}) => s.type === 'org' ? '조직 전체' : `${s.type === 'location' ? 'Location' : 'Machine'}: ${names[s.id] ?? s.id}`

export interface Member { id: string; name: string; email: string; role: Role; scope: Scope; addedAt: number }

/** 비밀값은 저장하지 않는다. 생성 직후 한 번만 보여 주고, 이후엔 prefix/last4만 남는다. */
export interface ApiKey { id: string; name: string; scope: Scope; role: Role; prefix: string; last4: string; createdAt: number; revokedAt?: number }

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function newSecret(): string {
  const bytes = new Uint8Array(24)
  globalThis.crypto.getRandomValues(bytes)
  return 'mock_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}
