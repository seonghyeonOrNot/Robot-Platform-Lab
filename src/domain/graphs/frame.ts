import type { MachineConfig, ResourceConfig } from '../models/config'
import { allResources } from './dependency'

/**
 * ③ Frame Graph — "공간에서 무엇이 무엇에 붙어 있는가".
 * 노드: world + frame을 가진 리소스. 간선: parent → child (frame.parent, 기본 'world').
 * Dependency Graph(depends_on)와는 별개의 자료구조다. 섞지 말 것.
 * 단위: 위치 mm, 각도 degree. (공식: docs.viam.com/reference/services/frame-system — Frame 필드·mm 확인)
 * 🧪 orientation 합성은 학습용 구현이다(ov_degrees 극점 처리 등 Viam과 완전히 같다고 주장하지 않음).
 */
export const WORLD = 'world'

export type Vec3 = [number, number, number]
/** 행 우선 3x3 회전행렬. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]
export interface Pose { p: Vec3; r: Mat3 }

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
export const identityPose = (): Pose => ({ p: [0, 0, 0], r: [...IDENTITY] as Mat3 })

const rad = (d: number) => (d * Math.PI) / 180

export function mulMat(a: Mat3, b: Mat3): Mat3 {
  const o = new Array<number>(9).fill(0)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j]! += a[i * 3 + k]! * b[k * 3 + j]!
  return o as Mat3
}
export const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
export const mulVec = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
]

/** 축-각 회전. axis는 단위벡터. */
function axisAngle(a: Vec3, th: number): Mat3 {
  const [x, y, z] = a, c = Math.cos(th), s = Math.sin(th), t = 1 - c
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]
}
const norm = (v: Vec3): Vec3 => { const n = Math.hypot(...v); return n < 1e-12 ? [0, 0, 1] : [v[0] / n, v[1] / n, v[2] / n] }

/** (0,0,1)을 방향 v로 돌리는 최소 회전. */
function alignZ(v: Vec3): Mat3 {
  const [x, y, z] = norm(v)
  const cross: Vec3 = [-y, x, 0] // z축 × v
  const s = Math.hypot(cross[0], cross[1])
  if (s < 1e-9) return z > 0 ? [...IDENTITY] as Mat3 : axisAngle([1, 0, 0], Math.PI)
  return axisAngle([cross[0] / s, cross[1] / s, 0], Math.atan2(s, z))
}

/** Frame.orientation(JSON) → 회전행렬. 인식 못 하면 단위행렬. */
export function orientationToMat(o: unknown): Mat3 {
  if (!o || typeof o !== 'object') return [...IDENTITY] as Mat3
  const { type, value } = o as { type?: string; value?: Record<string, number> }
  const v = value ?? {}
  if (type === 'ov_degrees' || type === 'ov_radians') {
    const k = type === 'ov_degrees' ? rad(1) : 1
    const dir: Vec3 = [v.x ?? 0, v.y ?? 0, v.z ?? 1]
    return mulMat(axisAngle(norm(dir), (v.th ?? 0) * k), alignZ(dir))
  }
  if (type === 'euler_angles') { // roll(x), pitch(y), yaw(z) in degrees — Z·Y·X
    return mulMat(axisAngle([0, 0, 1], rad(v.yaw ?? 0)), mulMat(axisAngle([0, 1, 0], rad(v.pitch ?? 0)), axisAngle([1, 0, 0], rad(v.roll ?? 0))))
  }
  if (type === 'quaternion') {
    const [w, x, y, z] = [v.w ?? 1, v.x ?? 0, v.y ?? 0, v.z ?? 0]
    const n = Math.hypot(w, x, y, z) || 1
    const [a, b, c, d] = [w / n, x / n, y / n, z / n]
    return [1 - 2 * (c * c + d * d), 2 * (b * c - a * d), 2 * (b * d + a * c), 2 * (b * c + a * d), 1 - 2 * (b * b + d * d), 2 * (c * d - a * b), 2 * (b * d - a * c), 2 * (c * d + a * b), 1 - 2 * (b * b + c * c)]
  }
  return [...IDENTITY] as Mat3
}

/** 부모 좌표계 기준 로컬 포즈. */
export function localPose(r: ResourceConfig): Pose {
  const t = r.frame?.translation
  return { p: [t?.x ?? 0, t?.y ?? 0, t?.z ?? 0], r: orientationToMat(r.frame?.orientation) }
}

