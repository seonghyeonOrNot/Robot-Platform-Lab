import { describe, expect, it } from 'vitest'
import { AssetService } from '@/application/services/asset-service'
import { createMemoryAssetRepository } from '@/repositories/asset-repository'
import { EventBus } from '@/events/bus'
import type { Visual } from '@/domain/mjcf'

const v = (file: string): Visual => ({ file, pos: [0, 0, 0], quat: [1, 0, 0, 0] })
const buf = (n: number) => new Uint8Array([n, n]).buffer

describe('AssetService', () => {
  it('Visual 목록과 STL을 저장하고, 대소문자 다른 파일명도 찾는다. 없는 파일은 missing으로 알린다', async () => {
    const svc = new AssetService(createMemoryAssetRepository())
    const r = await svc.saveVisuals({ partId: 'p1', source: 'x.xml', visuals: { a: [v('Foot.stl')], b: [v('gone.stl')] }, files: new Map([['foot.stl', buf(7)]]) })
    expect(r.savedFiles).toEqual(['Foot.stl']); expect(r.missingFiles).toEqual(['gone.stl'])
    expect(new Uint8Array((await svc.getMesh('p1', 'Foot.stl'))!)[0]).toBe(7)
    expect((await svc.getVisualSet('p1'))!.visuals.a).toHaveLength(1)
  })
  it('다시 가져오면 이전 자산을 교체하고, Part별로 분리된다', async () => {
    const svc = new AssetService(createMemoryAssetRepository())
    await svc.saveVisuals({ partId: 'p1', source: 'a', visuals: { a: [v('old.stl')] }, files: new Map([['old.stl', buf(1)]]) })
    await svc.saveVisuals({ partId: 'p2', source: 'a', visuals: { a: [v('p2.stl')] }, files: new Map([['p2.stl', buf(2)]]) })
    await svc.saveVisuals({ partId: 'p1', source: 'b', visuals: { a: [v('new.stl')] }, files: new Map([['new.stl', buf(3)]]) })
    expect(await svc.getMesh('p1', 'old.stl')).toBeUndefined()
    expect(await svc.getMesh('p1', 'new.stl')).toBeDefined()
    expect(await svc.getMesh('p2', 'p2.stl')).toBeDefined()
  })
  it('Machine이 삭제되면 그 Part의 자산을 지운다', async () => {
    const bus = new EventBus(); const svc = new AssetService(createMemoryAssetRepository(), bus)
    await svc.saveVisuals({ partId: 'p1', source: 'a', visuals: { a: [v('f.stl')] }, files: new Map([['f.stl', buf(1)]]) })
    bus.emit({ type: 'machine.deleted', id: 'm1', partIds: ['p1'] })
    await new Promise((r) => setTimeout(r, 10))
    expect(await svc.getVisualSet('p1')).toBeUndefined(); expect(await svc.getMesh('p1', 'f.stl')).toBeUndefined()
  })
})
