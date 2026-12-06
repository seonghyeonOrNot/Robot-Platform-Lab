import { WORLD, localTranslationFor, mulVec, worldPoses, type Vec3 } from '@/domain/graphs/frame'
import { allResources } from '@/domain/graphs/dependency'
import { DEFAULT_SPEED_MM_S, PLANNING_MS, durationMs, lerp, outOfWorkspace, parseConstraints, type MotionStatus } from '@/domain/motion'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus, AppEvent } from '@/events/bus'
import type { FleetRepository } from '@/repositories/fleet-repository'
import type { ConfigService } from './config-service'
import type { LogService } from './log-service'

export interface MotionRequest {
  resource: string
  /** 목표 포즈가 표현된 기준 frame. 기본 'world'. */
  destFrame: string
  pose: { x: number; y: number; z: number }
  constraintsText?: string
}

export interface MotionState {
  status: MotionStatus
  resource?: string
  /** 월드 좌표 목표(mm) */
  target?: Vec3
  progress: number
  message?: string
}
export type MotionListener = (machineId: string, state: MotionState, overrides: Record<string, Vec3>) => void

const IDLE: MotionState = { status: 'idle', progress: 0 }
interface Active { resource: string; fromLocal: Vec3; toLocal: Vec3; elapsed: number; planning: number; duration: number }

/**
 * Mock Motion Service (builtin).
 * 핵심 학습 포인트: 모션은 Configuration(frame)을 바꾸지 않는다. 움직임은 RuntimeState(override)로만 존재하며
 * 3D Scene Monitor가 "저장된 설정 + 런타임 override"를 합쳐 보여 준다. 설정을 바꾸는 것은 Build + Save 뿐이다.
 */
