import { describe, expect, it } from 'vitest'
import { expandFragments, pickRevision, substitute, type FragmentRevision } from '@/domain/fragment'
import type { MachineConfig } from '@/domain/models/config'
import { FragmentService } from '@/application/services/fragment-service'
import { ConfigService } from '@/application/services/config-service'
import { EventBus, type AppEvent } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'
import { createMemoryFragmentRepository } from '@/repositories/admin-repository'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { OrgService } from '@/application/services/org-service'
import { createMemoryOrgRepository } from '@/repositories/admin-repository'
import { can } from '@/domain/organization'

const motor = (name: string, pin = '${pin}'): MachineConfig['components'][number] => ({ name, api: 'rdk:component:motor', model: 'fake', attributes: { pin } })
const rev = (version: number, config: Partial<MachineConfig>, extra: Partial<FragmentRevision> = {}): FragmentRevision =>
  ({ id: `r${version}`, fragmentId: 'f1', version, config: { components: [], services: [], modules: [], ...config }, variables: { pin: 3 }, savedAt: 0, ...extra })
const local = (extra: object = {}): MachineConfig => ({ components: [], services: [], modules: [], ...extra } as MachineConfig)

describe('substitute', () => {
  it('값 전체가 변수면 타입을 유지하고, 문자열 안에서는 치환한다', () => {
    const miss = new Set<string>()
    expect(substitute({ a: '$pin', b: 'x-${id}-y', c: ['$pin'] }, { pin: 7, id: 'z' }, miss)).toEqual({ a: 7, b: 'x-z-y', c: [7] })
    expect(miss.size).toBe(0)
  })
  it('없는 변수는 missing에 기록한다', () => {
    const miss = new Set<string>()
    substitute({ a: '$nope' }, {}, miss)
    expect([...miss]).toEqual(['nope'])
  })
})

describe('pickRevision', () => {
  const revs = [rev(1, {}), rev(2, {}, { tag: 'stable' }), rev(3, {})]
  it('생략=최신, 숫자=고정, 그 외=태그', () => {
    expect(pickRevision(revs)?.version).toBe(3)
    expect(pickRevision(revs, '1')?.version).toBe(1)
    expect(pickRevision(revs, 'stable')?.version).toBe(2)
    expect(pickRevision(revs, 'nope')).toBeUndefined()
  })
})

describe('expandFragments', () => {
  const revs = [rev(1, { components: [motor('m1')] })]
  const run = (cfg: MachineConfig, r = revs) => expandFragments(cfg, (id) => (id === 'f1' ? r : []), (id) => (id === 'f1' ? 'base' : undefined))
  it('Fragment 리소스를 합치고 변수·출처를 기록한다', () => {
    const ex = run(local({ fragments: [{ id: 'f1', variables: { pin: 9 } }] }))
    expect(ex.config.components[0]?.attributes).toEqual({ pin: 9 })
    expect(ex.provenance.m1).toMatchObject({ fragmentName: 'base', version: 1 })
    expect(ex.issues).toEqual([])
  })
  it('Fragment 기본값을 쓰고, 값이 없으면 오류', () => {
    expect(run(local({ fragments: [{ id: 'f1' }] })).config.components[0]?.attributes).toEqual({ pin: 3 })
    const noDefault = [{ ...rev(1, { components: [motor('m1', '$gone')] }), variables: {} }]
    expect(run(local({ fragments: [{ id: 'f1' }] }), noDefault).issues.map((i) => i.code)).toEqual(['FRAGMENT_VAR_MISSING'])
  })
  it('이름 충돌·없는 Fragment·없는 버전은 오류', () => {
    expect(run(local({ components: [motor('m1', '1')], fragments: [{ id: 'f1' }] })).issues[0]?.code).toBe('FRAGMENT_NAME_CONFLICT')
    expect(run(local({ fragments: [{ id: 'zzz' }] })).issues[0]?.code).toBe('FRAGMENT_MISSING')
    expect(run(local({ fragments: [{ id: 'f1', version: '9' }] })).issues[0]?.code).toBe('FRAGMENT_VERSION_MISSING')
  })
})

