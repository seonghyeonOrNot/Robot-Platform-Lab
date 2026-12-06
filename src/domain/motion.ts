import type { Vec3 } from './graphs/frame'

/**
 * Mock Motion — 🧪 학습용. 실제 Viam motion service는 역기구학·충돌 회피로 경로를 계획한다.
 * 여기서는 월드 좌표의 "직선 보간"만 한다. 그래서 화면에 항상 Mock Motion 배지를 둔다.
 */
export type MotionStatus = 'idle' | 'planning' | 'moving' | 'completed' | 'failed' | 'stopped'

export const DEFAULT_SPEED_MM_S = 200
export const PLANNING_MS = 300
/** 이 범위를 벗어난 목표는 계획 단계에서 실패(Failed 상태를 학습하기 위한 가짜 규칙). */
export const WORKSPACE_LIMIT_MM = 3000

export interface Constraints { max_speed_mm_s?: number }

export type ConstraintsResult = { ok: true; value: Constraints; notes: string[] } | { ok: false; error: string }

/** 빈 문자열은 "제약 없음". 알 수 없는 키는 무시하되 알려 준다(Viam의 constraints 스키마와 같다고 주장하지 않음). */
export function parseConstraints(text: string | undefined): ConstraintsResult {
  if (!text || !text.trim()) return { ok: true, value: {}, notes: [] }
  let raw: unknown
  try { raw = JSON.parse(text) } catch (e) { return { ok: false, error: `Constraints JSON 구문 오류: ${(e as Error).message}` } }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Constraints는 JSON 객체여야 합니다.' }
  const o = raw as Record<string, unknown>
  const notes: string[] = []
  const value: Constraints = {}
  for (const [k, v] of Object.entries(o)) {
    if (k === 'max_speed_mm_s') {
      if (typeof v !== 'number' || !(v > 0)) return { ok: false, error: 'max_speed_mm_s는 0보다 큰 숫자여야 합니다.' }
      value.max_speed_mm_s = v
    } else notes.push(`"${k}"은(는) Mock Motion이 무시합니다.`)
  }
  return { ok: true, value, notes }
}

export const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

export const durationMs = (from: Vec3, to: Vec3, speed = DEFAULT_SPEED_MM_S) => Math.max(300, (distance(from, to) / speed) * 1000)

export const outOfWorkspace = (p: Vec3) => p.some((v) => Math.abs(v) > WORKSPACE_LIMIT_MM)
