import { describe, expect, it } from 'vitest'
import { buildDependencyGraph, findCycle, layers, topoOrder } from '@/domain/graphs/dependency'
import { CATALOG, findModel } from '@/domain/models/catalog'
import { addResource, changeModel, removeResource, renameResource, setDependsOn, updateResource } from '@/domain/models/config-ops'
import { emptyConfig, type MachineConfig } from '@/domain/models/config'
import { diffConfigs, lineDiff, summarize } from '@/domain/config-diff'
import { validateConfig } from '@/domain/validation/config'

const def = (type: string) => CATALOG.find((m) => m.api === `rdk:component:${type}`)!
function sample(): MachineConfig {
  let c = emptyConfig()
  c = addResource(c, def('board'), 'board-1')
  c = addResource(c, def('motor'), 'motor-1')
  c = addResource(c, def('servo'), 'servo-1')
  c = addResource(c, def('camera'), 'camera-1')
  c = addResource(c, def('sensor'), 'sensor-1')
  return c
}
const codes = (c: MachineConfig) => validateConfig(c).map((i) => i.code)

describe('dependency graph', () => {
  it('builds edges from depends_on and from attribute references', () => {
    let c = sample()
    c = setDependsOn(c, 'servo-1', ['board-1'])
    c = updateResource(c, 'motor-1', (r) => { r.attributes.board = 'board-1' })
    const g = buildDependencyGraph(c)
    expect(g.edges).toContainEqual({ from: 'board-1', to: 'servo-1', kind: 'depends_on' })
    expect(g.edges).toContainEqual({ from: 'board-1', to: 'motor-1', kind: 'attribute', via: 'board' })
  })

  it('dedupes an explicit + attribute edge between the same nodes', () => {
    let c = sample()
    c = updateResource(c, 'motor-1', (r) => { r.attributes.board = 'board-1'; r.depends_on = ['board-1'] })
    expect(buildDependencyGraph(c).edges.filter((e) => e.to === 'motor-1')).toHaveLength(1)
  })

  it('orders prerequisites first and computes layers', () => {
    let c = setDependsOn(sample(), 'motor-1', ['board-1'])
    c = setDependsOn(c, 'servo-1', ['motor-1'])
    const g = buildDependencyGraph(c)
    const order = topoOrder(g)!
    expect(order.indexOf('board-1')).toBeLessThan(order.indexOf('motor-1'))
    expect(order.indexOf('motor-1')).toBeLessThan(order.indexOf('servo-1'))
    expect(layers(g).get('servo-1')).toBe(2)
  })

  it('detects cycles and returns null topo order', () => {
    let c = setDependsOn(sample(), 'motor-1', ['servo-1'])
    c = setDependsOn(c, 'servo-1', ['motor-1'])
    const g = buildDependencyGraph(c)
    const cyc = findCycle(g)!
    expect(cyc[0]).toBe(cyc[cyc.length - 1])
    expect(new Set(cyc)).toEqual(new Set(['motor-1', 'servo-1']))
    expect(topoOrder(g)).toBeNull()
  })

  it('ignores edges to missing nodes in algorithms (reported by validation instead)', () => {
    const c = setDependsOn(sample(), 'motor-1', ['ghost'])
    expect(findCycle(buildDependencyGraph(c))).toBeNull()
    expect(codes(c)).toContain('DEP_MISSING')
  })
})