describe('FragmentService', () => {
  async function setup() {
    const bus = new EventBus(); const events: AppEvent[] = []; bus.subscribe((e) => events.push(e))
    const fleet = createMemoryFleetRepository()
    await fleet.machines.put({ id: 'm', orgId: 'o', locationId: 'l', name: 'robot', status: 'online', createdAt: 0 })
    await fleet.parts.put({ id: 'p', machineId: 'm', name: 'main', isMain: true, lastSeen: null })
    const configs = new ConfigService(createMemoryConfigRepository(), bus)
    const svc = new FragmentService(createMemoryFragmentRepository(), configs, fleet, bus)
    configs.setFragmentSource(svc)
    return { svc, configs, events }
  }
  const cfg = (pinTpl = '$pin'): MachineConfig => local({ components: [motor('fm', pinTpl)] })

  it('apply는 새 Configuration revision(source=fragment)을 만들고 effective에 반영된다', async () => {
    const { svc, configs } = await setup()
    const f = await svc.create({ name: 'base', config: cfg(), variables: { pin: 1 } })
    const r = await svc.apply('m', f.id, { variables: { pin: 5 } })
    expect(r?.source).toBe('fragment')
    const eff = await configs.loadEffective('p')
    expect(eff.config.components.map((c) => c.name)).toEqual(['fm'])
    expect(eff.config.components[0]?.attributes).toEqual({ pin: 5 })
    expect(eff.local.components).toEqual([]) // 로컬 설정에는 복사되지 않는다(참조만)
  })

  it('최신 따라가기는 새 버전이 전파되고, 고정/태그는 전파되지 않는다', async () => {
    const { svc, events } = await setup()
    const f = await svc.create({ name: 'base', config: cfg(), variables: { pin: 1 } })
    await svc.apply('m', f.id, {})
    await svc.saveVersion(f.id, { config: cfg(), variables: { pin: 2 } })
    expect(events.filter((e) => e.type === 'fragment.changed')).toHaveLength(1)
    await svc.setTag(f.id, 2, 'stable'); events.length = 0
    await svc.apply('m', f.id, { version: 'stable' })
    events.length = 0
    await svc.saveVersion(f.id, { config: cfg(), variables: { pin: 3 } }) // v3: stable은 그대로 v2
    expect(events.filter((e) => e.type === 'fragment.changed')).toHaveLength(0)
    await svc.setTag(f.id, 3, 'stable') // 태그가 v3로 옮겨감 → 전파
    expect(events.filter((e) => e.type === 'fragment.changed')).toHaveLength(1)
  })

  it('저장은 effective 검증 오류(이름 충돌)를 거부하고, 사용 중인 Fragment는 삭제할 수 없다', async () => {
    const { svc, configs } = await setup()
    const f = await svc.create({ name: 'base', config: cfg(), variables: { pin: 1 } })
    await svc.apply('m', f.id, {})
    const cur = (await configs.load('p')).config
    await expect(configs.save('p', { ...cur, components: [motor('fm', '1')] }, 'builder')).rejects.toThrow()
    await expect(svc.delete(f.id)).rejects.toThrow(/사용 중/)
    await svc.detach('m', f.id)
    await svc.delete(f.id)
    expect(await svc.list()).toEqual([])
  })
})

describe('Organization', () => {
  it('Operator는 Control만, Billing은 Owner만', () => {
    expect(can('operator', 'machine.control')).toBe(true)
    expect(can('operator', 'config.edit')).toBe(false)
    expect(can('member', 'org.billing')).toBe(false)
    expect(can('owner', 'org.billing')).toBe(true)
  })
  it('마지막 Owner 보호, API Key 비밀값은 생성 시 한 번만 반환', async () => {
    const svc = new OrgService(createMemoryOrgRepository(), new EventBus())
    await svc.seedIfEmpty()
    await expect(svc.removeMember('mem_me')).rejects.toThrow(/마지막 Owner/)
    await expect(svc.changeRole('mem_me', 'member')).rejects.toThrow(/마지막 Owner/)
    await expect(svc.addMember({ name: 'x', email: 'bad', role: 'member', scope: { type: 'org' } })).rejects.toThrow(/이메일/)
    const { key, secret } = await svc.createApiKey({ name: 'ci', scope: { type: 'org' }, role: 'member' })
    expect(secret.startsWith('mock_')).toBe(true)
    const stored = JSON.stringify(await svc.apiKeys())
    expect(stored).not.toContain(secret)
    expect(key.last4).toBe(secret.slice(-4))
    await svc.revokeApiKey(key.id)
    expect((await svc.apiKeys())[0]?.revokedAt).toBeTypeOf('number')
  })
})
