import type { Annotation, Dataset, DatasetItem, DatasetKind } from '@/domain/models/data'
import type { Observation } from '@/domain/models/runtime'
import { DomainError } from '@/domain/validation/fleet'
import type { EventBus } from '@/events/bus'
import { newId } from '@/lib/id'
import type { DataRepository } from '@/repositories/data-repository'
import type { ObservationService } from './observation-service'

export interface DatasetStats { images: number; labels: string[]; boxes: number; unlabeled: number }

/**
 * Annotation · Dataset · DatasetItem 관리.
 * 규칙: Dataset에는 이미지 Observation만 들어간다(센서 값은 Data에서 보기만). Dataset은 Observation을 참조만 한다.
 */
export class DataService {
  constructor(private repo: DataRepository, private obs: ObservationService, private bus: EventBus, private now: () => number = Date.now) {}

  // ── Annotation ──────────────────────────────────────────────
  async annotations(observationId?: string): Promise<Annotation[]> {
    return (await this.repo.annotations.all()).filter((a) => !observationId || a.observationId === observationId)
  }

  private async mustImage(observationId: string): Promise<Observation> {
    const o = await this.obs.get(observationId)
    if (!o) throw new DomainError('OBS_NOT_FOUND', 'Observation을 찾을 수 없습니다.')
    if (o.kind !== 'image') throw new DomainError('OBS_NOT_IMAGE', '이미지에만 라벨을 달 수 있습니다.')
    return o
  }
  private cleanLabel(label: string) {
    const l = label.trim()
    if (!l) throw new DomainError('LABEL_REQUIRED', '라벨을 입력해 주세요.')
    if (l.length > 40) throw new DomainError('LABEL_LONG', '라벨은 40자 이하여야 합니다.')
    return l
  }

  /** 이미지당 분류 라벨은 하나다(새로 달면 교체). */
  async setClassification(observationId: string, label: string): Promise<Annotation> {
    await this.mustImage(observationId)
    const l = this.cleanLabel(label)
    for (const a of await this.annotations(observationId)) if (a.type === 'classification') await this.repo.annotations.delete(a.id)
    const a: Annotation = { id: newId('ann'), observationId, type: 'classification', label: l }
    await this.repo.annotations.put(a)
    this.bus.emit({ type: 'dataset.changed' })
    return a
  }

  async addBox(observationId: string, label: string, box: { x: number; y: number; w: number; h: number }): Promise<Annotation> {
    await this.mustImage(observationId)
    const l = this.cleanLabel(label)
    const c = (n: number) => Math.min(1, Math.max(0, n))
    const b = { x: c(box.x), y: c(box.y), w: c(box.w), h: c(box.h) }
    if (b.w < 0.02 || b.h < 0.02) throw new DomainError('BOX_TOO_SMALL', 'Bounding box가 너무 작습니다.')
    if (b.x + b.w > 1.0001 || b.y + b.h > 1.0001) { b.w = Math.min(b.w, 1 - b.x); b.h = Math.min(b.h, 1 - b.y) }
    const a: Annotation = { id: newId('ann'), observationId, type: 'bbox', label: l, box: b }
    await this.repo.annotations.put(a)
    this.bus.emit({ type: 'dataset.changed' })
    return a
  }

  async removeAnnotation(id: string) { await this.repo.annotations.delete(id); this.bus.emit({ type: 'dataset.changed' }) }

  // ── Dataset ─────────────────────────────────────────────────
  async datasets(): Promise<Dataset[]> { return (await this.repo.datasets.all()).sort((a, b) => b.createdAt - a.createdAt) }
  async dataset(id: string) { return this.repo.datasets.get(id) }

  async createDataset(name: string, kind: DatasetKind): Promise<Dataset> {
    const n = name.trim()
    if (!n) throw new DomainError('NAME_REQUIRED', 'Dataset 이름을 입력해 주세요.')
    if ((await this.datasets()).some((d) => d.name === n)) throw new DomainError('DATASET_DUP', `"${n}" Dataset이 이미 있습니다.`)
    const d: Dataset = { id: newId('ds'), name: n, kind, createdAt: this.now() }
    await this.repo.datasets.put(d)
    this.bus.emit({ type: 'dataset.changed' })
    return d
  }

  async deleteDataset(id: string) {
    for (const it of (await this.repo.items.all()).filter((i) => i.datasetId === id)) await this.repo.items.delete(it.id)
    await this.repo.datasets.delete(id)
    this.bus.emit({ type: 'dataset.changed' })
  }

  /** 이미지만 추가. 이미 있거나 이미지가 아닌 것은 건너뛰고 개수를 알려 준다. */
  async addObservations(datasetId: string, observationIds: string[]): Promise<{ added: number; skipped: number }> {
    if (!(await this.repo.datasets.get(datasetId))) throw new DomainError('DATASET_NOT_FOUND', 'Dataset을 찾을 수 없습니다.')
    let added = 0, skipped = 0
    for (const oid of observationIds) {
      const o = await this.obs.get(oid)
      const id = `${datasetId}:${oid}`
      if (!o || o.kind !== 'image' || (await this.repo.items.get(id))) { skipped++; continue }
      await this.repo.items.put({ id, datasetId, observationId: oid, addedAt: this.now() })
      added++
    }
    if (added) this.bus.emit({ type: 'dataset.changed' })
    return { added, skipped }
  }

  async removeItem(datasetId: string, observationId: string) {
    await this.repo.items.delete(`${datasetId}:${observationId}`)
    this.bus.emit({ type: 'dataset.changed' })
  }

  /** Dataset 항목(+ 대응 Observation). 원본이 사라진(Machine 삭제 등) 항목은 정리한다. */
  async items(datasetId: string): Promise<{ item: DatasetItem; observation: Observation }[]> {
    const items = (await this.repo.items.all()).filter((i) => i.datasetId === datasetId).sort((a, b) => a.addedAt - b.addedAt)
    const out: { item: DatasetItem; observation: Observation }[] = []
    for (const item of items) {
      const observation = await this.obs.get(item.observationId)
      if (observation) out.push({ item, observation }); else await this.repo.items.delete(item.id)
    }
    return out
  }

  /** 학습 가능성 판단용 통계. 분류 Dataset은 classification 라벨, 검출 Dataset은 bbox 라벨을 센다. */
  async stats(datasetId: string): Promise<DatasetStats> {
    const ds = await this.repo.datasets.get(datasetId)
    const items = await this.items(datasetId)
    const anns = await this.annotations()
    const labels = new Set<string>(); let boxes = 0, unlabeled = 0
    for (const { observation } of items) {
      const mine = anns.filter((a) => a.observationId === observation.id)
      const relevant = mine.filter((a) => (ds?.kind === 'detection' ? a.type === 'bbox' : a.type === 'classification'))
      if (relevant.length === 0) unlabeled++
      for (const a of relevant) { labels.add(a.label); if (a.type === 'bbox') boxes++ }
    }
    return { images: items.length, labels: [...labels].sort(), boxes, unlabeled }
  }
}
