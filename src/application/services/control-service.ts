import type { CommandRecord, CommandRequest } from '@/domain/models/runtime'
import { describeCommand } from '@/domain/runtime/commands'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { LogService } from './log-service'
import type { RuntimeManager } from './runtime-manager'

const stripBig = (r?: Record<string, unknown>) => r && Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'dataUrl' ? '(image data omitted)' : v]))

/** Control 화면(및 Code Sandbox)의 유일한 명령 진입점: Command → Runtime → RuntimeState 변경 → LogEvent. */
export class ControlService {
  constructor(private fleet: FleetRepository, private runtimes: RuntimeManager, private logs: LogService, private bus: EventBus, private now: () => number = Date.now) {}

  async execute(machineId: string, req: CommandRequest, by = 'me'): Promise<CommandRecord> {
    const machine = await this.fleet.machines.get(machineId)
    if (!machine) throw new DomainError('MACHINE_NOT_FOUND', 'Machine을 찾을 수 없습니다.')
    if (machine.status !== 'online') throw new DomainError('MACHINE_OFFLINE', `Machine이 ${machine.status === 'offline' ? 'Offline' : 'Awaiting setup'} 상태라 명령을 보낼 수 없습니다.`)
    await this.runtimes.ensureStarted(machineId)
    const rt = this.runtimes.getRuntime(machineId)
    if (!rt?.isRunning) throw new DomainError('RUNTIME_NOT_RUNNING', '런타임이 실행 중이 아닙니다.')

    const kind = rt.getState(req.resource)?.kind ?? ''
    const args = req.args ?? {}
    const res = await rt.execute({ ...req, args })
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    const record: CommandRecord = {
      id: newId('cmd'), machineId, issuedAt: this.now(), issuedBy: by, resource: req.resource, method: req.method, args,
      status: res.ok ? 'succeeded' : 'failed', ...(res.ok ? { result: res.result } : { error: res.error }),
    }
    this.logs.record({
      machineId, partId: part?.id ?? null, source: req.resource,
      level: res.ok ? 'INFO' : 'ERROR',
      message: res.ok ? describeCommand(kind, req.method, args) : `${req.method} failed: ${res.error}`,
      detail: { commandId: record.id, method: req.method, args, status: record.status, ...(res.ok ? { result: stripBig(res.result) } : { error: res.error }) },
    })
    this.bus.emit({ type: 'command.executed', machineId, command: record })
    return record
  }

  /** Mock 오류 주입(학습용): 의존성 전파를 눈으로 확인하기 위한 장치. */
  async setFault(machineId: string, resource: string, on: boolean) {
    await this.runtimes.ensureStarted(machineId)
    const rt = this.runtimes.getRuntime(machineId)
    if (!rt?.isRunning || !rt.setFault) throw new DomainError('RUNTIME_NOT_RUNNING', '런타임이 실행 중이 아닙니다.')
    rt.setFault(resource, on)
  }
}
