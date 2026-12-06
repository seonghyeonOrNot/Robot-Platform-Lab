import type { Machine, MachinePart } from '@/domain/models/fleet'
import type { EventBus, AppEvent } from '@/events/bus'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { Runtime, RuntimeEvent } from '@/runtime/runtime.interface'
import { MockRuntime } from '@/runtime/mock-runtime'
import type { ConfigService } from './config-service'
import type { LogService } from './log-service'
import type { ObservationService } from './observation-service'

export type RuntimeListener = (machineId: string, e: RuntimeEvent) => void

/**
 * 머신당 Runtime 하나를 소유하고 수명주기를 연결한다.
 *  - 머신 Online  → 저장된(Saved) Configuration으로 runtime.start
 *  - 머신 Offline → runtime.stop (RuntimeState 폐기)
 *  - config.saved → runtime.reconfigure  (Builder의 draft가 아니라 저장본만 실행된다)
 * Runtime이 내는 로그/관측은 여기서 LogService/ObservationService로 흘려보낸다.
 */
export class RuntimeManager {
  private runtimes = new Map<string, Runtime>()
  private unsub = new Map<string, () => void>()
  private starting = new Map<string, Promise<void>>()
  private listeners = new Set<RuntimeListener>()

  constructor(
    private fleet: FleetRepository, private configs: ConfigService, private logs: LogService,
    private observations: ObservationService, bus: EventBus, private factory: () => Runtime = () => new MockRuntime(),
  ) { bus.subscribe((e) => { void this.onBus(e) }) }

  onRuntimeEvent(cb: RuntimeListener) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  getRuntime(machineId: string) { return this.runtimes.get(machineId) }

  /** 앱 시작 시 이미 Online인 머신의 런타임을 올린다(런타임 상태는 메모리 전용이므로). */
  async bootstrap() {
    for (const m of await this.fleet.machines.all()) if (m.status === 'online') await this.ensureStarted(m.id)
  }

  ensureStarted(machineId: string): Promise<void> {
    const rt = this.runtimes.get(machineId)
    if (rt?.isRunning) return Promise.resolve()
    const inflight = this.starting.get(machineId)
    if (inflight) return inflight
    const p = this.start(machineId).finally(() => this.starting.delete(machineId))
    this.starting.set(machineId, p)
    return p
  }

  private async start(machineId: string) {
    const machine = await this.fleet.machines.get(machineId)
    if (!machine || machine.status !== 'online') return
    const part = await this.mainPart(machine)
    if (!part) return
    let rt = this.runtimes.get(machineId)
    if (!rt) {
      rt = this.factory()
      this.runtimes.set(machineId, rt)
      this.unsub.set(machineId, rt.subscribe((e) => this.forward(machine.id, part.id, e)))
    }
    const { config } = await this.configs.loadEffective(part.id)
    rt.start(config)
  }

  private forward(machineId: string, partId: string, e: RuntimeEvent) {
    if (e.type === 'log') this.logs.record({ machineId, partId, level: e.level, source: e.source, message: e.message, detail: e.detail })
    else if (e.type === 'observation') this.observations.record({ machineId, ...e.observation })
    for (const l of this.listeners) l(machineId, e)
  }

  private async mainPart(m: Machine): Promise<MachinePart | undefined> {
    return (await this.fleet.parts.all()).find((p) => p.machineId === m.id && p.isMain)
  }

  private dispose(machineId: string) {
    this.runtimes.get(machineId)?.stop()
    this.unsub.get(machineId)?.()
    this.unsub.delete(machineId); this.runtimes.delete(machineId)
  }

  private async onBus(e: AppEvent) {
    if (e.type === 'machine.status_changed') {
      if (e.status === 'online') await this.ensureStarted(e.id)
      else this.runtimes.get(e.id)?.stop()
    } else if (e.type === 'config.saved') {
      const part = await this.fleet.parts.get(e.partId)
      const rt = part && this.runtimes.get(part.machineId)
      if (rt?.isRunning) rt.reconfigure((await this.configs.loadEffective(e.partId)).config)
    } else if (e.type === 'fragment.changed') {
      // 참조 중인 머신의 effective 설정이 바뀌었으므로 실행 중이면 reconfigure
      for (const partId of e.partIds) {
        const part = await this.fleet.parts.get(partId)
        const rt = part && this.runtimes.get(part.machineId)
        if (rt?.isRunning) rt.reconfigure((await this.configs.loadEffective(partId)).config)
      }
    } else if (e.type === 'machine.deleted') {
      this.dispose(e.id)
      await this.logs.purgeMachine(e.id)
      await this.observations.purgeMachine(e.id)
    }
  }
}
