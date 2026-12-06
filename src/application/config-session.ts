import { MachineConfigSchema, type MachineConfig } from '@/domain/models/config'

/**
 * Builder와 JSON 편집기가 공유하는 "편집 세션".
 * 두 화면은 별도 DB/상태를 갖지 않고 같은 `draft`를 서로 다른 방식(폼 vs 텍스트)으로 편집한다.
 * `saved`는 마지막으로 확정(저장)된 설정이다.
 */
export interface ConfigSession {
  saved: MachineConfig
  draft: MachineConfig
  /** JSON 편집기에 보이는 텍스트. 사용자가 입력 중이면 draft와 일시적으로 다를 수 있다. */
  jsonText: string
  /** jsonText가 파싱/스키마 검증에 실패하면 메시지. 이때 draft는 마지막 유효 상태를 유지한다. */
  jsonError: string | null
}

export const stringify = (c: MachineConfig) => JSON.stringify(c, null, 2)

export function createSession(saved: MachineConfig): ConfigSession {
  return { saved, draft: structuredClone(saved), jsonText: stringify(saved), jsonError: null }
}

/** Builder(폼/그래프/3D)에서의 변경: draft를 바꾸고 JSON 텍스트를 다시 만든다. */
export function applyDraft(s: ConfigSession, draft: MachineConfig): ConfigSession {
  return { ...s, draft, jsonText: stringify(draft), jsonError: null }
}

/** JSON 편집기에서의 변경: 유효하면 draft 반영, 아니면 오류만 기록(텍스트는 그대로 둔다). */
export function applyJsonText(s: ConfigSession, text: string): ConfigSession {
  let raw: unknown
  try { raw = JSON.parse(text) } catch (e) { return { ...s, jsonText: text, jsonError: `JSON 구문 오류: ${(e as Error).message}` } }
  const parsed = MachineConfigSchema.safeParse(raw)
  if (!parsed.success) {
    const i = parsed.error.issues[0]
    return { ...s, jsonText: text, jsonError: `구조 오류: ${i?.path.join('.') || '(root)'} — ${i?.message}` }
  }
  return { ...s, draft: parsed.data, jsonText: text, jsonError: null }
}

export const isDirty = (s: ConfigSession) => stringify(s.draft) !== stringify(s.saved) || s.jsonError !== null
export const discard = (s: ConfigSession) => createSession(s.saved)
export const afterSave = (config: MachineConfig) => createSession(config)
