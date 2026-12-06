import { describe, expect, it } from 'vitest'
import { ConfigService } from '@/application/services/config-service'
import { DataService } from '@/application/services/data-service'
import { FleetService } from '@/application/services/fleet-service'
import { ObservationService } from '@/application/services/observation-service'
import { PENDING_MS, RUNNING_MS, TrainingService } from '@/application/services/training-service'
import { RegistryService } from '@/application/services/registry-service'
import { filterObservations } from '@/domain/data-filter'
import { trainabilityError } from '@/domain/models/data'
import { emptyConfig } from '@/domain/models/config'
import { validateConfig } from '@/domain/validation/config'
import { EventBus, type AppEvent } from '@/events/bus'
import { createMemoryConfigRepository } from '@/repositories/config-repository'
import { createMemoryDataRepository } from '@/repositories/data-repository'
import { createMemoryFleetRepository } from '@/repositories/fleet-repository'
import { createMemoryRuntimeRepository } from '@/repositories/runtime-repository'

async function setup() {
  const bus = new EventBus(); const events: AppEvent[] = []; bus.subscribe((e) => events.push(e))
  const fleetRepo = createMemoryFleetRepository()
  const dataRepo = createMemoryDataRepository()
  let t = 1_000_000; const now = () => t
  const fleet = new FleetService(fleetRepo, bus)
  const configs = new ConfigService(createMemoryConfigRepository(), bus)
  const obs = new ObservationService(createMemoryRuntimeRepository(), bus)
  const data = new DataService(dataRepo, obs, bus, now)
  const training = new TrainingService(dataRepo, data, bus, now, 0) // 타이머 없음
  const registry = new RegistryService(dataRepo, configs, fleetRepo)
  await fleet.seedIfEmpty()
  const org = (await fleet.snapshot()).organizations[0]!
  const loc = await fleet.createLocation(org.id, 'L', null)
  const machine = await fleet.createMachine(loc.id, 'rig')
  const part = (await fleet.snapshot()).parts.find((p) => p.machineId === machine.id)!
  const img = (i: number) => obs.record({ machineId: machine.id, source: 'camera-1', kind: 'image', value: { dataUrl: `x${i}` }, capturedAt: t + i, tags: [] })
  const run = async (ms: number) => { t += ms; await training.tick() }
  return { bus, events, fleet, configs, obs, data, training, registry, machine, part, img, run, advance: (ms: number) => { t += ms } }
}

async function labeledDataset(s: Awaited<ReturnType<typeof setup>>, kind: 'classification' | 'detection' = 'classification') {
  const ds = await s.data.createDataset('cups', kind)
  const imgs = [0, 1, 2, 3, 4, 5].map((i) => s.img(i))
  await s.data.addObservations(ds.id, imgs.map((o) => o.id))
  for (const [i, o] of imgs.entries()) {
    if (kind === 'classification') await s.data.setClassification(o.id, i % 2 ? 'cup' : 'bottle')
    else await s.data.addBox(o.id, 'cup', { x: 0.1, y: 0.1, w: 0.4, h: 0.4 })
  }
  return { ds, imgs }
}