describe('validateConfig (scenario 6)', () => {
  it('accepts a clean config', () => {
    expect(validateConfig(sample()).filter((i) => i.severity === 'error')).toEqual([])
  })
  it('flags duplicate names across components and services (machine-wide)', () => {
    let c = sample()
    c = { ...c, services: [{ name: 'motor-1', api: 'rdk:service:motion', model: 'rdk:builtin:builtin', attributes: {} }] }
    expect(codes(c)).toContain('NAME_DUP')
  })
  it('rejects reserved "builtin", empty and malformed names', () => {
    expect(codes(renameResource(sample(), 'board-1', 'builtin'))).toContain('NAME_RESERVED')
    expect(codes(renameResource(sample(), 'board-1', 'bad name!'))).toContain('NAME_FORMAT')
    expect(codes(renameResource(sample(), 'board-1', ''))).toContain('NAME_REQUIRED')
  })
  it('flags self, missing and cyclic dependencies', () => {
    expect(codes(setDependsOn(sample(), 'motor-1', ['motor-1']))).toContain('DEP_SELF')
    expect(codes(setDependsOn(sample(), 'motor-1', ['nope']))).toContain('DEP_MISSING')
    let c = setDependsOn(sample(), 'motor-1', ['servo-1'])
    c = setDependsOn(c, 'servo-1', ['motor-1'])
    expect(codes(c)).toContain('DEP_CYCLE')
  })
  it('checks attribute reference type and existence', () => {
    expect(codes(updateResource(sample(), 'motor-1', (r) => { r.attributes.board = 'camera-1' }))).toContain('DEP_TYPE')
    expect(codes(updateResource(sample(), 'motor-1', (r) => { r.attributes.board = 'zzz' }))).toContain('DEP_MISSING')
  })
  it('validates attributes with the generated Zod schema', () => {
    expect(codes(updateResource(sample(), 'motor-1', (r) => { r.attributes.max_rpm = 'fast' }))).toContain('ATTR_INVALID')
    expect(codes(updateResource(sample(), 'motor-1', (r) => { delete r.attributes.max_rpm }))).toContain('ATTR_INVALID')
    expect(codes(updateResource(sample(), 'camera-1', (r) => { r.attributes.width = 1 }))).toContain('ATTR_INVALID')
  })
  it('only warns on models missing from the catalog', () => {
    const c = updateResource(sample(), 'board-1', (r) => { r.model = 'acme:boards:x1' })
    const i = validateConfig(c).find((x) => x.code === 'MODEL_UNKNOWN')!
    expect(i.severity).toBe('warning')
  })
})

describe('config ops', () => {
  it('rename rewrites depends_on and attribute references', () => {
    let c = updateResource(sample(), 'motor-1', (r) => { r.attributes.board = 'board-1' })
    c = setDependsOn(c, 'servo-1', ['board-1'])
    c = renameResource(c, 'board-1', 'main-board')
    expect(c.components.find((r) => r.name === 'motor-1')!.attributes.board).toBe('main-board')
    expect(c.components.find((r) => r.name === 'servo-1')!.depends_on).toEqual(['main-board'])
    expect(validateConfig(c).filter((i) => i.severity === 'error')).toEqual([])
  })
  it('remove leaves dangling references that validation reports', () => {
    const c = removeResource(setDependsOn(sample(), 'motor-1', ['board-1']), 'board-1')
    expect(codes(c)).toContain('DEP_MISSING')
  })
  it('is immutable', () => {
    const c = sample(); const snap = JSON.stringify(c)
    addResource(c, def('arm'), 'arm-1'); setDependsOn(c, 'motor-1', ['board-1']); removeResource(c, 'motor-1')
    expect(JSON.stringify(c)).toBe(snap)
  })
  it('changeModel resets attributes to the new model defaults', () => {
    const c = changeModel(sample(), 'motor-1', 'rdk:builtin:fake')
    expect(findModel('rdk:component:motor', 'rdk:builtin:fake')).toBeTruthy()
    expect(c.components.find((r) => r.name === 'motor-1')!.attributes.max_rpm).toBe(100)
  })
})

describe('diff', () => {
  it('summarizes resource-level changes', () => {
    const a = sample()
    const b = setDependsOn(removeResource(addResource(a, def('arm'), 'arm-1'), 'sensor-1'), 'motor-1', ['board-1'])
    expect(summarize(diffConfigs(a, b))).toBe('+arm-1 -sensor-1 ~motor-1')
  })
  it('produces a line diff', () => {
    const d = lineDiff('a\nb\nc', 'a\nx\nc')
    expect(d.map((l) => l.type)).toEqual(['same', 'del', 'add', 'same'])
  })
})
