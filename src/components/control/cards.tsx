'use client'
import { useState } from 'react'
import { CardShell, Readout, useRun, type CardProps } from './card-shell'
import { useRuntimeStore } from '@/stores/runtime-store'

const num = (v: number, d = 1) => v.toFixed(d)
const Slider = ({ label, value, min, max, step, onChange, unit = '' }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) => (
  <label className="block text-xs"><span className="mb-1 flex justify-between"><span className="font-medium text-muted">{label}</span><span className="font-mono">{value}{unit}</span></span>
    <input type="range" className="w-full" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>
)
const Btns = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap gap-2">{children}</div>

export function MotorCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const [power, setPower] = useState(0.4), [rpm, setRpm] = useState(60), [revs, setRevs] = useState(1)
  const s = p.state?.kind === 'motor' ? p.state : null
  return <CardShell {...p}>
    <Slider label="Power" value={power} min={-1} max={1} step={0.05} onChange={setPower} />
    <Btns><button className="btn btn-primary" onClick={() => run('SetPower', { power })}>Run</button><button className="btn" onClick={() => run('Stop')}>Stop</button></Btns>
    <div className="flex items-end gap-2">
      <label className="flex-1 text-xs"><span className="text-muted">rpm</span><input type="number" aria-label="GoFor rpm" className="input" value={rpm} onChange={(e) => setRpm(Number(e.target.value))} /></label>
      <label className="flex-1 text-xs"><span className="text-muted">revolutions</span><input type="number" aria-label="GoFor revolutions" className="input" value={revs} onChange={(e) => setRevs(Number(e.target.value))} /></label>
      <button className="btn" onClick={() => run('GoFor', { rpm, revolutions: revs })}>Go for</button>
    </div>
    {s && <Readout items={[['state', s.isMoving ? 'running' : 'stopped'], ['power', `${Math.round(s.power * 100)}%`], ['rpm', num(s.rpm)], ['position', `${num(s.position, 2)} rev`]]} />}
  </CardShell>
}

export function ServoCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const min = Number(p.resource.attributes.min_angle_deg ?? 0), max = Number(p.resource.attributes.max_angle_deg ?? 180)
  const [angle, setAngle] = useState(Math.round((min + max) / 2))
  const s = p.state?.kind === 'servo' ? p.state : null
  return <CardShell {...p}>
    <Slider label="Angle" value={angle} min={min} max={max} step={1} unit="°" onChange={setAngle} />
    <Btns><button className="btn btn-primary" onClick={() => run('Move', { angle })}>Move</button><button className="btn" onClick={() => run('Stop')}>Stop</button></Btns>
    {s && <Readout items={[['state', s.isMoving ? 'moving' : 'idle'], ['angle', `${num(s.angle)}°`]]} />}
  </CardShell>
}

export function ArmCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const n = Number(p.resource.attributes.joints ?? 6)
  const [target, setTarget] = useState<number[]>(() => new Array(n).fill(0))
  const s = p.state?.kind === 'arm' ? p.state : null
  return <CardShell {...p}>
    {target.map((v, i) => <Slider key={i} label={`Joint ${i + 1}`} value={v} min={-180} max={180} step={1} unit="°" onChange={(x) => setTarget((t) => t.map((y, j) => (j === i ? x : y)))} />)}
    <Btns><button className="btn btn-primary" onClick={() => run('MoveToJointPositions', { joints: target })}>Move</button><button className="btn" onClick={() => run('Stop')}>Stop</button></Btns>
    {s && <Readout items={[['state', s.isMoving ? 'moving' : 'idle'], ['joints', `[${s.joints.map((j) => Math.round(j)).join(', ')}]`]]} />}
  </CardShell>
}

export function GripperCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const s = p.state?.kind === 'gripper' ? p.state : null
  return <CardShell {...p}>
    <Btns><button className="btn" onClick={() => run('Open')}>Open</button><button className="btn btn-primary" onClick={() => run('Grab')}>Grab</button><button className="btn" onClick={() => run('Stop')}>Stop</button></Btns>
    {s && <Readout items={[['state', s.state]]} />}
  </CardShell>
}