describe('Data / Dataset', () => {
  it('이미지만 Dataset에 들어가고 중복·센서값은 건너뛴다 (시나리오 11)', async () => {
    const s = await setup()
    const ds = await s.data.createDataset('d1', 'classification')
    const a = s.img(1)
    const r = s.obs.record({ machineId: s.machine.id, source: 'sensor-1', kind: 'reading', value: { t: 1 }, capturedAt: 1, tags: [] })
    expect(await s.data.addObservations(ds.id, [a.id, r.id])).toEqual({ added: 1, skipped: 1 })
    expect(await s.data.addObservations(ds.id, [a.id])).toEqual({ added: 0, skipped: 1 })
    expect((await s.data.items(ds.id)).length).toBe(1)
    await s.data.removeItem(ds.id, a.id)
    expect((await s.data.items(ds.id)).length).toBe(0)
    await expect(s.data.createDataset('d1', 'detection')).rejects.toThrow(/이미/)
  })

  it('라벨: 분류는 이미지당 1개(교체), bbox는 여러 개, 센서 값에는 불가', async () => {
    const s = await setup()
    const a = s.img(1)
    await s.data.setClassification(a.id, 'cup'); await s.data.setClassification(a.id, 'bottle')
    expect((await s.data.annotations(a.id)).filter((x) => x.type === 'classification').map((x) => x.label)).toEqual(['bottle'])
    await s.data.addBox(a.id, 'cup', { x: 0.1, y: 0.1, w: 0.3, h: 0.3 }); await s.data.addBox(a.id, 'cup', { x: 0.5, y: 0.5, w: 0.9, h: 0.9 })
    const boxes = (await s.data.annotations(a.id)).filter((x) => x.type === 'bbox')
    expect(boxes.length).toBe(2)
    expect(boxes.every((b) => b.type === 'bbox' && b.box.x + b.box.w <= 1.0001)).toBe(true) // 경계 보정
    await expect(s.data.addBox(a.id, 'x', { x: 0, y: 0, w: 0.001, h: 0.5 })).rejects.toThrow(/작습니다/)
    const r = s.obs.record({ machineId: s.machine.id, source: 's', kind: 'reading', value: {}, capturedAt: 1, tags: [] })
    await expect(s.data.setClassification(r.id, 'x')).rejects.toThrow(/이미지/)
  })

  it('필터: 컴포넌트·종류·기간·태그·라벨 여부', async () => {
    const s = await setup()
    const a = s.img(1); const b = s.obs.record({ machineId: s.machine.id, source: 'sensor-1', kind: 'reading', value: {}, capturedAt: 5, tags: [] })
    await s.obs.setTags(a.id, ['kitchen', 'Cup'])
    const all = await s.obs.list()
    expect(filterObservations(all, { kind: 'image' }, 2_000_000).map((o) => o.id)).toEqual([a.id])
    expect(filterObservations(all, { source: 'sensor-1' }, 2_000_000).map((o) => o.id)).toEqual([b.id])
    expect(filterObservations(await s.obs.list(), { tag: 'cup' }, 2_000_000).length).toBe(1)
    expect(filterObservations(all, { withinMs: 1000 }, 1_000_000 + 1).map((o) => o.id)).toEqual([a.id])
    expect(filterObservations(all, { labeled: 'no' }, 0, new Set()).length).toBe(2)
  })
})

describe('Mock Training (시나리오 12)', () => {
  it('학습 가능성 규칙', () => {
    expect(trainabilityError('classification', 2, ['a', 'b'], 0)).toMatch(/최소 4장/)
    expect(trainabilityError('classification', 6, ['a'], 0)).toMatch(/최소 2종/)
    expect(trainabilityError('detection', 6, [], 0)).toMatch(/bounding box/)
    expect(trainabilityError('classification', 6, ['a', 'b'], 0)).toBeNull()
  })

  it('라벨이 부족하면 Job 생성 자체가 거부된다', async () => {
    const s = await setup()
    const ds = await s.data.createDataset('d', 'classification')
    await s.data.addObservations(ds.id, [0, 1, 2, 3].map((i) => s.img(i).id))
    await expect(s.training.create(ds.id, { modelName: 'm' })).rejects.toThrow(/라벨|tag/)
  })

  it('pending → running → completed, 가상 지표와 Registry 모델 등록', async () => {
    const s = await setup()
    const { ds } = await labeledDataset(s)
    const job = await s.training.create(ds.id, { modelName: 'cup-cls' })
    expect(job.status).toBe('pending'); expect(job.version).toBe('1.0.0')
    await s.run(PENDING_MS); expect((await s.training.jobs())[0]!.status).toBe('running')
    await s.run(RUNNING_MS / 2); const mid = (await s.training.jobs())[0]!
    expect(mid.status).toBe('running'); expect(mid.progress).toBeGreaterThan(0.3)
    await s.run(RUNNING_MS)
    const done = (await s.training.jobs())[0]!
    expect(done.status).toBe('completed'); expect(done.metrics?.accuracy).toBeGreaterThan(0.7)
    expect(done.modelId).toBeTruthy()
    expect(s.events.some((e) => e.type === 'model.registered')).toBe(true)
    const items = await s.registry.search('cup', 'model')
    expect(items.map((i) => i.id)).toEqual(['model:cup-cls'])
    // 같은 이름으로 다시 학습하면 버전이 올라간다
    const j2 = await s.training.create(ds.id, { modelName: 'cup-cls' })
    expect(j2.version).toBe('1.0.1')
  })

  it('오류 주입 실패 / 학습 중 Dataset 변경 실패 / 중복 실행 거부', async () => {
    const s = await setup()
    const { ds, imgs } = await labeledDataset(s)
    await s.training.create(ds.id, { modelName: 'bad', forceFail: true })
    await expect(s.training.create(ds.id, { modelName: 'other' })).rejects.toThrow(/진행 중/)
    await s.run(PENDING_MS); await s.run(RUNNING_MS)
    const failed = (await s.training.jobs())[0]!
    expect(failed.status).toBe('failed'); expect(failed.error).toMatch(/오류 주입/)
    expect((await s.registry.items()).some((i) => i.kind === 'model')).toBe(false) // 실패하면 모델 없음

    await s.training.create(ds.id, { modelName: 'ok' })
    await s.run(PENDING_MS)
    for (const o of imgs.slice(0, 3)) await s.data.removeItem(ds.id, o.id) // 학습 도중 이미지 제거
    await s.run(RUNNING_MS)
    const j = (await s.training.jobs())[0]!
    expect(j.status).toBe('failed'); expect(j.error).toMatch(/Dataset이 변경/)
  })

  it('detection Dataset은 bbox로 학습하며 지표는 mAP', async () => {
    const s = await setup()
    const { ds } = await labeledDataset(s, 'detection')
    await s.training.create(ds.id, { modelName: 'cup-det' })
    await s.run(PENDING_MS); await s.run(RUNNING_MS)
    expect((await s.training.jobs())[0]!.metrics?.map).toBeGreaterThan(0.5)
  })
})

