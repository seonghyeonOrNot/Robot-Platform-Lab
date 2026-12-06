/**
 * MJCF(MuJoCo XML) → Machine 설정 변환. 순수 함수(React/IO 없음, DOMParser도 쓰지 않는 작은 파서).
 *
 * 🧪 학습용 매핑 규칙(Viam 공식 기능이 아님):
 *  - 관절(hinge/slide/ball)이 있는 body → 컴포넌트 1개(hinge=servo, 그 외=generic). 이름은 관절 이름.
 *  - 최상위 body(worldbody 직속) → `base` 컴포넌트. 관절 없는 중간 body는 리소스로 만들지 않고 좌표만 합성해 아래로 넘긴다.
 *  - 이름 있는 site → 컴포넌트(imu는 sensor, 나머지 generic). inertial/actuator/충돌체는 가져오지 않는다.
 *  - mesh geom(시각용)은 설정이 아니라 `visuals`로 따로 반환한다(리소스 frame 기준 위치·회전·색·스케일). STL 본문은 Asset 저장소에 둔다.
 *  - 각 리소스의 frame.parent는 "가장 가까운 상위 리소스". 단위 변환: m → mm, 회전은 quaternion(w,x,y,z).
 *  - 서보 각도: 앱의 servo는 0 이상만 허용하므로 min=0, max=(hi-lo)°로 옮기고 원래 범위는 attributes.mjcf에 기록한다.
 * 위치 합성 규칙은 MuJoCo와 같다: world = parent ∘ local.
 */
import { apiFor, type MachineConfig, type ResourceConfig } from './models/config'

// ───────── 최소 XML 파서 ─────────
interface XNode { tag: string; attrs: Record<string, string>; children: XNode[] }

const TAG_RE = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g
const ATTR_RE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

export function parseXml(text: string): XNode {
  const src = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '')
  const root: XNode = { tag: '#root', attrs: {}, children: [] }
  const stack: XNode[] = [root]
  for (const m of src.matchAll(TAG_RE)) {
    const [, close, tag, rawAttrs, selfClose] = m
    if (close) {
      if (stack.length > 1 && stack[stack.length - 1]!.tag === tag) stack.pop()
      else throw new Error(`XML 닫는 태그가 맞지 않습니다: </${tag}>`)
      continue
    }
    const attrs: Record<string, string> = {}
    for (const a of (rawAttrs ?? '').matchAll(ATTR_RE)) attrs[a[1]!] = a[2] ?? a[3] ?? ''
    const node: XNode = { tag: tag!, attrs, children: [] }
    stack[stack.length - 1]!.children.push(node)
    if (!selfClose) stack.push(node)
  }
  if (stack.length !== 1) throw new Error(`XML이 끝나지 않은 태그가 있습니다: <${stack[stack.length - 1]!.tag}>`)
  return root
}

// ───────── 쿼터니언/벡터 ─────────
type V3 = [number, number, number]
type Q = [number, number, number, number] // w, x, y, z
const QI: Q = [1, 0, 0, 0]

const qmul = (a: Q, b: Q): Q => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
]
const qnorm = (q: Q): Q => { const n = Math.hypot(...q); return n < 1e-12 ? [...QI] as Q : [q[0] / n, q[1] / n, q[2] / n, q[3] / n] }
const qrot = (q: Q, v: V3): V3 => {
  const [w, x, y, z] = q
  // v' = v + 2w(u×v) + 2u×(u×v), u=(x,y,z)
  const t: V3 = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]
}
const axisQ = (axis: V3, th: number): Q => {
  const n = Math.hypot(...axis) || 1, s = Math.sin(th / 2) / n
  return [Math.cos(th / 2), axis[0] * s, axis[1] * s, axis[2] * s]
}

interface P { p: V3; q: Q }
const compose = (a: P, b: P): P => {
  const d = qrot(a.q, b.p)
  return { p: [a.p[0] + d[0], a.p[1] + d[1], a.p[2] + d[2]], q: qnorm(qmul(a.q, b.q)) }
}
const IDENT: P = { p: [0, 0, 0], q: [...QI] as Q }

