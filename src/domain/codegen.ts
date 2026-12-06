import { typeOfApi, type ResourceConfig } from './models/config'

/**
 * SDK 예제 생성기 (Connect 화면, Code Sandbox 공용).
 * ⚠ 학습용 예시: 실제 Viam SDK 시그니처는 공식 문서로 확인해야 한다.
 *   Python의 RobotClient 연결부만 공식 문서(build-apps/connect)에서 확인했고 나머지는 미검증이다.
 */
export type Lang = 'python' | 'typescript' | 'go'
export const LANGS: { id: Lang; label: string }[] = [{ id: 'python', label: 'Python' }, { id: 'typescript', label: 'TypeScript' }, { id: 'go', label: 'Go' }]
export interface Step { method: string; args: Record<string, unknown> }
export interface Example { code: string; steps: Step[] }

const words = (n: string) => n.split(/[^A-Za-z0-9]+/).filter(Boolean)
const safe = (s: string) => (/^[0-9]/.test(s) ? `r${s}` : s || 'resource')
export const snake = (n: string) => safe(words(n).map((w) => w.toLowerCase()).join('_'))
export const camel = (n: string) => safe(words(n).map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1) : w.toLowerCase())).join(''))

export const INSTALL: Record<Lang, string> = {
  python: 'pip install viam-sdk',
  typescript: 'npm install @viamrobotics/sdk',
  go: 'go get go.viam.com/rdk',
}

export function connectCode(lang: Lang): string {
  if (lang === 'python') return `from viam.robot.client import RobotClient

async def connect() -> RobotClient:
    opts = RobotClient.Options.with_api_key(
        api_key="<API-KEY>",
        api_key_id="<API-KEY-ID>",
    )
    return await RobotClient.at_address("<MACHINE-ADDRESS>", opts)

machine = await connect()`
  if (lang === 'typescript') return `import { createRobotClient } from '@viamrobotics/sdk';

const machine = await createRobotClient({
  host: '<MACHINE-ADDRESS>',
  credentials: { type: 'api-key', payload: '<API-KEY>', authEntity: '<API-KEY-ID>' },
  signalingAddress: 'https://app.viam.com:443',
});`
  return `machine, err := client.New(ctx, "<MACHINE-ADDRESS>", logger,
    client.WithDialOptions(rpc.WithEntityCredentials("<API-KEY-ID>",
        rpc.Credentials{Type: rpc.CredentialsTypeAPIKey, Payload: "<API-KEY>"})))
if err != nil { return err }
defer machine.Close(ctx)`
}