/** child 로컬 포즈를 parent 월드 포즈에 합성: world = parent ∘ local. */
export const compose = (parent: Pose, local: Pose): Pose => {
  const rp = mulVec(parent.r, local.p)
  return { p: [parent.p[0] + rp[0], parent.p[1] + rp[1], parent.p[2] + rp[2]], r: mulMat(parent.r, local.r) }
}

export interface FrameNode { name: string; parent: string }
export interface FrameGraph {
  /** frame을 가진 리소스(world 제외). */
  nodes: FrameNode[]
  /** frame이 없는 리소스 — 3D Scene의 "Frameless components". */
  frameless: string[]
}

export const hasFrame = (r: ResourceConfig) => !!r.frame
export const parentOf = (r: ResourceConfig) => r.frame?.parent || WORLD

export function buildFrameGraph(config: MachineConfig): FrameGraph {
  const rs = allResources(config)
  return {
    nodes: rs.filter(hasFrame).map((r) => ({ name: r.name, parent: parentOf(r) })),
    frameless: rs.filter((r) => !hasFrame(r)).map((r) => r.name),
  }
}

/** parent 사슬 순환. 있으면 경로(예: [a,b,a]), 없으면 null. */
export function findFrameCycle(g: FrameGraph): string[] | null {
  const parent = new Map(g.nodes.map((n) => [n.name, n.parent]))
  for (const start of parent.keys()) {
    const seen: string[] = []
    let cur: string | undefined = start
    while (cur && cur !== WORLD && parent.has(cur)) {
      if (seen.includes(cur)) return [...seen.slice(seen.indexOf(cur)), cur]
      seen.push(cur); cur = parent.get(cur)
    }
  }
  return null
}

/** `name`의 후손(자식, 손자…). */
export function descendants(g: FrameGraph, name: string): string[] {
  const out: string[] = []
  const walk = (n: string, guard: Set<string>) => {
    for (const c of g.nodes) if (c.parent === n && !guard.has(c.name)) { guard.add(c.name); out.push(c.name); walk(c.name, guard) }
  }
  walk(name, new Set([name]))
  return out
}

/** child의 parent를 `parent`로 바꿔도 순환이 생기지 않는가. (UI 즉시 차단용; 저장 검증은 별도) */
export const canReparent = (g: FrameGraph, child: string, parent: string) =>
  parent === WORLD || (parent !== child && !descendants(g, child).includes(parent))

/**
 * 관절 회전축(리소스 로컬 좌표계). MJCF에서 가져온 hinge 관절만 갖는다(attributes.mjcf.axis). 없으면 null.
 * 🧪 학습용 정기구학: 관절 각도 θ는 "기준 자세(frame.orientation)에서 축 둘레로 θ만큼 더 회전"으로 해석한다.
 */
export function jointAxisOf(r: ResourceConfig): Vec3 | null {
  const mj = ((r.attributes ?? {}) as { mjcf?: { joint_type?: string; axis?: unknown } }).mjcf
  if (!mj || (mj.joint_type ?? 'hinge') !== 'hinge') return null
  const a = mj.axis
  if (!Array.isArray(a) || a.length !== 3 || !a.every((v) => typeof v === 'number' && Number.isFinite(v))) return null
  return norm(a as Vec3)
}

/**
 * 모든 frame 보유 리소스의 월드 포즈. 순환/부모 누락이면 해당 노드는 결과에서 빠진다.
 * `overrides`: 런타임(Mock Motion)이 덮어쓴 "로컬 포즈 translation" — 설정(Configuration)은 바뀌지 않는다.
 * `jointAngles`: 관절 리소스 이름 → 관절 각도(°). 정기구학: 로컬 회전 = 기준 회전 ∘ Rot(축, θ). 자손은 compose로 자동 추종한다.
 */