const nums = (s: string | undefined, n: number): number[] | null => {
  if (s === undefined) return null
  const a = s.trim().split(/\s+/).map(Number)
  return a.length >= n && a.slice(0, n).every(Number.isFinite) ? a.slice(0, n) : null
}

// ───────── 변환 ─────────
export interface MjcfImportOptions {
  /** 리소스 api의 model. 기본 'rdk:builtin:fake'(앱의 Mock Runtime이 지원). */
  model?: string
}
/** 시각용 형상 1개. 위치 mm, 회전 쿼터니언(w,x,y,z). 리소스(frame) 기준. mesh 좌표 단위는 m이라고 가정한다(렌더러가 ×1000). */
export interface Visual { file: string; pos: V3; quat: Q; rgba?: [number, number, number, number]; scale?: V3 }
export interface MjcfImportResult {
  modelName: string
  components: ResourceConfig[]
  /** 리소스 이름 → 그 리소스에 붙는 시각 형상들 */
  visuals: Record<string, Visual[]>
  /** visuals가 참조하는 STL 파일 이름(중복 제거) */
  meshFiles: string[]
  warnings: string[]
  stats: { bodies: number; joints: number; sites: number; skippedGeoms: number; visualGeoms: number; mergedBodies: number }
}

const NAME_RE = /^[A-Za-z0-9_-]+$/
const round = (n: number, d: number) => { const k = 10 ** d, r = Math.round(n * k) / k; return Object.is(r, -0) ? 0 : r }
const deg = (rad: number) => (rad * 180) / Math.PI

