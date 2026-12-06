import { allResources, buildDependencyGraph, topoOrder } from '@/domain/graphs/dependency'
import { emptyConfig, typeOfApi, type MachineConfig, type ResourceConfig } from '@/domain/models/config'
import type { CommandRequest, CommandResult, LogLevel, RuntimeState } from '@/domain/models/runtime'
import { COMMANDS } from '@/domain/runtime/commands'
import type { Runtime, RuntimeEvent } from './runtime.interface'

type Goal =
  | { t: 'motor-power'; rpm: number }
  | { t: 'motor-gofor'; rpm: number; remaining: number }
  | { t: 'servo'; target: number }
  | { t: 'arm'; from: number[]; to: number[]; elapsed: number; duration: number }
  | { t: 'gripper'; to: 'open' | 'closed'; left: number }
  | { t: 'base'; linear: number; angular: number; left?: number }

export interface MockRuntimeOptions { now?: () => number; tickMs?: number }

const SERVO_DEG_PER_SEC = 180
const ARM_DEG_PER_SEC = 60
const MOTOR_ACCEL_RPM_PER_SEC = 600
const GRIPPER_SECONDS = 0.5
const approach = (cur: number, target: number, step: number) => (Math.abs(target - cur) <= step ? target : cur + Math.sign(target - cur) * step)

/**
 * 결정적(deterministic) 가상 런타임. 물리 시뮬레이션이 아니라 "목표값으로 선형 접근"만 한다.
 * 시간은 tick(dtMs)로 진행되므로 테스트에서 시계를 직접 제어할 수 있다.
 */
export class MockRuntime implements Runtime {
  private cfg: MachineConfig = emptyConfig()
  private applied = new Map<string, string>()
  private states = new Map<string, RuntimeState>()
  private goals = new Map<string, Goal>()
  private faults = new Set<string>()
  private dirty = new Set<string>()
  private listeners = new Set<(e: RuntimeEvent) => void>()
  private timer: ReturnType<typeof setInterval> | null = null
  private running = false
  private frame = 0
  private now: () => number
  private tickMs: number

  constructor(opts: MockRuntimeOptions = {}) { this.now = opts.now ?? Date.now; this.tickMs = opts.tickMs ?? 50 }

