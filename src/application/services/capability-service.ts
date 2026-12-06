import { capabilitiesOf, jointDegOf, jointsOf, limitsOf, planCapability, servoAngleOf, validateCapabilities, type Plan, type PlanStepSummary } from '@/domain/capability'
import { allResources } from '@/domain/graphs/dependency'
import { DomainError } from '@/domain/validation/fleet'
import type { AppEvent, EventBus } from '@/events/bus'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { ConfigService } from './config-service'
import type { LogService } from './log-service'
import type { RuntimeManager } from './runtime-manager'

export type CapabilityStatus = 'idle' | 'running' | 'completed' | 'failed' | 'stopped'
/** 실행 상태(휘발성 RuntimeState): 설정(Configuration)에는 저장하지 않는다. */
export interface CapabilityRunState {
  capability: string
  status: CapabilityStatus
  /** 현재 단계(0부터), 전체 단계 수 */
  step: number
  total: number
  steps: PlanStepSummary[]
  /** 지금 각도(관절 각도, °) */
  pose: Record<string, number>
  elapsedMs: number
  durationMs: number
  message?: string
}
export type CapabilityListener = (machineId: string, state: CapabilityRunState) => void
export interface RunOptions { speedDps?: number; tickMs?: number }

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * 동작(Capability)을 정의한 단계 순서대로 Mock Runtime에서 실행한다.
 *  - 실행 전: 저장된(effective) 설정으로 검증 → 하드 한계를 넘는 단계가 있으면 이유와 함께 거부
 *  - 실행 중: planCapability가 만든 프레임을 tickMs 간격으로 서보 Move 명령으로 보낸다 (속도 한계를 넘지 않는 보간)
 *  - 상태(단계·각도·경과 시간)는 메모리에만 둔다. 설정이 바뀌거나 Machine이 Offline이 되면 중단한다.
 */
export class CapabilityService {
  private states = new Map<string, CapabilityRunState>()
  private tokens = new Map<string, { cancelled: boolean }>()
  private listeners = new Set<CapabilityListener>()

  constructor(private fleet: FleetRepository, private configs: ConfigService, private runtimes: RuntimeManager, private logs: LogService, bus: EventBus, private wait: (ms: number) => Promise<void> = sleep) {
    bus.subscribe((e) => this.onBus(e))
  }

  onChange(cb: CapabilityListener) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  getState(machineId: string): CapabilityRunState | undefined { return this.states.get(machineId) }
  isRunning(machineId: string) { return this.states.get(machineId)?.status === 'running' }

  /** 실행 전 검증 + 계획. UI의 시뮬레이션(미리보기)도 같은 함수를 쓴다. */
  async prepare(machineId: string, name: string, opts: RunOptions = {}) {
    const machine = await this.fleet.machines.get(machineId)
    if (!machine) throw new DomainError('MACHINE_NOT_FOUND', 'Machine을 찾을 수 없습니다.')
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    if (!part) throw new DomainError('PART_NOT_FOUND', 'Part가 없습니다.')
    const { config } = await this.configs.loadEffective(part.id)
    const cap = capabilitiesOf(config).find((c) => c.name === name)
    if (!cap) throw new DomainError('CAPABILITY_NOT_FOUND', `저장된 설정에 동작 "${name}"이(가) 없습니다. Configure에서 저장했는지 확인하세요.`)
    const errors = validateCapabilities(config).filter((i) => i.capability === name && i.severity === 'error')
    return { machine, part, config, cap, errors, opts }
  }

  async run(machineId: string, name: string, opts: RunOptions = {}): Promise<CapabilityRunState> {
    if (this.isRunning(machineId)) throw new DomainError('CAPABILITY_BUSY', '이미 동작이 실행 중입니다. 먼저 Stop 하세요.')
    const { machine, part, config, cap, errors } = await this.prepare(machineId, name, opts)
    if (machine.status !== 'online') throw new DomainError('MACHINE_OFFLINE', 'Machine이 Online이 아니라 동작을 실행할 수 없습니다.')
    if (errors.length > 0) {
      this.logs.record({ machineId, partId: part.id, level: 'ERROR', source: 'capability', message: `${name} 거부: 한계 위반 ${errors.length}건`, detail: { reasons: errors.map((e) => e.message) } })
      throw new DomainError('CAPABILITY_INVALID', `실행할 수 없습니다 — ${errors.map((e) => e.message.replace(`동작 "${name}": `, '')).join(' / ')}`)
    }
    await this.runtimes.ensureStarted(machineId)
    const rt = this.runtimes.getRuntime(machineId)
    if (!rt?.isRunning) throw new DomainError('RUNTIME_NOT_RUNNING', '런타임이 실행 중이 아닙니다.')

    // 현재 서보 각도를 시작점으로 쓴다(관절 각도로 환산).
    const res = allResources(config)
    const start: Record<string, number> = {}
    for (const j of jointsOf(cap)) {
      const st = rt.getState(j); const r = res.find((x) => x.name === j)
      if (st?.kind === 'servo' && r) start[j] = jointDegOf(limitsOf(r), st.angle)
    }
    const plan = planCapability(config, cap, start, { ...(opts.speedDps !== undefined ? { speedDps: opts.speedDps } : {}), tickMs: opts.tickMs ?? 200 })
    const token = { cancelled: false }; this.tokens.set(machineId, token)
    const base = { capability: name, total: plan.steps.length, steps: plan.steps, durationMs: plan.durationMs }
    this.set(machineId, { ...base, status: 'running', step: 0, pose: plan.frames[0]!.pose, elapsedMs: 0 })
    this.logs.record({ machineId, partId: part.id, level: 'INFO', source: 'capability', message: `${name} 시작: ${plan.steps.length}단계, 약 ${(plan.durationMs / 1000).toFixed(1)}초`, detail: { steps: plan.steps.map((s) => s.name ?? `${s.stepIndex + 1}`) } })
    void this.loop(machineId, part.id, plan, token, base)
    return this.states.get(machineId)!
  }