export class MotionService {
  private states = new Map<string, MotionState>()
  private overrides = new Map<string, Record<string, Vec3>>()
  private active = new Map<string, Active>()
  private listeners = new Set<MotionListener>()
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private fleet: FleetRepository, private configs: ConfigService, private logs: LogService, bus: EventBus, private tickMs = 50) {
    bus.subscribe((e) => this.onBus(e))
  }

  onChange(cb: MotionListener) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  getState(machineId: string): MotionState { return this.states.get(machineId) ?? IDLE }
  getOverrides(machineId: string): Record<string, Vec3> { return this.overrides.get(machineId) ?? {} }

  async move(machineId: string, req: MotionRequest): Promise<MotionState> {
    const machine = await this.fleet.machines.get(machineId)
    if (!machine) throw new DomainError('MACHINE_NOT_FOUND', 'Machine을 찾을 수 없습니다.')
    if (machine.status !== 'online') throw new DomainError('MACHINE_OFFLINE', 'Machine이 Online이 아니라 모션을 실행할 수 없습니다.')
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    if (!part) throw new DomainError('PART_NOT_FOUND', 'Part가 없습니다.')
    if (this.active.has(machineId)) throw new DomainError('MOTION_BUSY', '이미 모션이 실행 중입니다. 먼저 Stop 하세요.')

    const { config } = await this.configs.loadEffective(part.id) // 저장본(+Fragment 펼침)만 사용 (draft 아님)
    const fail = (message: string): MotionState => {
      const s: MotionState = { status: 'failed', resource: req.resource, progress: 0, message }
      this.logs.record({ machineId, partId: part.id, level: 'ERROR', source: 'builtin', message: `Move failed: ${message}`, detail: { resource: req.resource } })
      this.set(machineId, s)
      return s
    }

    const res = allResources(config).find((r) => r.name === req.resource)
    if (!res) return fail(`리소스 "${req.resource}"을(를) 찾을 수 없습니다.`)
    if (!res.frame) return fail(`"${req.resource}"에 frame이 없습니다. 3D Scene Build에서 frame을 추가하고 저장하세요.`)
    const constraints = parseConstraints(req.constraintsText)
    if (!constraints.ok) return fail(constraints.error)

    const ov = this.getOverrides(machineId)
    const poses = worldPoses(config, ov)
    const current = poses.get(req.resource)
    if (!current) return fail('현재 포즈를 계산할 수 없습니다(Frame 오류).')
    let target: Vec3
    if (req.destFrame === WORLD) target = [req.pose.x, req.pose.y, req.pose.z]
    else {
      const f = poses.get(req.destFrame)
      if (!f) return fail(`기준 frame "${req.destFrame}"을(를) 찾을 수 없습니다.`)
      const d = mulVec(f.r, [req.pose.x, req.pose.y, req.pose.z])
      target = [f.p[0] + d[0], f.p[1] + d[1], f.p[2] + d[2]]
    }
    if (outOfWorkspace(target)) return fail(`목표 ${fmt(target)}이(가) 작업 공간(±3000mm)을 벗어났습니다.`)
    const toLocal = localTranslationFor(config, req.resource, target, ov)
    if (!toLocal) return fail('목표를 로컬 좌표로 변환할 수 없습니다.')
    const fromLocal: Vec3 = ov[req.resource] ?? [res.frame.translation?.x ?? 0, res.frame.translation?.y ?? 0, res.frame.translation?.z ?? 0]

    const speed = constraints.value.max_speed_mm_s ?? DEFAULT_SPEED_MM_S
    this.active.set(machineId, { resource: req.resource, fromLocal, toLocal, elapsed: 0, planning: 0, duration: durationMs(fromLocal, toLocal, speed) })
    this.logs.record({ machineId, partId: part.id, level: 'INFO', source: 'builtin', message: `Move: ${req.resource} → ${fmt(target)} mm (${req.destFrame})`, detail: { ...req, speed, notes: constraints.notes } })
    const s: MotionState = { status: 'planning', resource: req.resource, target, progress: 0, ...(constraints.notes.length ? { message: constraints.notes.join(' ') } : {}) }
    this.set(machineId, s)
    this.ensureTimer()
    return s
  }

  async stop(machineId: string) {
    const a = this.active.get(machineId)
    if (!a) return
    this.active.delete(machineId)
    const cur = this.getState(machineId)
    this.set(machineId, { ...cur, status: 'stopped', message: undefined })
    const part = (await this.fleet.parts.all()).find((p) => p.machineId === machineId && p.isMain)
    this.logs.record({ machineId, partId: part?.id ?? null, level: 'INFO', source: 'builtin', message: `Move stopped: ${a.resource}` })
  }

  /** 시간 전진. 앱에서는 타이머가, 테스트에서는 직접 호출. */
  tick(dtMs: number) {
    for (const [machineId, a] of [...this.active]) {
      const cur = this.getState(machineId)
      if (cur.status === 'planning') {
        a.planning += dtMs
        if (a.planning >= PLANNING_MS) this.set(machineId, { ...cur, status: 'moving' })
        continue
      }
      a.elapsed += dtMs
      const k = Math.min(1, a.elapsed / a.duration)
      const ov = { ...this.getOverrides(machineId), [a.resource]: lerp(a.fromLocal, a.toLocal, k) }
      this.overrides.set(machineId, ov)
      if (k >= 1) {
        this.active.delete(machineId)
        this.set(machineId, { ...cur, status: 'completed', progress: 1 })
        void this.fleet.parts.all().then((ps) => this.logs.record({ machineId, partId: ps.find((p) => p.machineId === machineId && p.isMain)?.id ?? null, level: 'INFO', source: 'builtin', message: `Move complete: ${a.resource}` }))
      } else this.set(machineId, { ...cur, progress: k })
    }
    if (this.active.size === 0) this.clearTimer()
  }

  private ensureTimer() {
    if (this.timer || this.tickMs <= 0 || typeof setInterval === 'undefined') return
    let last = Date.now()
    this.timer = setInterval(() => { const n = Date.now(); this.tick(n - last); last = n }, this.tickMs)
  }
  private clearTimer() { if (this.timer) { clearInterval(this.timer); this.timer = null } }

  private set(machineId: string, s: MotionState) {
    this.states.set(machineId, s)
    for (const l of this.listeners) l(machineId, s, this.getOverrides(machineId))
  }

  private reset(machineId: string) {
    this.active.delete(machineId); this.overrides.delete(machineId); this.states.delete(machineId)
    for (const l of this.listeners) l(machineId, IDLE, {})
    if (this.active.size === 0) this.clearTimer()
  }

  private async onBus(e: AppEvent) {
    // Offline이면 물리 상태가 사라진다. 설정이 저장되면 런타임이 reconfigure되어 모션 결과도 초기화된다.
    if (e.type === 'machine.status_changed' && e.status !== 'online') this.reset(e.id)
    else if (e.type === 'machine.deleted') this.reset(e.id)
    else if (e.type === 'config.saved') {
      const part = await this.fleet.parts.get(e.partId)
      if (part) this.reset(part.machineId)
    } else if (e.type === 'fragment.changed') {
      for (const id of e.partIds) { const part = await this.fleet.parts.get(id); if (part) this.reset(part.machineId) }
    }
  }
}

const fmt = (v: Vec3) => `(${v.map((n) => Math.round(n * 10) / 10).join(', ')})`