export function importMjcf(xml: string, opts: MjcfImportOptions = {}): MjcfImportResult {
  const model = opts.model ?? 'rdk:builtin:fake'
  const doc = parseXml(xml)
  const mujoco = doc.children.find((c) => c.tag === 'mujoco')
  if (!mujoco) throw new Error('<mujoco> 루트 요소가 없습니다. MJCF 파일이 맞는지 확인하세요.')
  const world = mujoco.children.find((c) => c.tag === 'worldbody')
  if (!world) throw new Error('<worldbody>가 없습니다.')

  const warnings: string[] = []
  const compiler = mujoco.children.find((c) => c.tag === 'compiler')
  const angleUnit = compiler?.attrs.angle === 'degree' || compiler?.attrs.angle === undefined ? 'degree' : 'radian'
  const toRad = (v: number) => (angleUnit === 'degree' ? (v * Math.PI) / 180 : v)
  if (compiler?.attrs.eulerseq && compiler.attrs.eulerseq !== 'xyz') warnings.push(`compiler eulerseq="${compiler.attrs.eulerseq}"는 지원하지 않아 euler 회전은 xyz로 계산했습니다.`)
  if (mujoco.children.some((c) => c.tag === 'include')) warnings.push('<include> 파일은 읽지 않았습니다. 포함된 파일의 body/joint는 빠집니다.')

  const out: ResourceConfig[] = []
  const used = new Set<string>(['builtin'])
  const stats = { bodies: 0, joints: 0, sites: 0, skippedGeoms: 0, visualGeoms: 0, mergedBodies: 0 }
  const visuals: Record<string, Visual[]> = {}

  // asset: mesh 이름 → 파일, material 이름 → rgba
  const meshes = new Map<string, { file: string; scale?: V3 }>()
  const materials = new Map<string, [number, number, number, number]>()
  for (const a of mujoco.children.filter((c) => c.tag === 'asset')) for (const c of a.children) {
    if (c.tag === 'mesh' && c.attrs.file) {
      const file = c.attrs.file.split('/').pop()!
      const nm = c.attrs.name ?? file.replace(/\.[^.]+$/, '')
      const sc = nums(c.attrs.scale, 3)
      meshes.set(nm, { file, ...(sc ? { scale: sc as V3 } : {}) })
    } else if (c.tag === 'material' && c.attrs.name) {
      const rgba = nums(c.attrs.rgba, 4); if (rgba) materials.set(c.attrs.name, rgba as [number, number, number, number])
    }
  }

  const uniqueName = (raw: string, fallback: string): string => {
    let base = (raw || fallback).replace(/[^A-Za-z0-9_-]/g, '_') || fallback
    if (base !== raw && raw) warnings.push(`이름 "${raw}"을(를) "${base}"(으)로 바꿨습니다(허용 문자: 영문·숫자·-·_).`)
    let name = base, i = 2
    while (used.has(name)) name = `${base}_${i++}`
    if (name !== base) warnings.push(`이름 "${base}"이(가) 중복되어 "${name}"(으)로 바꿨습니다.`)
    used.add(name)
    return name
  }

  const poseOf = (n: XNode): P => {
    const pos = nums(n.attrs.pos, 3)
    let q: Q = [...QI] as Q
    const quat = nums(n.attrs.quat, 4)
    const aa = nums(n.attrs.axisangle, 4)
    const eu = nums(n.attrs.euler, 3)
    if (quat) q = qnorm(quat as Q)
    else if (aa) q = axisQ([aa[0]!, aa[1]!, aa[2]!], toRad(aa[3]!))
    else if (eu) q = qnorm(qmul(qmul(axisQ([1, 0, 0], toRad(eu[0]!)), axisQ([0, 1, 0], toRad(eu[1]!))), axisQ([0, 0, 1], toRad(eu[2]!))))
    else if (n.attrs.xyaxes || n.attrs.zaxis) warnings.push(`"${n.attrs.name ?? n.tag}": xyaxes/zaxis 방향은 지원하지 않아 무시했습니다.`)
    return { p: (pos ?? [0, 0, 0]) as V3, q }
  }

  const frameOf = (parent: string, pose: P) => ({
    parent,
    translation: { x: round(pose.p[0] * 1000, 3), y: round(pose.p[1] * 1000, 3), z: round(pose.p[2] * 1000, 3) },
    orientation: { type: 'quaternion', value: { w: round(pose.q[0], 6), x: round(pose.q[1], 6), y: round(pose.q[2], 6), z: round(pose.q[3], 6) } },
  })

  const addGeom = (g: XNode, owner: string, at: P) => {
    const isCollision = g.attrs.class === 'collision' || g.attrs.group === '3'
    const m = g.attrs.mesh ? meshes.get(g.attrs.mesh) : undefined
    if (g.attrs.type !== 'mesh' && !g.attrs.mesh || isCollision || !m) { stats.skippedGeoms++; return }
    const pose = compose(at, poseOf(g))
    const rgba = nums(g.attrs.rgba, 4) ?? (g.attrs.material ? materials.get(g.attrs.material) : undefined)
    const v: Visual = {
      file: m.file,
      pos: [round(pose.p[0] * 1000, 3), round(pose.p[1] * 1000, 3), round(pose.p[2] * 1000, 3)],
      quat: [round(pose.q[0], 6), round(pose.q[1], 6), round(pose.q[2], 6), round(pose.q[3], 6)],
      ...(rgba ? { rgba: rgba as [number, number, number, number] } : {}),
      ...(m.scale ? { scale: m.scale } : {}),
    }
    ;(visuals[owner] ??= []).push(v); stats.visualGeoms++
  }

  const walk = (body: XNode, parent: string, acc: P, isRoot: boolean) => {
    stats.bodies++
    const here = compose(acc, poseOf(body))
    const joint = body.children.find((c) => c.tag === 'joint')
    const free = body.children.find((c) => c.tag === 'freejoint')
    let curParent = parent, curPose = here

    if (joint) {
      stats.joints++
      const type = joint.attrs.type ?? 'hinge'
      const axis = (nums(joint.attrs.axis, 3) ?? [0, 0, 1]) as V3
      if (joint.attrs.pos && nums(joint.attrs.pos, 3)?.some((v) => v !== 0)) warnings.push(`관절 "${joint.attrs.name}": pos 오프셋은 무시했습니다(body 원점에 놓음).`)
      const name = uniqueName(joint.attrs.name ?? '', body.attrs.name ?? 'joint')
      const mjcf: Record<string, unknown> = { joint_type: type, axis, body: body.attrs.name ?? null }
      const attributes: Record<string, unknown> = { mjcf }
      const range = nums(joint.attrs.range, 2)
      if (range && type === 'hinge') {
        const lo = deg(toRad(range[0]!) ), hi = deg(toRad(range[1]!))
        mjcf.range_deg = [round(lo, 3), round(hi, 3)]
        mjcf.zero_offset_deg = round(lo, 3)
        attributes.min_angle_deg = 0
        attributes.max_angle_deg = Math.min(360, Math.max(0, round(hi - lo, 3)))
      } else if (range) mjcf.range = range
      out.push({ name, api: apiFor('component', type === 'hinge' ? 'servo' : 'generic'), model, attributes, frame: frameOf(parent, here) })
      curParent = name; curPose = IDENT
    } else if (isRoot || free) {
      const name = uniqueName(body.attrs.name ?? '', 'base')
      out.push({ name, api: apiFor('component', 'base'), model, attributes: { mjcf: { free_joint: !!free, body: body.attrs.name ?? null } }, frame: frameOf(parent, here) })
      curParent = name; curPose = IDENT
    } else stats.mergedBodies++

    for (const c of body.children) {
      if (c.tag === 'geom') addGeom(c, curParent, curPose)
      else if (c.tag === 'site' && c.attrs.name) {
        stats.sites++
        const name = uniqueName(c.attrs.name, 'site')
        const type = c.attrs.name === 'imu' ? 'sensor' : 'generic'
        out.push({ name, api: apiFor('component', type), model, attributes: { mjcf: { site: true } }, frame: frameOf(curParent, compose(curPose, poseOf(c))) })
      } else if (c.tag === 'body') walk(c, curParent, curPose, false)
    }
  }

  for (const c of world.children) {
    if (c.tag === 'body') walk(c, 'world', IDENT, true)
    else if (c.tag === 'geom') addGeom(c, 'world', IDENT)
  }
  if (out.length === 0) warnings.push('변환할 body가 없습니다.')
  if (stats.skippedGeoms > 0) warnings.push(`geom ${stats.skippedGeoms}개(충돌체·mesh 아닌 형상)는 가져오지 않았습니다.`)
  if (visuals.world) { warnings.push('worldbody 직속 geom(바닥 등)은 소속 리소스가 없어 건너뛰었습니다.'); stats.visualGeoms -= visuals.world.length; delete visuals.world }
  if (mujoco.children.some((c) => c.tag === 'actuator')) warnings.push('<actuator>(kp, forcerange 등)는 가져오지 않았습니다.')
  if (out.some((r) => !NAME_RE.test(r.name))) warnings.push('일부 이름이 허용 규칙에 맞지 않습니다.')

  const meshFiles = [...new Set(Object.values(visuals).flat().map((v) => v.file))]
  return { modelName: mujoco.attrs.model ?? 'mjcf', components: out, visuals, meshFiles, warnings, stats }
}

export interface MergeResult { config: MachineConfig; added: string[]; replaced: string[]; skipped: string[] }

/** 기존 설정에 합친다. 같은 이름이 있으면 mode에 따라 교체('replace') 또는 건너뜀('skip'). */
export function mergeImported(config: MachineConfig, imported: ResourceConfig[], mode: 'replace' | 'skip'): MergeResult {
  const taken = new Set([...config.components, ...config.services].map((r) => r.name))
  const added: string[] = [], replaced: string[] = [], skipped: string[] = []
  let components = [...config.components]
  for (const r of imported) {
    if (taken.has(r.name)) {
      const idx = components.findIndex((c) => c.name === r.name)
      if (mode === 'replace' && idx >= 0) { components[idx] = r; replaced.push(r.name) } else skipped.push(r.name)
    } else { components.push(r); added.push(r.name) }
  }
  return { config: { ...config, components }, added, replaced, skipped }
}