  async stop(machineId: string) {
    const t = this.tokens.get(machineId); const cur = this.states.get(machineId)
    if (!t || cur?.status !== 'running') return
    t.cancelled = true
    this.set(machineId, { ...cur, status: 'stopped', message: '사용자가 중단했습니다.' })
    const rt = this.runtimes.getRuntime(machineId)
    for (const j of Object.keys(cur.pose)) await rt?.execute({ resource: j, method: 'Stop', args: {} })
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    this.logs.record({ machineId, partId: part?.id ?? null, level: 'INFO', source: 'capability', message: `${cur.capability} 중단` })
  }

  private async loop(machineId: string, partId: string, plan: Plan, token: { cancelled: boolean }, base: Pick<CapabilityRunState, 'capability' | 'total' | 'steps' | 'durationMs'>) {
    const rt = () => this.runtimes.getRuntime(machineId)
    const { config } = await this.configs.loadEffective(partId)
    const res = allResources(config)
    let lastStep = -1
    let prev = plan.frames[0]!.pose
    for (const frame of plan.frames.slice(1)) {
      await this.wait(plan.tickMs)
      if (token.cancelled) return
      if (frame.step !== lastStep) {
        lastStep = frame.step
        const s = plan.steps[frame.step]!
        this.logs.record({ machineId, partId, level: 'INFO', source: 'capability', message: `${base.capability} ${frame.step + 1}/${base.total}단계 시작${s.name ? `: ${s.name}` : ''}`, detail: { moves: s.moves.map((m) => `${m.resource} ${Math.round(m.from)}°→${Math.round(m.to)}°`) } })
      }
      for (const j of plan.joints) {
        if (Math.abs(frame.pose[j]! - prev[j]!) < 1e-9) continue
        const r = res.find((x) => x.name === j)!
        const angle = Math.round(servoAngleOf(limitsOf(r), frame.pose[j]!) * 1000) / 1000
        const out = await rt()?.execute({ resource: j, method: 'Move', args: { angle } })
        if (!out?.ok) return this.fail(machineId, partId, base, frame.step, frame.pose, frame.t, `${j} 이동 실패: ${out?.error ?? '런타임 없음'}`)
      }
      prev = frame.pose
      if (token.cancelled) return
      this.set(machineId, { ...base, status: 'running', step: frame.step, pose: frame.pose, elapsedMs: frame.t })
    }
    if (token.cancelled) return
    const last = plan.frames.at(-1)!
    this.set(machineId, { ...base, status: 'completed', step: base.total - 1, pose: last.pose, elapsedMs: plan.durationMs })
    this.logs.record({ machineId, partId, level: 'INFO', source: 'capability', message: `${base.capability} 완료 (${(plan.durationMs / 1000).toFixed(1)}초)` })
  }

  private fail(machineId: string, partId: string, base: Pick<CapabilityRunState, 'capability' | 'total' | 'steps' | 'durationMs'>, step: number, pose: Record<string, number>, t: number, message: string) {
    this.set(machineId, { ...base, status: 'failed', step, pose, elapsedMs: t, message })
    this.logs.record({ machineId, partId, level: 'ERROR', source: 'capability', message: `${base.capability} 실패: ${message}` })
  }

  private set(machineId: string, s: CapabilityRunState) {
    this.states.set(machineId, s)
    for (const l of this.listeners) l(machineId, s)
  }

  private onBus(e: AppEvent) {
    const cancel = (id: string, why: string) => {
      const cur = this.states.get(id); const t = this.tokens.get(id)
      if (t && cur?.status === 'running') { t.cancelled = true; this.set(id, { ...cur, status: 'stopped', message: why }) }
    }
    if (e.type === 'machine.status_changed' && e.status !== 'online') cancel(e.id, 'Machine이 Offline이 되어 중단되었습니다.')
    else if (e.type === 'machine.deleted') { cancel(e.id, 'Machine이 삭제되었습니다.'); this.states.delete(e.id) }
    else if (e.type === 'config.saved') void this.fleet.parts.get(e.partId).then((p) => { if (p) cancel(p.machineId, '설정이 저장되어 중단되었습니다.') })
  }
}
