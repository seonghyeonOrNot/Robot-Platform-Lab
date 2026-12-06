import { describe, expect, it } from 'vitest'
import { buildFrameGraph, canReparent, descendants, findFrameCycle, localTranslationFor, worldPoses, orientationToMat, mulVec } from '@/domain/graphs/frame'
import { buildDependencyGraph } from '@/domain/graphs/dependency'
import { CATALOG } from '@/domain/models/catalog'
import { addFrame, addResource, renameResource, setFrame, setTranslation } from '@/domain/models/config-ops'
import { emptyConfig, type MachineConfig } from '@/domain/models/config'
import { validateConfig } from '@/domain/validation/config'

const def = (t: string) => CATALOG.find((m) => m.api === `rdk:component:${t}`)!
const base = (): MachineConfig => {
  let c = emptyConfig()
  for (const [t, n] of [['arm', 'arm-1'], ['camera', 'camera-1'], ['base', 'base-1']] as const) c = addResource(c, def(t), n)
  return c
}
const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6))

describe('frame graph', () => {
  it('root=world, frameless 분리', () => {
    let c = addFrame(base(), 'arm-1')
    const g = buildFrameGraph(c)
    expect(g.nodes).toEqual([{ name: 'arm-1', parent: 'world' }])
    expect(g.frameless.sort()).toEqual(['base-1', 'camera-1'])
  })

  it('월드 포즈 합성: translation + orientation', () => {
    let c = addFrame(base(), 'arm-1')
    c = setTranslation(c, 'arm-1', { x: 100, y: 0, z: 0 })
    // arm을 z축 둘레 90° 회전
    c = setFrame(c, 'arm-1', { orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 90 } } })
    c = addFrame(c, 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1', translation: { x: 10, y: 0, z: 5 } })
    const w = worldPoses(c)
    near(w.get('arm-1')!.p, [100, 0, 0])
    // 로컬 +x가 부모 회전으로 월드 +y가 된다
    near(w.get('camera-1')!.p, [100, 10, 5])
  })

  it('ov_degrees: 방향 벡터가 z축을 돌린다', () => {
    near(mulVec(orientationToMat({ type: 'ov_degrees', value: { x: 1, y: 0, z: 0, th: 0 } }), [0, 0, 1]), [1, 0, 0])
    near(orientationToMat(undefined), [1, 0, 0, 0, 1, 0, 0, 0, 1])
  })

  it('두 그래프 독립: camera.frame.parent=arm, depends_on=[] 가 유효', () => {
    let c = addFrame(base(), 'arm-1'); c = addFrame(c, 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1' })
    expect(validateConfig(c).filter((i) => i.severity === 'error')).toEqual([])
    expect(buildDependencyGraph(c).edges).toEqual([])
    expect(buildFrameGraph(c).nodes.find((n) => n.name === 'camera-1')?.parent).toBe('arm-1')
  })

  it('parent 순환·자기참조·부모 누락·부모 frame 없음 검증', () => {
    let c = addFrame(addFrame(base(), 'arm-1'), 'camera-1')
    c = setFrame(setFrame(c, 'arm-1', { parent: 'camera-1' }), 'camera-1', { parent: 'arm-1' })
    expect(findFrameCycle(buildFrameGraph(c))).not.toBeNull()
    expect(validateConfig(c).some((i) => i.code === 'FRAME_CYCLE')).toBe(true)
    expect(worldPoses(c).size).toBe(0) // 순환 노드는 포즈 계산에서 제외(무한루프 없음)

    expect(validateConfig(setFrame(addFrame(base(), 'arm-1'), 'arm-1', { parent: 'arm-1' })).some((i) => i.code === 'FRAME_SELF')).toBe(true)
    expect(validateConfig(setFrame(addFrame(base(), 'arm-1'), 'arm-1', { parent: 'ghost' })).some((i) => i.code === 'FRAME_PARENT_MISSING')).toBe(true)
    expect(validateConfig(setFrame(addFrame(base(), 'arm-1'), 'arm-1', { parent: 'camera-1' })).some((i) => i.code === 'FRAME_PARENT_FRAMELESS')).toBe(true)
  })

  it('canReparent는 후손으로의 이동을 막는다', () => {
    let c = addFrame(addFrame(base(), 'arm-1'), 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1' })
    const g = buildFrameGraph(c)
    expect(descendants(g, 'arm-1')).toEqual(['camera-1'])
    expect(canReparent(g, 'arm-1', 'camera-1')).toBe(false)
    expect(canReparent(g, 'camera-1', 'world')).toBe(true)
  })

  it('월드 좌표 → 로컬 translation 역변환', () => {
    let c = addFrame(base(), 'arm-1'); c = setFrame(c, 'arm-1', { translation: { x: 100, y: 0, z: 0 }, orientation: { type: 'ov_degrees', value: { x: 0, y: 0, z: 1, th: 90 } } })
    c = addFrame(c, 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1' })
    near(localTranslationFor(c, 'camera-1', [100, 10, 5])!, [10, 0, 5])
  })

  it('이름 변경 시 frame.parent 참조도 갱신', () => {
    let c = addFrame(addFrame(base(), 'arm-1'), 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1' })
    c = renameResource(c, 'arm-1', 'arm-9')
    expect(c.components.find((r) => r.name === 'camera-1')?.frame?.parent).toBe('arm-9')
  })

  it('런타임 override는 설정을 바꾸지 않고 자식이 따라간다', () => {
    let c = addFrame(addFrame(base(), 'arm-1'), 'camera-1'); c = setFrame(c, 'camera-1', { parent: 'arm-1', translation: { x: 0, y: 0, z: 10 } })
    const before = JSON.stringify(c)
    near(worldPoses(c, { 'arm-1': [500, 0, 0] }).get('camera-1')!.p, [500, 0, 10])
    expect(JSON.stringify(c)).toBe(before)
  })
})
