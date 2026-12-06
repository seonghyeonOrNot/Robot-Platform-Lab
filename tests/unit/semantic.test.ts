import { describe, expect, it } from 'vitest'
import { addGroup, addRelation, ancestorsOf, applySuggestion, removeGroup, removeRelation, semanticsOf, subsystemTree, suggestSemantics, validateSemantics } from '@/domain/graphs/semantic'
import { removeResource, renameResource } from '@/domain/models/config-ops'
import { validateConfig } from '@/domain/validation/config'
import { importMjcf } from '@/domain/mjcf'
import type { MachineConfig, ResourceConfig } from '@/domain/models/config'

const r = (name: string, type: string, parent?: string): ResourceConfig => ({ name, api: `rdk:component:${type}`, model: 'rdk:builtin:fake', attributes: {}, ...(parent ? { frame: { parent } } : {}) })
const base = (): MachineConfig => ({ components: [r('base', 'base', 'world'), r('imu', 'sensor', 'base'), r('left_knee', 'servo', 'base'), r('right_knee', 'servo', 'base'), r('left_ankle', 'servo', 'left_knee'), r('right_ankle', 'servo', 'right_knee'), r('neck_pitch', 'servo', 'base'), r('head', 'generic', 'neck_pitch')], services: [], modules: [] })

describe('semantic 편집', () => {
  it('그룹·관계를 추가/삭제하고 비면 키를 지운다', () => {
    let c = addGroup(base(), 'left_leg')
    c = addRelation(c, { from: 'left_knee', to: 'left_leg', type: 'part_of' })
    c = addRelation(c, { from: 'left_knee', to: 'left_leg', type: 'part_of' }) // 중복 무시
    expect(semanticsOf(c).relations).toHaveLength(1)
    c = removeRelation(c, { from: 'left_knee', to: 'left_leg', type: 'part_of' })
    c = removeGroup(c, 'left_leg')
    expect('semantics' in c).toBe(false)
  })
  it('mirror_of는 방향이 달라도 같은 관계로 본다', () => {
    let c = addRelation(base(), { from: 'left_knee', to: 'right_knee', type: 'mirror_of' })
    c = addRelation(c, { from: 'right_knee', to: 'left_knee', type: 'mirror_of' })
    expect(semanticsOf(c).relations).toHaveLength(1)
  })
  it('리소스를 지우거나 이름을 바꾸면 관계가 따라간다', () => {
    let c = addRelation(addGroup(base(), 'g'), { from: 'left_knee', to: 'g', type: 'part_of' })
    expect(semanticsOf(renameResource(c, 'left_knee', 'lk')).relations[0]!.from).toBe('lk')
    c = removeResource(c, 'left_knee')
    expect(semanticsOf(c).relations).toHaveLength(0)
  })
})

describe('validateSemantics', () => {
  it('없는 노드, 자기 자신, 그룹/리소스 이름 충돌은 오류', () => {
    const c = base() as MachineConfig & { semantics?: unknown }
    c.semantics = { groups: [{ name: 'head' }], relations: [{ from: 'nope', to: 'base', type: 'part_of' }, { from: 'base', to: 'base', type: 'kind_of' }] }
    const codes = validateSemantics(c).map((i) => i.code)
    expect(codes).toEqual(expect.arrayContaining(['SEM_GROUP_NAME', 'SEM_NODE_MISSING', 'SEM_SELF']))
  })
  it('part_of 순환은 오류, 유형 불일치·잘못된 senses는 경고', () => {
    let c = addGroup(addGroup(base(), 'a'), 'b')
    c = addRelation(c, { from: 'a', to: 'b', type: 'part_of' }); c = addRelation(c, { from: 'b', to: 'a', type: 'part_of' })
    expect(validateSemantics(c).some((i) => i.code === 'SEM_PART_CYCLE' && i.severity === 'error')).toBe(true)
    let w = addRelation(base(), { from: 'left_knee', to: 'head', type: 'mirror_of' })
    w = addRelation(w, { from: 'left_knee', to: 'base', type: 'senses' })
    const ws = validateSemantics(w)
    expect(ws.map((i) => i.code).sort()).toEqual(['SEM_MIRROR_TYPE', 'SEM_SENSES_SOURCE'])
    expect(ws.every((i) => i.severity === 'warning')).toBe(true)
  })
  it('validateConfig에도 연결되어 있다', () => {
    const c = addRelation(base(), { from: 'ghost', to: 'base', type: 'part_of' })
    expect(validateConfig(c).some((i) => i.code === 'SEM_NODE_MISSING')).toBe(true)
  })
})

