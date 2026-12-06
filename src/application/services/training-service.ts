import { MIN_IMAGES, mockMetrics, nextPatch, trainabilityError, compareSemver, type MlModel, type TrainingJob } from '@/domain/models/data'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { DataRepository } from '@/repositories/data-repository'
import type { DataService } from './data-service'

/** Mock 시간표(ms). 실제 학습은 하지 않는다. */
export const PENDING_MS = 1200
export const RUNNING_MS = 6000

/**
 * Mock Training. 상태 기계: pending → running → completed | failed.
 * 진행은 "벽시계 시간"으로 계산하므로 새로고침 후에도 이어진다(Job은 영속, 타이머는 휘발).
 * 완료 시 MlModel을 만들어 Registry에 노출한다(model.registered).
 */
export class TrainingService {
  private timer: ReturnType<typeof setInterval> | null = null
  constructor(private repo: DataRepository, private data: DataService, private bus: EventBus, private now: () => number = Date.now, private tickMs = 300) {}

  async jobs(): Promise<TrainingJob[]> { return (await this.repo.jobs.all()).sort((a, b) => b.createdAt - a.createdAt) }
  async models(): Promise<MlModel[]> { return (await this.repo.models.all()).sort((a, b) => b.createdAt - a.createdAt) }

  async create(datasetId: string, opts: { modelName: string; forceFail?: boolean }): Promise<TrainingJob> {
    const ds = await this.data.dataset(datasetId)
    if (!ds) throw new DomainError('DATASET_NOT_FOUND', 'Dataset을 찾을 수 없습니다.')
    const name = opts.modelName.trim()
    if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new DomainError('MODEL_NAME', '모델 이름은 영문, 숫자, -, _ 만 사용할 수 있습니다.')
    const st = await this.data.stats(datasetId)
    const why = trainabilityError(ds.kind, st.images, st.labels, st.boxes)
    if (why) throw new DomainError('NOT_TRAINABLE', why)
    if ((await this.jobs()).some((j) => j.datasetId === datasetId && (j.status === 'pending' || j.status === 'running')))
      throw new DomainError('JOB_ACTIVE', '이 Dataset에는 이미 진행 중인 학습이 있습니다.')
    const same = (await this.models()).filter((m) => m.name === name).sort((a, b) => compareSemver(b.version, a.version))[0]
    const job: TrainingJob = {
      id: newId('job'), datasetId, datasetName: ds.name, kind: ds.kind, modelName: name,
      version: same ? nextPatch(same.version) : '1.0.0', status: 'pending', progress: 0,
      snapshot: { images: st.images, labels: st.labels }, forceFail: !!opts.forceFail, createdAt: this.now(),
    }
    await this.repo.jobs.put(job)
    this.bus.emit({ type: 'training.updated', jobId: job.id })
    this.ensureTimer()
    return job
  }

  /** 앱 시작 시 진행 중이던 Job을 이어서 진행한다. */
  async resume() { if ((await this.jobs()).some((j) => j.status === 'pending' || j.status === 'running')) this.ensureTimer() }

  /** 시간 기준 진행. 테스트에서는 now를 조작하고 직접 호출한다. */
  async tick() {
    const active = (await this.jobs()).filter((j) => j.status === 'pending' || j.status === 'running')
    for (const job of active) await this.advance(job)
    if (active.length === 0) this.clearTimer()
  }

  private async advance(job: TrainingJob) {
    const t = this.now()
    let j = { ...job }
    if (j.status === 'pending') {
      if (t - j.createdAt < PENDING_MS) return
      j = { ...j, status: 'running', startedAt: j.createdAt + PENDING_MS }
    }
    const progress = Math.min(1, (t - (j.startedAt ?? t)) / RUNNING_MS)
    j.progress = progress
    if (j.forceFail && progress >= 0.5) {
      j = { ...j, status: 'failed', finishedAt: t, error: 'Mock 학습 실패: loss가 발산했습니다 (오류 주입)' }
    } else if (progress >= 1) {
      // 학습 도중 Dataset이 바뀌어 학습 불가가 되었는지 다시 확인 — Job의 snapshot은 그대로 두고 결과만 실패 처리.
      const ds = await this.data.dataset(j.datasetId)
      const st = ds ? await this.data.stats(j.datasetId) : null
      const why = !ds || !st ? 'Dataset이 삭제되었습니다.' : trainabilityError(ds.kind, st.images, st.labels, st.boxes)
      if (why) j = { ...j, status: 'failed', finishedAt: t, error: `학습 중 Dataset이 변경되어 실패했습니다: ${why}` }
      else {
        const metrics = mockMetrics(j.kind, `${j.modelName}@${j.version}:${j.datasetId}`, j.snapshot.images)
        const model: MlModel = { id: newId('mdl'), name: j.modelName, version: j.version, kind: j.kind, jobId: j.id, datasetName: j.datasetName, labels: j.snapshot.labels, metrics, createdAt: t }
        await this.repo.models.put(model)
        j = { ...j, status: 'completed', progress: 1, finishedAt: t, metrics, modelId: model.id }
        await this.repo.jobs.put(j)
        this.bus.emit({ type: 'training.updated', jobId: j.id })
        this.bus.emit({ type: 'model.registered', modelId: model.id })
        return
      }
    }
    await this.repo.jobs.put(j)
    this.bus.emit({ type: 'training.updated', jobId: j.id })
  }

  private ensureTimer() {
    if (this.timer || this.tickMs <= 0 || typeof setInterval === 'undefined') return
    this.timer = setInterval(() => { void this.tick() }, this.tickMs)
  }
  private clearTimer() { if (this.timer) { clearInterval(this.timer); this.timer = null } }
}

export { MIN_IMAGES }
