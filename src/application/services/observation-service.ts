import type { Observation } from '@/domain/models/runtime'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { RuntimeRepository } from '@/repositories/runtime-repository'

/** Observation(이미지/센서 값) 저장. Phase 5의 Data 화면이 이 저장소를 읽는다. */
export class ObservationService {
  private chain: Promise<unknown> = Promise.resolve()
  constructor(private repo: RuntimeRepository, private bus: EventBus) {}
  record(o: Omit<Observation, 'id'>): Observation {
    const obs: Observation = { id: newId('obs'), ...o }
    this.chain = this.chain.then(() => this.repo.observations.put(obs))
    this.bus.emit({ type: 'observation.captured', observation: obs })
    return obs
  }
  async list(machineId?: string) {
    await this.chain
    return (await this.repo.observations.all()).filter((o) => !machineId || o.machineId === machineId).sort((a, b) => b.capturedAt - a.capturedAt)
  }
  async get(id: string) { await this.chain; return this.repo.observations.get(id) }
  /** 태그 수정 등. Observation 값(value)은 불변이고 tags만 바뀐다. */
  async setTags(id: string, tags: string[]) {
    await this.chain
    const o = await this.repo.observations.get(id)
    if (!o) return undefined
    const next = { ...o, tags: [...new Set(tags.map((t) => t.trim()).filter(Boolean))] }
    await this.repo.observations.put(next)
    this.bus.emit({ type: 'observation.updated', id })
    return next
  }
  async purgeMachine(machineId: string) {
    await this.chain
    for (const o of (await this.repo.observations.all()).filter((o) => o.machineId === machineId)) await this.repo.observations.delete(o.id)
  }
}