describe('suggestSemantics', () => {
  const s = suggestSemantics(base())
  it('좌우 다리·머리 그룹과 part_of를 제안한다 (리소스 이름과 겹치는 그룹명은 _group)', () => {
    expect(s.groups.map((g) => g.name).sort()).toEqual(['head_group', 'left_leg', 'legs', 'right_leg'])
    expect(s.relations).toContainEqual({ from: 'left_knee', to: 'left_leg', type: 'part_of' })
    expect(s.relations).toContainEqual({ from: 'left_leg', to: 'legs', type: 'part_of' })
    expect(s.relations).toContainEqual({ from: 'neck_pitch', to: 'head_group', type: 'part_of' })
  })
  it('mirror_of와 senses를 제안한다', () => {
    expect(s.relations).toContainEqual({ from: 'left_knee', to: 'right_knee', type: 'mirror_of' })
    expect(s.relations).toContainEqual({ from: 'left_leg', to: 'right_leg', type: 'mirror_of' })
    expect(s.relations).toContainEqual({ from: 'imu', to: 'base', type: 'senses' })
  })
  it('적용하면 검증을 통과하고, 이미 적용된 것은 다시 제안하지 않는다', () => {
    const c = applySuggestion(base(), s, s.relations)
    expect(validateSemantics(c).filter((i) => i.severity === 'error')).toEqual([])
    const again = suggestSemantics(c)
    expect(again.relations).toEqual([]); expect(again.groups).toEqual([])
  })
  it('선택한 관계만 적용하고 필요한 그룹만 추가한다', () => {
    const c = applySuggestion(base(), s, [{ from: 'left_knee', to: 'left_leg', type: 'part_of' }])
    expect(semanticsOf(c).groups.map((g) => g.name)).toEqual(['left_leg'])
  })
  it('하위 시스템 트리와 상위 그룹(전이)', () => {
    const c = applySuggestion(base(), s, s.relations)
    const t = subsystemTree(c)
    expect(t.roots.map((n) => n.name).sort()).toEqual(['head_group', 'legs'])
    expect(t.ungrouped).toEqual(expect.arrayContaining(['base', 'imu']))
    expect(ancestorsOf(c, 'left_knee')).toEqual(['left_leg', 'legs'])
  })
})

describe('Open Duck 구조(MJCF 가져오기 결과)', () => {
  it('다리 2·머리 그룹과 대칭 쌍이 제안된다', () => {
    const xml = `<mujoco><worldbody><body name="base"><freejoint name="fb"/><site name="imu"/>
      <body name="a"><joint name="left_hip_yaw"/><body name="b"><joint name="left_knee"/><site name="left_foot"/></body></body>
      <body name="c"><joint name="right_hip_yaw"/><body name="d"><joint name="right_knee"/><site name="right_foot"/></body></body>
      <body name="e"><joint name="neck_pitch"/><body name="f"><joint name="head_yaw"/></body></body></body></worldbody></mujoco>`
    const cfg: MachineConfig = { components: importMjcf(xml).components, services: [], modules: [] }
    const s = suggestSemantics(cfg)
    expect(s.relations).toContainEqual({ from: 'left_hip_yaw', to: 'right_hip_yaw', type: 'mirror_of' })
    expect(s.relations).toContainEqual({ from: 'right_foot', to: 'right_leg', type: 'part_of' })
    expect(s.relations).toContainEqual({ from: 'head_yaw', to: 'head', type: 'part_of' })
  })
})