export function BoardCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const [pin, setPin] = useState('8')
  const s = p.state?.kind === 'board' ? p.state : null
  const last = useRuntimeStore((st) => st.results[p.machineId]?.[p.resource.name])
  return <CardShell {...p}>
    <label className="block text-xs"><span className="text-muted">GPIO pin</span><input aria-label="GPIO pin" className="input" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
    <Btns>
      <button className="btn btn-primary" onClick={() => run('SetGPIO', { pin, high: true })}>Set HIGH</button>
      <button className="btn" onClick={() => run('SetGPIO', { pin, high: false })}>Set LOW</button>
      <button className="btn" onClick={() => run('GetGPIO', { pin })}>Get</button>
    </Btns>
    {last && 'high' in last && <p className="text-xs">pin {pin} = <b>{last.high ? 'HIGH' : 'LOW'}</b></p>}
    {s && <Readout items={Object.entries(s.pins).length ? Object.entries(s.pins).map(([k, v]) => [`pin ${k}`, v ? 'HIGH' : 'LOW'] as [string, string]) : [['pins', '(없음)']]} />}
  </CardShell>
}

export function CameraCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const last = useRuntimeStore((st) => st.results[p.machineId]?.[p.resource.name])
  const s = p.state?.kind === 'camera' ? p.state : null
  return <CardShell {...p}>
    <button className="btn btn-primary" onClick={() => run('GetImage')}>Capture</button>
    {typeof last?.dataUrl === 'string' ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={last.dataUrl} alt={`${p.resource.name} 최근 프레임`} className="w-full rounded border border-line" />
    ) : <div className="flex h-32 items-center justify-center rounded border border-dashed border-line text-xs text-muted">아직 캡처한 이미지가 없습니다</div>}
    {s && <Readout items={[['frames captured', s.frames]]} />}
    <p className="text-[11px] text-muted">캡처한 이미지는 Observation으로 저장됩니다(Data 화면은 Phase 5).</p>
  </CardShell>
}

export function SensorCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const s = p.state?.kind === 'sensor' ? p.state : null
  return <CardShell {...p}>
    <button className="btn btn-primary" onClick={() => run('GetReadings')}>Get readings</button>
    {s?.readings ? <Readout items={Object.entries(s.readings).map(([k, v]) => [k, String(v)] as [string, string])} /> : <p className="text-xs text-muted">아직 측정값이 없습니다</p>}
  </CardShell>
}

export function BaseCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const [speed, setSpeed] = useState(200)
  const s = p.state?.kind === 'base' ? p.state : null
  const pad = (label: string, linear: number, angular: number) => <button className="btn justify-center" aria-label={label} onClick={() => run('SetVelocity', { linear, angular })}>{label}</button>
  return <CardShell {...p}>
    <Slider label="Speed" value={speed} min={50} max={500} step={10} unit=" mm/s" onChange={setSpeed} />
    <div className="grid grid-cols-3 gap-2">
      <span />{pad('↑', speed, 0)}<span />
      {pad('←', 0, 45)}<button className="btn justify-center btn-danger" onClick={() => run('Stop')}>Stop</button>{pad('→', 0, -45)}
      <span />{pad('↓', -speed, 0)}<span />
    </div>
    <button className="btn" onClick={() => run('MoveStraight', { distance_mm: 500, mm_per_sec: speed })}>Move 500 mm</button>
    {s && <Readout items={[['state', s.isMoving ? 'moving' : 'idle'], ['x / y', `${num(s.x, 0)} / ${num(s.y, 0)} mm`], ['heading', `${num(s.heading, 0)}°`]]} />}
  </CardShell>
}

export function GenericCard(p: CardProps) {
  const run = useRun(p.machineId, p.resource.name)
  const [text, setText] = useState('{\n  "command": "ping"\n}')
  const [err, setErr] = useState<string | null>(null)
  const last = useRuntimeStore((st) => st.results[p.machineId]?.[p.resource.name])
  const send = () => {
    try { const v = JSON.parse(text); setErr(null); void run('DoCommand', { command: v }) } catch (e) { setErr(`JSON 오류: ${(e as Error).message}`) }
  }
  return <CardShell {...p}>
    <textarea aria-label="DoCommand JSON" className="input h-24 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
    {err && <p className="text-xs text-err">{err}</p>}
    <button className="btn btn-primary" onClick={send}>DoCommand</button>
    {last && <pre className="overflow-auto rounded bg-bg p-2 text-xs">{JSON.stringify(last, null, 2)}</pre>}
  </CardShell>
}

/** 리소스 유형 → 카드. 새 컴포넌트 유형은 여기에 한 줄을 추가하면 Control에 자동으로 나타난다. */
export const CARD_REGISTRY: Record<string, (p: CardProps) => React.ReactElement> = {
  motor: MotorCard, servo: ServoCard, arm: ArmCard, gripper: GripperCard, board: BoardCard,
  camera: CameraCard, sensor: SensorCard, base: BaseCard, generic: GenericCard,
}
