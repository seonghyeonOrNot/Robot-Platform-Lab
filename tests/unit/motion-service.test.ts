import { describe, expect, it } from 'vitest'
import { ConfigService } from '@/application/services/config-service'
import { FleetService } from '@/application/services/fleet-service'
import { LogService } from '@/application/services/log-service'
import { MotionService } from '@/application/services/motion-service'
import { worldPoses } from '@/domain/graphs/frame'
import { parseConstraints } from '@/domain/motion'
import { CATALOG } from '@/domain/models/catalog'
import { addFrame, addResource, setFrame, setTranslation } from '@/domain/models/config-ops'
import { emptyConfig } from '@/domain/models/config'
import { EventBus } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { createMemoryRuntimeRepository } from '@/repositories/runtime-repository'

const def = (t: string) => CATALOG.find((m) => m.api === `rdk:component:${t}`)!

async function setup() {
  const bus = new EventBus()
  const fleetRepo = createMemoryFleetRepository()
  const fleet = new FleetService(fleetRepo, bus)
  const configs = new ConfigService(createMemoryConfigRepository(), bus)
  const logs = new LogService(createMemoryRuntimeRepository(), bus)
  const motion = new MotionService(fleetRepo, configs, logs, bus, 0) // tickMs=0: 타이머 없음, 수동 tick
  await fleet.seedIfEmpty()
  const org = (await fleet.snapshot()).organizations[0]!
  const loc = await fleet.createLocation(org.id, 'L', null)
  const machine = await fleet.createMachine(loc.id, 'rig')
  const part = (await fleet.snapshot()).parts.find((p) => p.machineId === machine.id)!
  let c = emptyConfig()
  c = addResource(addResource(c, def('arm'), 'arm-1'), def('camera'), 'camera-1')
  c = setTranslation(addFrame(c, 'arm-1'), 'arm-1', { x: 0, y: 0, z: 0 })
  c = setFrame(addFrame(c, 'camera-1'), 'camera-1', { parent: 'arm-1', translation: { x: 0, y: 0, z: 100 } })
  await configs.save(part.id, c, 'scene')
  return { bus, fleet, configs, logs, motion, machine, part }
}

describe('MockMotion', () => {
  it('Offline이면 거부', async () => {
    const { motion, machine } = await setup()
    await expect(motion.move(machine.id, { resource: 'arm-1', destFrame: 'world', pose: { x: 100, y: 0, z: 0 } })).rejects.toThrow(/Online/)
  })

  it('planning → moving → completed, 자식(camera)이 따라가고 Configuration은 불변', async () => {
    const { motion, machine, fleet, configs, part } = await setup()
    await fleet.setStatus(machine.id, 'online')
    const before = JSON.stringify((await configs.load(part.id)).config)
    const s = await motion.move(machine.id, { resource: 'arm-1', destFrame: 'world', pose: { x: 400, y: 0, z: 0 } })
    expect(s.status).toBe('planning')
    motion.tick(300); expect(motion.getState(machine.id).status).toBe('moving')
    motion.tick(1000); const mid = motion.getState(machine.id)
    expect(mid.progress).toBeGreaterThan(0); expect(mid.progress).toBeLessThan(1)
    motion.tick(5000)
    expect(motion.getState(machine.id).status).toBe('completed')
    const { config } = await configs.load(part.id)
    const w = worldPoses(config, motion.getOverrides(machine.id))
    expect(w.get('arm-1')!.p[0]).toBeCloseTo(400, 3)
    expect(w.get('camera-1')!.p).toEqual([400, 0, 100].map((v, i) => expect.closeTo(v, 3) as unknown as number))
    expect(JSON.stringify(config)).toBe(before)
  })

  it('실패: frame 없음 / 작업공간 밖 / 잘못된 constraints', async () => {
    const { motion, machine, fleet, configs, part } = await setup()
    await fleet.setStatus(machine.id, 'online')
    const arm = { resource: 'arm-1', destFrame: 'world', pose: { x: 0, y: 0, z: 0 } }
    expect((await motion.move(machine.id, { ...arm, pose: { x: 9999, y: 0, z: 0 } })).status).toBe('failed')
    expect((await motion.move(machine.id, { ...arm, constraintsText: '{bad' })).message).toMatch(/구문 오류/)
    const c = (await configs.load(part.id)).config
    c.components.push({ name: 'base-1', api: 'rdk:component:base', model: 'rdk:builtin:fake', attributes: {} })
    await configs.save(part.id, c, 'builder')
    expect((await motion.move(machine.id, { ...arm, resource: 'base-1' })).message).toMatch(/frame이 없습니다/)
  })

  it('Stop, 그리고 Offline/설정 저장 시 모션 상태 초기화', async () => {
    const { motion, machine, fleet, configs, part } = await setup()
    await fleet.setStatus(machine.id, 'online')
    await motion.move(machine.id, { resource: 'arm-1', destFrame: 'world', pose: { x: 800, y: 0, z: 0 } })
    motion.tick(300); motion.tick(500)
    await motion.stop(machine.id)
    expect(motion.getState(machine.id).status).toBe('stopped')
    expect(Object.keys(motion.getOverrides(machine.id))).toEqual(['arm-1']) // 멈춘 자리에 남는다
    const c = (await configs.load(part.id)).config
    await configs.save(part.id, setTranslation(c, 'arm-1', { x: 5, y: 0, z: 0 }), 'scene')
    await new Promise((r) => setTimeout(r, 5))
    expect(motion.getOverrides(machine.id)).toEqual({})
    expect(motion.getState(machine.id).status).toBe('idle')
  })

  it('constraints 파싱', () => {
    expect(parseConstraints('')).toMatchObject({ ok: true })
    expect(parseConstraints('{"max_speed_mm_s": 50, "x": 1}')).toMatchObject({ ok: true, value: { max_speed_mm_s: 50 } })
    expect(parseConstraints('[]').ok).toBe(false)
  })
})