  get isRunning() { return this.running }
  subscribe(cb: (e: RuntimeEvent) => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  getState(name: string) { return this.states.get(name) }
  getStates() { return Object.fromEntries(this.states) }
  isFaulted(name: string) { return this.faults.has(name) }

  start(config: MachineConfig) {
    if (this.running) return this.reconfigure(config)
    this.running = true
    this.log('INFO', 'runtime', 'Machine initialized')
    this.settle(config)
    this.timer = setInterval(() => this.tick(this.tickMs), this.tickMs)
  }

  stop() {
    if (!this.running) return
    if (this.timer) clearInterval(this.timer)
    this.timer = null; this.running = false
    this.goals.clear(); this.states.clear(); this.applied.clear(); this.dirty.clear()
    this.emit({ type: 'reset' })
    this.log('WARN', 'runtime', 'Machine disconnected')
  }

  reconfigure(config: MachineConfig) {
    if (!this.running) { this.cfg = config; return }
    this.log('INFO', 'runtime', 'Configuration reloaded')
    this.settle(config)
  }

  setFault(name: string, on: boolean) {
    if (on === this.faults.has(name)) return
    if (on) this.faults.add(name); else this.faults.delete(name)
    if (this.running) this.settle(this.cfg)
  }

  // ---- 의존성 그래프에 따라 리소스를 초기화/복구/무력화한다 ----
  private settle(config: MachineConfig) {
    this.cfg = config
    const g = buildDependencyGraph(config)
    const order = topoOrder(g) ?? g.nodes
    const all = new Map(allResources(config).map((r) => [r.name, r]))

    for (const name of [...this.states.keys()]) {
      if (all.has(name)) continue
      this.states.delete(name); this.goals.delete(name); this.applied.delete(name)
      this.emit({ type: 'removed', resource: name })
      this.log('INFO', name, 'Resource removed')
    }
    for (const name of order) {
      const r = all.get(name)
      if (!r) continue
      const sig = JSON.stringify(r)
      const sameConfig = this.applied.get(name) === sig
      const prev = this.states.get(name)
      const badDep = g.edges.filter((e) => e.to === name).map((e) => e.from).find((d) => this.states.get(d)?.status !== 'ready')
      const desired = this.faults.has(name) ? 'error' : badDep ? 'unavailable' : 'ready'
      if (prev && sameConfig && prev.status === desired) continue

      this.applied.set(name, sig)
      if (desired === 'ready') {
        const next = prev && sameConfig ? { ...prev, status: 'ready' as const, error: undefined } : this.initialState(r)
        this.put(name, next)
        this.log('INFO', name, !prev ? 'Resource ready' : sameConfig ? 'Resource recovered' : 'Resource reconfigured')
      } else {
        const error = desired === 'error' ? 'fault injected (mock)' : `dependency "${badDep}" is not ready`
        this.goals.delete(name)
        this.put(name, { ...(prev ?? this.initialState(r)), status: desired, error } as RuntimeState)
        this.log(desired === 'error' ? 'ERROR' : 'WARN', name, desired === 'error' ? 'Resource failed: fault injected (mock)' : `Resource unavailable: ${error}`)
      }
    }
    this.flush()
  }

  private initialState(r: ResourceConfig): RuntimeState {
    const base = { status: 'ready' as const, updatedAt: this.now() }
    const a = r.attributes ?? {}
    switch (typeOfApi(r.api)) {
      case 'motor': return { ...base, kind: 'motor', power: 0, rpm: 0, position: 0, isMoving: false }
      case 'servo': {
        const lo = Math.max(0, Number(a.min_angle_deg ?? 0)), hi = Number(a.max_angle_deg ?? 180)
        // MJCF에서 가져온 관절은 "관절 0°(기준 자세)"에서 시작한다: servoAngle = jointDeg - zero_offset 이므로 -zero_offset. 🧪
        const off = (a.mjcf as { zero_offset_deg?: unknown } | undefined)?.zero_offset_deg
        const home = typeof off === 'number' && Number.isFinite(off) ? Math.min(hi, Math.max(lo, -off)) : lo
        return { ...base, kind: 'servo', angle: home, isMoving: false }
      }
      case 'arm': return { ...base, kind: 'arm', joints: new Array(Number(a.joints ?? 6)).fill(0), isMoving: false }
      case 'gripper': return { ...base, kind: 'gripper', state: 'open' }
      case 'board': return { ...base, kind: 'board', pins: {} }
      case 'camera': return { ...base, kind: 'camera', frames: 0 }
      case 'sensor': return { ...base, kind: 'sensor', readings: null }
      case 'base': return { ...base, kind: 'base', linear: 0, angular: 0, x: 0, y: 0, heading: 0, isMoving: false }
      case 'generic': return { ...base, kind: 'generic', commands: 0 }
      default: return { ...base, kind: 'service' }
    }
  }

  // ---- 명령 실행 ----
  async execute(cmd: CommandRequest): Promise<CommandResult> {
    if (!this.running) return { ok: false, error: 'machine is not running' }
    const st = this.states.get(cmd.resource)
    if (!st) return { ok: false, error: `resource "${cmd.resource}" not found` }
    if (st.status !== 'ready') return { ok: false, error: `resource is ${st.status}${st.error ? `: ${st.error}` : ''}` }
    const spec = COMMANDS[st.kind]?.[cmd.method]
    if (!spec) return { ok: false, error: `unsupported method "${cmd.method}" for ${st.kind}` }
    const parsed = spec.schema.safeParse(cmd.args ?? {})
    if (!parsed.success) return { ok: false, error: `invalid args: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'args'} ${i.message}`).join('; ')}` }
    try {
      const result = this.run(cmd.resource, st, cmd.method, parsed.data as Record<string, unknown>)
      this.flush()
      return { ok: true, result }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  private attr(name: string, key: string, dflt: number) {
    const r = allResources(this.cfg).find((x) => x.name === name)
    const v = r?.attributes?.[key]
    return typeof v === 'number' ? v : dflt
  }

  private run(name: string, st: RuntimeState, method: string, a: Record<string, unknown>): Record<string, unknown> {
    switch (st.kind) {
      case 'motor': {
        const maxRpm = this.attr(name, 'max_rpm', 100)
        if (method === 'SetPower') {
          const power = a.power as number
          this.goals.set(name, { t: 'motor-power', rpm: power * maxRpm })
          this.set(name, { power, isMoving: power !== 0 })
          return { power }
        }
        if (method === 'GoFor') {
          const rpm = Math.max(-maxRpm, Math.min(maxRpm, a.rpm as number)); const revs = a.revolutions as number
          if (rpm === 0) throw new Error('rpm must be non-zero')
          if (revs === 0) return {}
          const eff = Math.abs(rpm) * Math.sign(rpm) * Math.sign(revs)
          this.goals.set(name, { t: 'motor-gofor', rpm: eff, remaining: Math.abs(revs) })
          this.set(name, { power: eff / maxRpm, rpm: eff, isMoving: true })
          return { rpm: eff, revolutions: revs }
        }
        if (method === 'Stop') { this.goals.delete(name); this.set(name, { power: 0, rpm: 0, isMoving: false }); return {} }
        return { position: st.position }
      }
      case 'servo': {
        const min = this.attr(name, 'min_angle_deg', 0), max = this.attr(name, 'max_angle_deg', 180)
        if (method === 'Move') {
          const angle = a.angle as number
          if (angle < min || angle > max) throw new Error(`angle ${angle} is outside [${min}, ${max}]`)
          this.goals.set(name, { t: 'servo', target: angle })
          this.set(name, { isMoving: angle !== st.angle })
          return {}
        }
        if (method === 'Stop') { this.goals.delete(name); this.set(name, { isMoving: false }); return {} }
        return { angle: st.angle }
      }
      case 'arm': {
        if (method === 'MoveToJointPositions') {
          const to = a.joints as number[]
          if (to.length !== st.joints.length) throw new Error(`expected ${st.joints.length} joints, got ${to.length}`)
          const maxDelta = Math.max(...to.map((v, i) => Math.abs(v - st.joints[i]!)))
          this.goals.set(name, { t: 'arm', from: [...st.joints], to, elapsed: 0, duration: Math.max(0.2, maxDelta / ARM_DEG_PER_SEC) })
          this.set(name, { isMoving: true })
          return {}
        }
        if (method === 'Stop') { this.goals.delete(name); this.set(name, { isMoving: false }); return {} }
        return { joints: st.joints }
      }
      case 'gripper': {
        if (method === 'Stop') { this.goals.delete(name); this.set(name, { state: 'stopped' }); return {} }
        const to = method === 'Open' ? 'open' : 'closed'
        if (st.state === to) return method === 'Grab' ? { grabbed: true } : {}
        this.goals.set(name, { t: 'gripper', to, left: GRIPPER_SECONDS })
        this.set(name, { state: to === 'open' ? 'opening' : 'closing' })
        return method === 'Grab' ? { grabbed: true } : {}
      }
      case 'board': {
        const pin = a.pin as string
        if (method === 'SetGPIO') { this.set(name, { pins: { ...st.pins, [pin]: a.high as boolean } }); return {} }
        return { high: st.pins[pin] ?? false }
      }
      case 'camera': {
        const w = this.attr(name, 'width', 320), h = this.attr(name, 'height', 240)
        const frame = st.frames + 1
        const image = this.fakeImage(name, frame, w, h)
        this.set(name, { frames: frame })
        this.emit({ type: 'observation', observation: { source: name, kind: 'image', value: { ...image, frame }, capturedAt: this.now(), tags: [] } })
        this.log('DEBUG', name, `Frame #${frame} captured (${w}x${h})`)
        return { ...image, frame }
      }
      case 'sensor': {
        const t = this.now()
        const readings = {
          temperature_c: +(36 + 2 * Math.sin(t / 5000)).toFixed(2),
          humidity_pct: +(45 + 10 * Math.sin(t / 7000)).toFixed(1),
          battery_pct: +(86 - ((t / 60000) % 10)).toFixed(1),
        }
        this.set(name, { readings })
        this.emit({ type: 'observation', observation: { source: name, kind: 'reading', value: readings, capturedAt: t, tags: [] } })
        return { readings }
      }
      case 'base': {
        if (method === 'Stop') { this.goals.delete(name); this.set(name, { linear: 0, angular: 0, isMoving: false }); return {} }
        if (method === 'SetVelocity') {
          const linear = a.linear as number, angular = a.angular as number
          this.goals.set(name, { t: 'base', linear, angular })
          this.set(name, { linear, angular, isMoving: linear !== 0 || angular !== 0 })
          return {}
        }
        if (method === 'MoveStraight') {
          const d = a.distance_mm as number, v = a.mm_per_sec as number
          if (d === 0) return {}
          this.goals.set(name, { t: 'base', linear: Math.sign(d) * v, angular: 0, left: Math.abs(d / v) })
          this.set(name, { linear: Math.sign(d) * v, angular: 0, isMoving: true })
          return {}
        }
        const ang = a.angle_deg as number, w = a.deg_per_sec as number
        if (ang === 0) return {}
        this.goals.set(name, { t: 'base', linear: 0, angular: Math.sign(ang) * w, left: Math.abs(ang / w) })
        this.set(name, { linear: 0, angular: Math.sign(ang) * w, isMoving: true })
        return {}
      }
      case 'generic':
        this.set(name, { commands: st.commands + 1 })
        return { ok: true, echo: a.command, handled_by: name }
      default:
        throw new Error('unsupported resource')
    }
  }

  // ---- 시간 진행 ----
  tick(dtMs: number) {
    const dt = dtMs / 1000
    for (const [name, goal] of [...this.goals]) {
      const st = this.states.get(name)
      if (!st) { this.goals.delete(name); continue }
      switch (goal.t) {
        case 'motor-power': if (st.kind === 'motor') {
          const rpm = approach(st.rpm, goal.rpm, MOTOR_ACCEL_RPM_PER_SEC * dt)
          const done = goal.rpm === 0 && Math.abs(rpm) < 0.01
          this.set(name, { rpm: done ? 0 : rpm, position: st.position + (rpm / 60) * dt, isMoving: !done })
          if (done) this.goals.delete(name)
        } break
        case 'motor-gofor': if (st.kind === 'motor') {
          const step = Math.abs(goal.rpm / 60) * dt
          const used = Math.min(step, goal.remaining)
          goal.remaining -= used
          const pos = st.position + Math.sign(goal.rpm) * used
          if (goal.remaining <= 1e-9) {
            this.set(name, { position: pos, rpm: 0, power: 0, isMoving: false })
            this.goals.delete(name)
            this.log('INFO', name, 'GoFor complete', { position: +pos.toFixed(3) })
          } else this.set(name, { position: pos })
        } break
        case 'servo': if (st.kind === 'servo') {
          const angle = approach(st.angle, goal.target, SERVO_DEG_PER_SEC * dt)
          const done = angle === goal.target
          this.set(name, { angle, isMoving: !done })
          if (done) this.goals.delete(name)
        } break
        case 'arm': if (st.kind === 'arm') {
          goal.elapsed += dt
          const k = Math.min(1, goal.elapsed / goal.duration)
          this.set(name, { joints: goal.from.map((f, i) => f + (goal.to[i]! - f) * k), isMoving: k < 1 })
          if (k >= 1) { this.goals.delete(name); this.log('INFO', name, 'MoveToJointPositions complete') }
        } break
        case 'gripper': if (st.kind === 'gripper') {
          goal.left -= dt
          if (goal.left <= 0) { this.set(name, { state: goal.to }); this.goals.delete(name) }
        } break
        case 'base': if (st.kind === 'base') {
          const h = st.heading + goal.angular * dt
          const rad = (h * Math.PI) / 180
          const patch = { heading: h, x: st.x + goal.linear * Math.cos(rad) * dt, y: st.y + goal.linear * Math.sin(rad) * dt }
          if (goal.left !== undefined) {
            goal.left -= dt
            if (goal.left <= 0) { this.set(name, { ...patch, linear: 0, angular: 0, isMoving: false }); this.goals.delete(name); this.log('INFO', name, 'Move complete'); break }
          }
          this.set(name, patch)
        } break
      }
    }
    this.flush()
  }

  // ---- 내부 유틸 ----
  private set(name: string, patch: Record<string, unknown>) {
    const cur = this.states.get(name)
    if (!cur) return
    this.states.set(name, { ...cur, ...patch, updatedAt: this.now() } as RuntimeState)
    this.dirty.add(name)
  }
  private put(name: string, state: RuntimeState) { this.states.set(name, { ...state, updatedAt: this.now() }); this.dirty.add(name) }
  private flush() {
    for (const n of this.dirty) { const s = this.states.get(n); if (s) this.emit({ type: 'state', resource: n, state: s }) }
    this.dirty.clear()
  }
  private emit(e: RuntimeEvent) { for (const l of this.listeners) l(e) }
  private log(level: LogLevel, source: string, message: string, detail?: Record<string, unknown>) {
    this.emit({ type: 'log', level, source, message, detail })
  }

  private fakeImage(name: string, frame: number, w: number, h: number) {
    const hue = (frame * 37) % 360
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},60%,28%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${(frame * 53) % w}" cy="${h / 2}" r="${h / 6}" fill="rgba(255,255,255,.35)"/><text x="12" y="${h - 14}" fill="#fff" font-family="monospace" font-size="${Math.max(10, Math.round(h / 16))}">MOCK ${name} #${frame}</text></svg>`
    return { dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, width: w, height: h }
  }
}
