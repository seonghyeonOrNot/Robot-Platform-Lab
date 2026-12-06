import { z } from 'zod'

/**
 * 리소스 유형별 명령 스펙(메서드명은 Viam 컴포넌트 API를 본뜬 학습용 목록).
 * Control 카드, Code Sandbox, MockRuntime이 모두 같은 스펙을 쓴다.
 */
export interface CommandSpec { schema: z.ZodType<Record<string, unknown>>; describe: (a: Record<string, unknown>) => string }
const none = z.object({})
const spec = <T extends z.ZodType>(schema: T, describe: (a: z.infer<T>) => string): CommandSpec =>
  ({ schema: schema as unknown as CommandSpec['schema'], describe: describe as unknown as CommandSpec['describe'] })

export const COMMANDS: Record<string, Record<string, CommandSpec>> = {
  motor: {
    SetPower: spec(z.object({ power: z.number().min(-1).max(1) }), (a) => `SetPower: ${a.power}`),
    GoFor: spec(z.object({ rpm: z.number(), revolutions: z.number() }), (a) => `GoFor: ${a.rpm} rpm × ${a.revolutions} rev`),
    Stop: spec(none, () => 'Stop'),
    GetPosition: spec(none, () => 'GetPosition'),
  },
  servo: {
    Move: spec(z.object({ angle: z.number() }), (a) => `Move: ${a.angle}°`),
    GetPosition: spec(none, () => 'GetPosition'),
    Stop: spec(none, () => 'Stop'),
  },
  arm: {
    MoveToJointPositions: spec(z.object({ joints: z.array(z.number()).min(1) }), (a) => `MoveToJointPositions: [${a.joints.map((j) => Math.round(j)).join(', ')}]`),
    GetJointPositions: spec(none, () => 'GetJointPositions'),
    Stop: spec(none, () => 'Stop'),
  },
  gripper: { Open: spec(none, () => 'Open'), Grab: spec(none, () => 'Grab'), Stop: spec(none, () => 'Stop') },
  board: {
    GetGPIO: spec(z.object({ pin: z.string().min(1) }), (a) => `GetGPIO: pin ${a.pin}`),
    SetGPIO: spec(z.object({ pin: z.string().min(1), high: z.boolean() }), (a) => `SetGPIO: pin ${a.pin} = ${a.high ? 'HIGH' : 'LOW'}`),
  },
  camera: { GetImage: spec(none, () => 'GetImage') },
  sensor: { GetReadings: spec(none, () => 'GetReadings') },
  base: {
    MoveStraight: spec(z.object({ distance_mm: z.number(), mm_per_sec: z.number().positive() }), (a) => `MoveStraight: ${a.distance_mm} mm @ ${a.mm_per_sec} mm/s`),
    Spin: spec(z.object({ angle_deg: z.number(), deg_per_sec: z.number().positive() }), (a) => `Spin: ${a.angle_deg}° @ ${a.deg_per_sec}°/s`),
    SetVelocity: spec(z.object({ linear: z.number(), angular: z.number() }), (a) => `SetVelocity: ${a.linear} mm/s, ${a.angular}°/s`),
    Stop: spec(none, () => 'Stop'),
  },
  generic: { DoCommand: spec(z.object({ command: z.record(z.string(), z.unknown()) }), (a) => `DoCommand: ${JSON.stringify(a.command)}`) },
}

export const describeCommand = (kind: string, method: string, args: Record<string, unknown>) =>
  COMMANDS[kind]?.[method]?.describe(args) ?? method