export function generateExample(r: ResourceConfig, lang: Lang): Example | null {
  const type = typeOfApi(r.api)
  const n = r.name
  const py = snake(n), ts = camel(n)
  const joints = Number(r.attributes?.joints ?? 6)
  const jointVals = Array.from({ length: joints }, (_, i) => (i === 0 ? 30 : 0))
  const gets = (pkg: string, T: string) => ({
    python: `${py} = ${T}.from_robot(machine, "${n}")`,
    typescript: `const ${ts} = new ${T}Client(machine, '${n}');`,
    go: `${ts}, err := ${pkg}.FromRobot(machine, "${n}")\nif err != nil { return err }`,
  })
  const goCall = (c: string) => `if err := ${ts}.${c}; err != nil { return err }`
  const imp = (T: string, mod: string, extra = '') => ({
    python: `from viam.components.${mod} import ${T}${extra}`,
    typescript: `import { ${T}Client } from '@viamrobotics/sdk';`,
    go: `// import "go.viam.com/rdk/components/${mod}"`,
  })

  const build = (mod: string, T: string, lines: Record<Lang, string[]>, steps: Step[], extra = ''): Example => ({
    code: [imp(T, mod, extra)[lang], '', gets(mod, T)[lang], ...lines[lang]].join('\n'),
    steps,
  })

  switch (type) {
    case 'motor': return build('motor', 'Motor', {
      python: [`await ${py}.set_power(0.4)`, `await ${py}.stop()`],
      typescript: [`await ${ts}.setPower(0.4);`, `await ${ts}.stop();`],
      go: [goCall('SetPower(ctx, 0.4, nil)'), goCall('Stop(ctx, nil)')],
    }, [{ method: 'SetPower', args: { power: 0.4 } }, { method: 'Stop', args: {} }])
    case 'servo': return build('servo', 'Servo', {
      python: [`await ${py}.move(90)`], typescript: [`await ${ts}.move(90);`], go: [goCall('Move(ctx, 90, nil)')],
    }, [{ method: 'Move', args: { angle: 90 } }])
    case 'arm': return build('arm', 'Arm', {
      python: [`await ${py}.move_to_joint_positions(JointPositions(values=[${jointVals.join(', ')}]))`],
      typescript: [`await ${ts}.moveToJointPositions({ values: [${jointVals.join(', ')}] });`],
      go: [goCall(`MoveToJointPositions(ctx, referenceframe.FloatsToInputs([]float64{${jointVals.join(', ')}}), nil)`)],
    }, [{ method: 'MoveToJointPositions', args: { joints: jointVals } }], ', JointPositions')
    case 'gripper': return build('gripper', 'Gripper', {
      python: [`await ${py}.open()`, `await ${py}.grab()`], typescript: [`await ${ts}.open();`, `await ${ts}.grab();`],
      go: [goCall('Open(ctx, nil)'), goCall('Grab(ctx, nil)')],
    }, [{ method: 'Open', args: {} }, { method: 'Grab', args: {} }])
    case 'board': return build('board', 'Board', {
      python: [`pin = await ${py}.gpio_pin_by_name("8")`, 'await pin.set(True)'],
      typescript: [`await ${ts}.setGPIO('8', true);`],
      go: [`pin, err := ${ts}.GPIOPinByName("8")`, 'if err != nil { return err }', 'if err := pin.Set(ctx, true, nil); err != nil { return err }'],
    }, [{ method: 'SetGPIO', args: { pin: '8', high: true } }])
    case 'camera': return build('camera', 'Camera', {
      python: [`image = await ${py}.get_image()`], typescript: [`const image = await ${ts}.getImage();`],
      go: [`image, _, err := ${ts}.Image(ctx, "image/jpeg", nil)`, 'if err != nil { return err }'],
    }, [{ method: 'GetImage', args: {} }])
    case 'sensor': return build('sensor', 'Sensor', {
      python: [`readings = await ${py}.get_readings()`], typescript: [`const readings = await ${ts}.getReadings();`],
      go: [`readings, err := ${ts}.Readings(ctx, nil)`, 'if err != nil { return err }'],
    }, [{ method: 'GetReadings', args: {} }])
    case 'base': return build('base', 'Base', {
      python: [`await ${py}.move_straight(distance=500, velocity=200)`], typescript: [`await ${ts}.moveStraight(500, 200);`],
      go: [goCall('MoveStraight(ctx, 500, 200.0, nil)')],
    }, [{ method: 'MoveStraight', args: { distance_mm: 500, mm_per_sec: 200 } }])
    case 'generic': return build('generic', 'Generic', {
      python: [`await ${py}.do_command({"command": "ping"})`], typescript: [`await ${ts}.doCommand({ command: 'ping' });`],
      go: [`_, err = ${ts}.DoCommand(ctx, map[string]interface{}{"command": "ping"})`, 'if err != nil { return err }'],
    }, [{ method: 'DoCommand', args: { command: { command: 'ping' } } }])
    default: return null
  }
}

/** 데이터가 가상임을 드러내는 결정적 Mock 자격증명(실제 키가 아니다). */
function hash(s: string) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } return (h >>> 0).toString(16).padStart(8, '0') }
export function mockCredentials(machineId: string) {
  const h = hash(machineId), h2 = hash(machineId + 'k')
  return {
    address: `mock-${h}.mock.invalid`,
    keyId: `mock-${h}-${h2}-0000-000000000000`,
    key: `mock_${h2}${h}${h2}`,
  }
}
