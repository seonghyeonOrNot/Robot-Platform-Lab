import { describe, expect, it } from 'vitest'
import { ConfigService, ConfigValidationError } from '@/application/services/config-service'
import { applyDraft, applyJsonText, createSession, discard, isDirty, stringify } from '@/application/config-session'
import { CATALOG } from '@/domain/models/catalog'
import { addResource, setDependsOn } from '@/domain/models/config-ops'
import { emptyConfig } from '@/domain/models/config'
import { EventBus, type AppEvent } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'

const def = (type: string) => CATALOG.find((m) => m.api === `rdk:component:${type}`)!
function setup() {
  const bus = new EventBus(); const events: AppEvent[] = []; bus.subscribe((e) => events.push(e))
  let t = 1000
  return { svc: new ConfigService(createMemoryConfigRepository(), bus, () => (t += 1000)), events }
}

describe('ConfigService', () => {
  it('starts empty at version 0 and appends revisions on save (scenario 5)', async () => {
    const { svc, events } = setup()
    expect((await svc.load('p1')).version).toBe(0)
    let c = addResource(emptyConfig(), def('board'), 'board-1')
    c = addResource(c, def('motor'), 'motor-1')
    c = setDependsOn(c, 'motor-1', ['board-1'])
    const rev = await svc.save('p1', c, 'builder')
    expect(rev!.version).toBe(1)
    expect(rev!.summary).toBe('+board-1 +motor-1')
    expect((await svc.load('p1')).config.components).toHaveLength(2)
    expect(events).toContainEqual({ type: 'config.saved', partId: 'p1', version: 1, source: 'builder' })
  })

  it('returns null when nothing changed', async () => {
    const { svc } = setup()
    const c = addResource(emptyConfig(), def('board'), 'board-1')
    await svc.save('p1', c, 'builder')
    expect(await svc.save('p1', c, 'builder')).toBeNull()
    expect(await svc.revisions('p1')).toHaveLength(1)
  })

  it('blocks saving invalid configs (scenario 6)', async () => {
    const { svc } = setup()
    let c = addResource(emptyConfig(), def('motor'), 'motor-1')
    c = setDependsOn(c, 'motor-1', ['nope'])
    await expect(svc.save('p1', c, 'builder')).rejects.toBeInstanceOf(ConfigValidationError)
    expect((await svc.load('p1')).version).toBe(0)
  })

  it('restores an old revision as a NEW revision, keeping history (scenario 15)', async () => {
    const { svc } = setup()
    const v1 = addResource(emptyConfig(), def('board'), 'board-1')
    const r1 = await svc.save('p1', v1, 'builder')
    const v2 = addResource(v1, def('motor'), 'motor-1')
    await svc.save('p1', v2, 'json')
    const r3 = await svc.restore('p1', r1!.id)
    expect(r3.version).toBe(3)
    expect(r3.source).toBe('restore')
    expect((await svc.load('p1')).config.components.map((r) => r.name)).toEqual(['board-1'])
    expect((await svc.revisions('p1')).map((r) => r.version)).toEqual([3, 2, 1])
  })

  it('keeps unknown keys (fragments etc.) through save/load', async () => {
    const { svc } = setup()
    const c = { ...emptyConfig(), note: { a: 1 } } as never
    await svc.save('p1', c, 'json')
    expect(((await svc.load('p1')).config as Record<string, unknown>).note).toEqual({ a: 1 })
    // Phase 6: 존재하지 않는 Fragment 참조는 저장 시 거부된다(effective 검증)
    await expect(svc.save('p1', { ...emptyConfig(), fragments: [{ id: 'x' }] } as never, 'json')).rejects.toThrow()
  })

  it('purges config and revisions of deleted parts', async () => {
    const { svc } = setup()
    await svc.save('p1', addResource(emptyConfig(), def('board'), 'b'), 'builder')
    await svc.purge(['p1'])
    expect((await svc.load('p1')).version).toBe(0)
    expect(await svc.revisions('p1')).toHaveLength(0)
  })
})

describe('ConfigSession: Builder ↔ JSON share one draft (scenario 4)', () => {
  it('Builder change is reflected in JSON text', () => {
    let s = createSession(emptyConfig())
    s = applyDraft(s, addResource(s.draft, def('board'), 'board-1'))
    expect(JSON.parse(s.jsonText).components[0].name).toBe('board-1')
    expect(isDirty(s)).toBe(true)
  })
  it('JSON edit is reflected in the draft that Builder renders', () => {
    let s = createSession(emptyConfig())
    const edited = stringify({ ...s.draft, components: [{ name: 'motor-9', api: 'rdk:component:motor', model: 'rdk:builtin:fake', attributes: { max_rpm: 50 } }] })
    s = applyJsonText(s, edited)
    expect(s.jsonError).toBeNull()
    expect(s.draft.components[0]!.name).toBe('motor-9')
  })
  it('invalid JSON keeps the last valid draft and reports the error', () => {
    let s = createSession(emptyConfig())
    s = applyDraft(s, addResource(s.draft, def('board'), 'board-1'))
    s = applyJsonText(s, '{ "components": [ ')
    expect(s.jsonError).toMatch(/구문 오류/)
    expect(s.draft.components).toHaveLength(1)
    expect(isDirty(s)).toBe(true)
  })
  it('schema-invalid JSON (wrong shape) is rejected without touching the draft', () => {
    const s = applyJsonText(createSession(emptyConfig()), '{"components": "nope"}')
    expect(s.jsonError).toMatch(/구조 오류/)
  })
  it('discard returns to the saved config', () => {
    let s = createSession(emptyConfig())
    s = applyDraft(s, addResource(s.draft, def('board'), 'board-1'))
    s = discard(s)
    expect(isDirty(s)).toBe(false)
    expect(s.draft.components).toHaveLength(0)
  })
})
