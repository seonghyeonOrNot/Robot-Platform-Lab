import { describe, expect, it } from 'vitest'
import { importMjcf, mergeImported, parseXml } from '@/domain/mjcf'
import { validateConfig, hasErrors } from '@/domain/validation/config'
import { worldPoses } from '@/domain/graphs/frame'
import type { MachineConfig } from '@/domain/models/config'

// 직접 만든 작은 MJCF(외부 파일 아님). 단위는 m, compiler angle=radian.
const XML = `<?xml version="1.0"?>
<mujoco model="mini">
  <compiler angle="radian"/>
  <!-- <body name="ghost"><joint name="ghost_j"/></body> -->
  <worldbody>
    <geom type="plane" size="1 1 0.1"/>
    <body name="base" pos="0 0 0.2">
      <freejoint name="floating_base"/>
      <site name="imu" pos="0.1 0 0.05"/>
      <body name="trunk" pos="0.01 0 0">
        <geom type="box" size="0.1 0.1 0.1"/>
        <body name="hip" pos="0 0.035 0.04" quat="0.7071068 0 0 0.7071068">
          <joint name="left hip" type="hinge" axis="0 1 0" range="-0.5235987755982988 0.5235987755982988"/>
          <body name="thigh" pos="0.07 0 0">
            <joint name="knee" type="hinge" range="-1.5707963267948966 1.5707963267948966"/>
            <site name="left_foot" pos="0 0 -0.1"/>
          </body>
        </body>
      </body>
    </body>
  </worldbody>
  <actuator><position joint="knee"/></actuator>
</mujoco>`

describe('parseXml', () => {
  it('주석 안의 태그는 무시하고 자기닫힘/중첩을 읽는다', () => {
    const r = parseXml('<a x="1"><!-- <b/> --><c/><d y=\'2\'><e/></d></a>')
    const a = r.children[0]!
    expect(a.children.map((c) => c.tag)).toEqual(['c', 'd'])
    expect(a.children[1]!.attrs.y).toBe('2')
  })
  it('태그가 맞지 않으면 오류', () => {
    expect(() => parseXml('<a><b></a>')).toThrow()
  })
})

describe('importMjcf', () => {
  const r = importMjcf(XML)
  const by = Object.fromEntries(r.components.map((c) => [c.name, c]))

  it('base · 관절 · site를 리소스로 만들고 관절 없는 body는 합친다', () => {
    expect(r.components.map((c) => c.name)).toEqual(['base', 'imu', 'left_hip', 'knee', 'left_foot'])
    expect(by.base!.api).toBe('rdk:component:base')
    expect(by.left_hip!.api).toBe('rdk:component:servo')
    expect(by.imu!.api).toBe('rdk:component:sensor')
    expect(r.stats.mergedBodies).toBe(1) // trunk
  })

  it('frame.parent는 가장 가까운 상위 리소스', () => {
    expect(by.base!.frame!.parent).toBe('world')
    expect(by.left_hip!.frame!.parent).toBe('base')
    expect(by.knee!.frame!.parent).toBe('left_hip')
    expect(by.left_foot!.frame!.parent).toBe('knee')
  })

  it('m → mm 로 바꾸고 중간 body의 좌표를 합성한다', () => {
    expect(by.base!.frame!.translation).toEqual({ x: 0, y: 0, z: 200 })
    // hip = trunk(0.01,0,0) + (0,0.035,0.04) → base 기준 (10, 35, 40)mm
    expect(by.left_hip!.frame!.translation).toEqual({ x: 10, y: 35, z: 40 })
  })

  it('월드 좌표가 MuJoCo 계산과 같다 (z축 90° 회전 후 thigh x=70mm → +y)', () => {
    const cfg: MachineConfig = { components: r.components, services: [], modules: [] }
    const w = worldPoses(cfg)
    const knee = w.get('knee')!.p
    // base(0,0,200) + hip(10,35,40) + Rz(90°)·(70,0,0) = (10, 105, 240)
    expect(knee[0]).toBeCloseTo(10, 3); expect(knee[1]).toBeCloseTo(105, 3); expect(knee[2]).toBeCloseTo(240, 3)
  })

  it('서보 범위는 0 기반으로 옮기고 원래 범위는 기록한다', () => {
    expect(by.left_hip!.attributes.min_angle_deg).toBe(0)
    expect(by.left_hip!.attributes.max_angle_deg).toBe(60)
    expect(by.left_hip!.attributes.mjcf).toMatchObject({ range_deg: [-30, 30], zero_offset_deg: -30, axis: [0, 1, 0] })
  })

  it('이름을 규칙에 맞게 고치고 경고한다 / 검증을 통과한다', () => {
    expect(r.warnings.some((w) => w.includes('left hip'))).toBe(true)
    expect(r.warnings.some((w) => w.includes('geom'))).toBe(true)
    expect(r.warnings.some((w) => w.includes('actuator'))).toBe(true)
    const issues = validateConfig({ components: r.components, services: [], modules: [] })
    expect(hasErrors(issues)).toBe(false)
  })

  it('degree 기본값과 euler를 처리한다', () => {
    const x = importMjcf(`<mujoco><worldbody><body name="b"><body name="c" euler="0 0 90" pos="1 0 0"><joint name="j" range="-90 90"/><site name="s" pos="1 0 0"/></body></body></worldbody></mujoco>`)
    const w = worldPoses({ components: x.components, services: [], modules: [] })
    expect(w.get('s')!.p[0]).toBeCloseTo(1000, 3)
    expect(w.get('s')!.p[1]).toBeCloseTo(1000, 3)
    expect(x.components.find((c) => c.name === 'j')!.attributes.max_angle_deg).toBe(180)
  })

  it('중복 이름에는 접미사를 붙인다', () => {
    const x = importMjcf(`<mujoco><worldbody><body name="a"><joint name="j"/><body name="b"><joint name="j"/></body></body></worldbody></mujoco>`)
    expect(x.components.map((c) => c.name)).toEqual(['j', 'j_2'])
  })

  it('mujoco 루트나 worldbody가 없으면 오류', () => {
    expect(() => importMjcf('<robot/>')).toThrow(/mujoco/)
    expect(() => importMjcf('<mujoco/>')).toThrow(/worldbody/)
  })
})