export function worldPoses(config: MachineConfig, overrides: Record<string, Vec3> = {}, jointAngles: Record<string, number> = {}): Map<string, Pose> {
  const byName = new Map(allResources(config).map((r) => [r.name, r]))
  const out = new Map<string, Pose>()
  const resolving = new Set<string>()
  const resolve = (name: string): Pose | null => {
    if (name === WORLD) return identityPose()
    const hit = out.get(name)
    if (hit) return hit
    const r = byName.get(name)
    if (!r || !hasFrame(r) || resolving.has(name)) return null
    resolving.add(name)
    const parent = resolve(parentOf(r))
    resolving.delete(name)
    if (!parent) return null
    const local = localPose(r)
    const ov = overrides[name]
    if (ov) local.p = ov
    const th = jointAngles[name]
    if (th !== undefined && th !== 0) { const ax = jointAxisOf(r); if (ax) local.r = mulMat(local.r, axisAngle(ax, rad(th))) }
    const w = compose(parent, local)
    out.set(name, w)
    return w
  }
  for (const r of byName.values()) resolve(r.name)
  return out
}

/** 월드 위치 → 부모 기준 로컬 translation. (Build 모드에서 월드 좌표로 끌어 옮길 때) */
export function localTranslationFor(config: MachineConfig, name: string, worldPos: Vec3, overrides: Record<string, Vec3> = {}): Vec3 | null {
  const r = allResources(config).find((x) => x.name === name)
  if (!r) return null
  const parent = parentOf(r) === WORLD ? identityPose() : worldPoses(config, overrides).get(parentOf(r))
  if (!parent) return null
  const d: Vec3 = [worldPos[0] - parent.p[0], worldPos[1] - parent.p[1], worldPos[2] - parent.p[2]]
  return mulVec(transpose(parent.r), d)
}

// ── 지오메트리 ────────────────────────────────────────────────
export type Geometry =
  | { type: 'box'; x: number; y: number; z: number }
  | { type: 'sphere'; r: number }
  | { type: 'capsule'; r: number; l: number }

/** 지오메트리가 없을 때 쓰는 화면용 기본 크기(설정에는 저장하지 않는다). */
export function geometryOf(r: ResourceConfig): Geometry | null {
  const g = r.frame?.geometry as Record<string, unknown> | undefined
  if (!g || typeof g !== 'object') return null
  const n = (k: string, d: number) => (typeof g[k] === 'number' && (g[k] as number) > 0 ? (g[k] as number) : d)
  if (g.type === 'sphere') return { type: 'sphere', r: n('r', 50) }
  if (g.type === 'capsule') return { type: 'capsule', r: n('r', 30), l: n('l', 150) }
  if (g.type === 'box') return { type: 'box', x: n('x', 100), y: n('y', 100), z: n('z', 100) }
  return null
}

// ───────── 3D에서 관절 끌기(자세 만들기) 🧪 ─────────
/** 이름이 name인 리소스 또는 가장 가까운 조상 중 회전축이 있는 관절. 형상이 붙은 비관절 부품을 끌면 그 부품을 움직이는 관절이 선택된다. */
export function jointOf(config: MachineConfig, name: string): string | null {
  const byName = new Map(allResources(config).map((r) => [r.name, r]))
  const seen = new Set<string>()
  let cur: string | undefined = name
  while (cur && cur !== WORLD && !seen.has(cur)) {
    seen.add(cur)
    const r = byName.get(cur); if (!r) return null
    if (jointAxisOf(r)) return cur
    cur = r.frame ? parentOf(r) : undefined
  }
  return null
}

/** 관절의 월드 회전축·중심. 축은 회전 전후 같으므로 현재 포즈의 회전으로 보내면 된다. */
export function jointFrame(config: MachineConfig, joint: string, jointAngles: Record<string, number> = {}): { pivot: Vec3; axis: Vec3 } | null {
  const r = allResources(config).find((x) => x.name === joint); const ax = r ? jointAxisOf(r) : null
  const pose = worldPoses(config, {}, jointAngles).get(joint)
  if (!ax || !pose) return null
  return { pivot: pose.p, axis: norm(mulVec(pose.r, ax)) }
}

/** 축 둘레 부호 있는 각도(°): 중심→v0 에서 중심→v1 로 돌린 양. 두 벡터는 축에 수직인 평면 위의 점 벡터. 오른손 법칙. */
export function signedAngleDeg(axis: Vec3, v0: Vec3, v1: Vec3): number {
  const cx = v0[1] * v1[2] - v0[2] * v1[1], cy = v0[2] * v1[0] - v0[0] * v1[2], cz = v0[0] * v1[1] - v0[1] * v1[0]
  const sin = axis[0] * cx + axis[1] * cy + axis[2] * cz
  const cos = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2]
  return (Math.atan2(sin, cos) * 180) / Math.PI
}
