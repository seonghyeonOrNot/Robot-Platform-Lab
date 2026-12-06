export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR'
export const LOG_LEVELS: LogLevel[] = ['DEBUG', 'INFO', 'WARN', 'ERROR']

/** LogEvent: 실행 중 발생한 사건 기록. Configuration/RuntimeState와 별도로 저장된다. */
export interface LogEvent {
  id: string
  machineId: string
  partId: string | null
  ts: number
  level: LogLevel
  /** 로그를 낸 리소스 이름 또는 'runtime' */
  source: string
  message: string
  detail?: Record<string, unknown>
}

/** Observation: 카메라 이미지/센서 측정처럼 물리 세계에서 "관측"된 데이터. Phase 5 Data가 소비한다. */
export interface Observation {
  id: string
  machineId: string
  source: string
  kind: 'image' | 'reading'
  value: Record<string, unknown>
  capturedAt: number
  tags: string[]
}

export type ResourceStatus = 'ready' | 'error' | 'unavailable'
interface Base { status: ResourceStatus; error?: string; updatedAt: number }

/** RuntimeState: 지금 이 순간의 장치 상태. 설정(Configuration)과 달리 휘발성이며 런타임이 소유한다. */
export type RuntimeState = Base & (
  | { kind: 'motor'; power: number; rpm: number; position: number; isMoving: boolean }
  | { kind: 'servo'; angle: number; isMoving: boolean }
  | { kind: 'arm'; joints: number[]; isMoving: boolean }
  | { kind: 'gripper'; state: 'open' | 'closed' | 'opening' | 'closing' | 'stopped' }
  | { kind: 'board'; pins: Record<string, boolean> }
  | { kind: 'camera'; frames: number }
  | { kind: 'sensor'; readings: Record<string, number> | null }
  | { kind: 'base'; linear: number; angular: number; x: number; y: number; heading: number; isMoving: boolean }
  | { kind: 'generic'; commands: number }
  | { kind: 'service' }
)

export interface CommandRequest { resource: string; method: string; args?: Record<string, unknown> }
export type CommandResult = { ok: true; result: Record<string, unknown> } | { ok: false; error: string }

/** Command: 사용자가 리소스에 내린 명령과 그 결과(이력 표시용, 메모리 보관). */
export interface CommandRecord extends CommandRequest {
  id: string
  machineId: string
  issuedAt: number
  issuedBy: string
  status: 'succeeded' | 'failed'
  result?: Record<string, unknown>
  error?: string
}
