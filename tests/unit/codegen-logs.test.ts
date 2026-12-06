import { describe, expect, it } from 'vitest'
import { INSTALL, camel, connectCode, generateExample, mockCredentials, snake, type Lang } from '@/domain/codegen'
import { compileKeyword, filterLogs, toCsv, toJson, type LogFilters } from '@/domain/log-filter'
import type { LogEvent } from '@/domain/models/runtime'
import type { ResourceConfig } from '@/domain/models/config'

const res = (type: string, name: string, attributes: Record<string, unknown> = {}): ResourceConfig => ({ name, api: `rdk:component:${type}`, model: 'rdk:builtin:fake', attributes })

describe('codegen (Connect reflects Configure)', () => {
  it('uses the configured resource name in every language', () => {
    const r = res('motor', 'left-motor-1')
    for (const lang of ['python', 'typescript', 'go'] as Lang[]) expect(generateExample(r, lang)!.code).toContain('left-motor-1')
    expect(generateExample(r, 'python')!.code).toContain('left_motor_1 = Motor.from_robot(machine, "left-motor-1")')
    expect(generateExample(r, 'typescript')!.code).toContain('new MotorClient(machine, \'left-motor-1\')')
  })
  it('produces executable virtual steps that match the shown code', () => {
    const ex = generateExample(res('motor', 'motor-1'), 'python')!
    expect(ex.steps).toEqual([{ method: 'SetPower', args: { power: 0.4 } }, { method: 'Stop', args: {} }])
    expect(ex.code).toContain('set_power(0.4)')
  })
  it('arm example follows the joints attribute', () => {
    const ex = generateExample(res('arm', 'arm-1', { joints: 4 }), 'python')!
    expect(ex.steps[0]!.args.joints).toEqual([30, 0, 0, 0])
  })
  it('covers all component types and returns null for services', () => {
    for (const t of ['motor', 'servo', 'arm', 'gripper', 'board', 'camera', 'sensor', 'base', 'generic']) expect(generateExample(res(t, `${t}-1`), 'go')).not.toBeNull()
    expect(generateExample({ name: 'builtin-x', api: 'rdk:service:motion', model: 'rdk:builtin:builtin', attributes: {} }, 'python')).toBeNull()
  })
  it('identifier helpers and placeholders', () => {
    expect(snake('motor-1')).toBe('motor_1'); expect(camel('left-motor-1')).toBe('leftMotor1'); expect(camel('1abc')).toBe('r1abc')
    expect(connectCode('python')).toContain('<API-KEY>'); expect(INSTALL.python).toBe('pip install viam-sdk')
  })
  it('mock credentials are deterministic, obviously fake, and never in sample code', () => {
    const a = mockCredentials('mach_1'), b = mockCredentials('mach_1')
    expect(a).toEqual(b)
    expect(a.address.endsWith('.mock.invalid')).toBe(true)
    expect(connectCode('python')).not.toContain(a.key)
  })
})

describe('log filtering & export', () => {
  const L = (o: Partial<LogEvent>): LogEvent => ({ id: Math.random().toString(), machineId: 'm', partId: null, ts: 1000, level: 'INFO', source: 'runtime', message: 'msg', ...o })
  const base: LogFilters = { levels: ['INFO', 'WARN', 'ERROR'], keyword: '', regex: false, source: '', rangeMs: null, frozenAt: null, now: 100_000 }
  const logs = [L({ ts: 1, level: 'DEBUG', message: 'frame' }), L({ ts: 2, message: 'SetPower: 0.4', source: 'motor-1' }), L({ ts: 3, level: 'ERROR', message: 'Read timeout', source: 'sensor-1' }), L({ ts: 99_000, level: 'WARN', message: 'late' })]

  it('filters by level (DEBUG hidden by default), source, keyword', () => {
    expect(filterLogs(logs, base)).toHaveLength(3)
    expect(filterLogs(logs, { ...base, levels: ['DEBUG'] })).toHaveLength(1)
    expect(filterLogs(logs, { ...base, source: 'motor-1' }).map((l) => l.message)).toEqual(['SetPower: 0.4'])
    expect(filterLogs(logs, { ...base, keyword: 'TIMEOUT' })).toHaveLength(1) // 대소문자 무시
  })
  it('keyword also matches the source name', () => {
    expect(filterLogs(logs, { ...base, keyword: 'sensor-1' })).toHaveLength(1)
  })
  it('regex mode, with graceful handling of invalid patterns', () => {
    expect(filterLogs(logs, { ...base, keyword: 'Set(Power|Speed)', regex: true })).toHaveLength(1)
    const bad = compileKeyword('(', true)
    expect(bad.error).toBeTruthy()
    expect(filterLogs(logs, { ...base, keyword: '(', regex: true })).toHaveLength(0)
  })
  it('time range and pause (frozenAt)', () => {
    expect(filterLogs(logs, { ...base, rangeMs: 5000 }).map((l) => l.message)).toEqual(['late'])
    expect(filterLogs(logs, { ...base, frozenAt: 50 }).map((l) => l.ts)).toEqual([2, 3])
  })
  it('exports JSON and CSV (quotes escaped)', () => {
    expect(JSON.parse(toJson([logs[1]!]))[0]).toMatchObject({ message: 'SetPower: 0.4', source: 'motor-1' })
    const csv = toCsv([L({ message: 'say "hi", ok' })])
    expect(csv.split('\n')[0]).toBe('time,level,source,message,detail')
    expect(csv).toContain('"say ""hi"", ok"')
  })
})
