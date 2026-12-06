import type { LogEvent, LogLevel } from '@/domain/models/runtime'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { RuntimeRepository } from '@/repositories/runtime-repository'

export interface LogInput { machineId: string; partId: string | null; level: LogLevel; source: string; message: string; detail?: Record<string, unknown> }

/** LogEvent 기록/조회. 화면에는 즉시(동기) 전달하고 저장은 순서를 지켜 뒤에서 한다. */
export class LogService {
  private chain: Promise<unknown> = Promise.resolve()
  private count = 0
  constructor(private repo: RuntimeRepository, private bus: EventBus, private now: () => number = Date.now, private max = 3000) {}

  record(input: LogInput): LogEvent {
    const log: LogEvent = { id: newId('log'), ts: this.now(), ...input }
    this.bus.emit({ type: 'log.recorded', log })
    this.chain = this.chain.then(async () => {
      await this.repo.logs.put(log)
      if (++this.count % 200 === 0) await this.trim()
    })
    return log
  }

  async list(machineId: string): Promise<LogEvent[]> {
    await this.chain
    return (await this.repo.logs.all()).filter((l) => l.machineId === machineId).sort((a, b) => a.ts - b.ts)
  }

  async purgeMachine(machineId: string) {
    await this.chain
    for (const l of (await this.repo.logs.all()).filter((l) => l.machineId === machineId)) await this.repo.logs.delete(l.id)
  }

  /** 오래된 로그부터 지워 총량을 제한한다. */
  private async trim() {
    const all = (await this.repo.logs.all()).sort((a, b) => a.ts - b.ts)
    for (const l of all.slice(0, Math.max(0, all.length - this.max))) await this.repo.logs.delete(l.id)
  }
  flush() { return this.chain }
}
