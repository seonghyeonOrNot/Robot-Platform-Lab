import type { CommandRequest, CommandResult, LogLevel, Observation, RuntimeState } from '@/domain/models/runtime'
import type { MachineConfig } from '@/domain/models/config'

export type RuntimeEvent =
  | { type: 'state'; resource: string; state: RuntimeState }
  | { type: 'removed'; resource: string }
  | { type: 'reset' }
  | { type: 'log'; level: LogLevel; source: string; message: string; detail?: Record<string, unknown> }
  | { type: 'observation'; observation: Omit<Observation, 'id' | 'machineId'> }

/**
 * 머신 하나의 실행 환경. Application 레이어는 이 인터페이스만 안다.
 * 구현체: MockRuntime(이번 범위). RealRuntime(gRPC/WebRTC 등)은 범위 밖이며 같은 인터페이스로 추가할 자리다.
 * Runtime은 Configuration을 읽기만 하고 수정하지 않는다.
 */
export interface Runtime {
  readonly isRunning: boolean
  start(config: MachineConfig): void
  stop(): void
  /** 저장된 설정이 바뀌었을 때(공식: 저장 시 서버가 자동 reload) */
  reconfigure(config: MachineConfig): void
  execute(cmd: CommandRequest): Promise<CommandResult>
  getState(resource: string): RuntimeState | undefined
  getStates(): Record<string, RuntimeState>
  subscribe(cb: (e: RuntimeEvent) => void): () => void
  /** Mock 전용 오류 주입(선택). */
  setFault?(resource: string, on: boolean): void
  isFaulted?(resource: string): boolean
}