describe('Registry → Add to Machine', () => {
  it('모듈 추가: modules[] + 리소스 생성, 버전 고정/최신, 새 revision(source=registry)', async () => {
    const s = await setup()
    const r = await s.registry.addToMachine(s.machine.id, 'mock-labs:thermo', { version: null })
    expect(r.added).toEqual(['sensor-1'])
    const { config, version } = await s.configs.load(s.part.id)
    expect(config.modules).toEqual([{ type: 'registry', name: 'thermo', module_id: 'mock-labs:thermo', version: 'latest' }])
    expect(config.components[0]).toMatchObject({ name: 'sensor-1', model: 'mock-labs:thermo:dht' })
    expect(validateConfig(config).filter((i) => i.severity === 'error' || i.code === 'MODULE_MISSING')).toEqual([])
    expect((await s.configs.revisions(s.part.id)).some((rv) => rv.source === 'registry')).toBe(true)
    // 같은 모듈을 버전 고정으로 다시 → 모듈 항목은 갱신, 리소스는 새 이름
    const r2 = await s.registry.addToMachine(s.machine.id, 'mock-labs:thermo', { version: '0.2.0' })
    expect(r2.moduleChange).toBe('updated'); expect(r2.added).toEqual(['sensor-2'])
    expect((await s.configs.load(s.part.id)).config.modules.length).toBe(1)
    expect(version).toBeGreaterThan(0)
    await expect(s.registry.addToMachine(s.machine.id, 'mock-labs:thermo', { version: '9.9.9' })).rejects.toThrow(/없습니다/)
  })

  it('modules[] 없이 모듈 모델만 쓰면 MODULE_MISSING 경고', async () => {
    const c = emptyConfig()
    c.components.push({ name: 'sensor-1', api: 'rdk:component:sensor', model: 'mock-labs:thermo:dht', attributes: {} })
    expect(validateConfig(c).some((i) => i.code === 'MODULE_MISSING')).toBe(true)
  })

  it('학습한 Model → mlmodel 서비스로 추가', async () => {
    const s = await setup()
    const { ds } = await labeledDataset(s)
    await s.training.create(ds.id, { modelName: 'cup-cls' }); await s.run(PENDING_MS); await s.run(RUNNING_MS)
    const r = await s.registry.addToMachine(s.machine.id, 'model:cup-cls', { version: '1.0.0' })
    expect(r.added).toEqual(['mlmodel-1'])
    const { config } = await s.configs.load(s.part.id)
    expect(config.services[0]).toMatchObject({ api: 'rdk:service:mlmodel', attributes: { model_id: 'me:cup-cls', model_version: '1.0.0' } })
    expect(validateConfig(config).filter((i) => i.severity === 'error')).toEqual([])
  })
})