describe('mergeImported', () => {
  const cfg: MachineConfig = { components: [{ name: 'base', api: 'rdk:component:base', model: 'x', attributes: {} }], services: [], modules: [] }
  const imp = importMjcf(XML).components
  it('skip: 같은 이름은 건너뛴다', () => {
    const m = mergeImported(cfg, imp, 'skip')
    expect(m.skipped).toEqual(['base']); expect(m.added).toHaveLength(4)
    expect(m.config.components.find((c) => c.name === 'base')!.model).toBe('x')
  })
  it('replace: 같은 이름은 교체한다', () => {
    const m = mergeImported(cfg, imp, 'replace')
    expect(m.replaced).toEqual(['base']); expect(m.config.components.find((c) => c.name === 'base')!.model).toBe('rdk:builtin:fake')
  })
})

describe('importMjcf — 시각 형상(mesh geom)', () => {
  const XML2 = `<mujoco><compiler angle="radian"/>
    <asset><mesh file="meshes/foot.stl"/><mesh name="big" file="b.stl" scale="2 2 2"/><material name="red" rgba="1 0 0 1"/></asset>
    <worldbody><geom type="plane" size="1 1 1"/>
      <body name="b0"><freejoint name="fb"/>
        <body name="fixed" pos="0 0 0.1"><geom type="mesh" mesh="foot" pos="0.01 0 0" material="red"/>
          <body name="leg"><joint name="j1" type="hinge"/>
            <geom type="mesh" mesh="big" pos="0 0 0.05" quat="0.7071068 0 0 0.7071068"/>
            <geom type="mesh" mesh="foot" class="collision"/><geom type="box" size="1 1 1"/></body></body></body></worldbody></mujoco>`
  const r = importMjcf(XML2)
  it('geom 위치는 소속 리소스 기준(mm)으로, 합쳐진 body의 오프셋을 포함한다', () => {
    expect(r.visuals.b0).toEqual([{ file: 'foot.stl', pos: [10, 0, 100], quat: [1, 0, 0, 0], rgba: [1, 0, 0, 1] }])
    expect(r.visuals.j1).toEqual([{ file: 'b.stl', pos: [0, 0, 50], quat: [0.707107, 0, 0, 0.707107], scale: [2, 2, 2] }])
  })
  it('충돌체·mesh 아닌 geom은 건너뛰고 필요한 STL 목록을 돌려준다', () => {
    expect(r.stats.visualGeoms).toBe(2)
    expect(r.meshFiles.sort()).toEqual(['b.stl', 'foot.stl'])
    expect(r.warnings.some((w) => w.includes('worldbody 직속') || w.includes('충돌체'))).toBe(true)
  })
})
