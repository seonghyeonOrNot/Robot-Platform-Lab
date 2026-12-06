'use client'
import { create } from 'zustand'
import { dataService, eventBus, observationService, registryService, trainingService } from '@/application/container'
import type { RegistryItem } from '@/application/services/registry-service'
import type { DatasetStats } from '@/application/services/data-service'
import type { Annotation, Dataset, DatasetKind, MlModel, TrainingJob } from '@/domain/models/data'
import type { RegistryKind } from '@/domain/registry/catalog'
import type { Observation } from '@/domain/models/runtime'
import { useUiStore } from './ui-store'

const toast = (e: unknown) => useUiStore.getState().toast('error', e instanceof Error ? e.message : String(e))
const NO_STATS: DatasetStats = { images: 0, labels: [], boxes: 0, unlabeled: 0 }

interface DataState {
  ready: boolean
  observations: Observation[]
  annotations: Annotation[]
  datasets: Dataset[]
  stats: Record<string, DatasetStats>
  jobs: TrainingJob[]
  models: MlModel[]
  registry: RegistryItem[]
  init: () => Promise<void>
  refresh: () => Promise<void>
  setTags: (id: string, tags: string[]) => Promise<void>
  setClassification: (obsId: string, label: string) => Promise<void>
  addBox: (obsId: string, label: string, box: { x: number; y: number; w: number; h: number }) => Promise<void>
  removeAnnotation: (id: string) => Promise<void>
  createDataset: (name: string, kind: DatasetKind) => Promise<Dataset | null>
  deleteDataset: (id: string) => Promise<void>
  addToDataset: (datasetId: string, obsIds: string[]) => Promise<{ added: number; skipped: number } | null>
  removeFromDataset: (datasetId: string, obsId: string) => Promise<void>
  train: (datasetId: string, modelName: string, forceFail: boolean) => Promise<boolean>
}

let initPromise: Promise<void> | null = null
let pending = false
let again = false

export const useDataStore = create<DataState>((set, get) => {
  async function guard<T>(fn: () => Promise<T>): Promise<T | null> {
    try { const v = await fn(); await get().refresh(); return v } catch (e) { toast(e); return null }
  }
  return {
    ready: false, observations: [], annotations: [], datasets: [], stats: {}, jobs: [], models: [], registry: [],
    init: () => (initPromise ??= (async () => { await trainingService.resume(); await get().refresh(); set({ ready: true }) })()),
    refresh: async () => {
      if (pending) { again = true; return } // 진행 중이면 끝난 뒤 한 번 더
      pending = true
      try {
        const [observations, annotations, datasets, jobs, models, registry] = await Promise.all([
          observationService.list(), dataService.annotations(), dataService.datasets(), trainingService.jobs(), trainingService.models(), registryService.items(),
        ])
        const stats = Object.fromEntries(await Promise.all(datasets.map(async (d) => [d.id, await dataService.stats(d.id)] as const)))
        set({ observations, annotations, datasets, stats, jobs, models, registry })
      } finally { pending = false; if (again) { again = false; void get().refresh() } }
    },
    setTags: async (id, tags) => { await guard(() => observationService.setTags(id, tags)) },
    setClassification: async (o, l) => { await guard(() => dataService.setClassification(o, l)) },
    addBox: async (o, l, b) => { await guard(() => dataService.addBox(o, l, b)) },
    removeAnnotation: async (id) => { await guard(() => dataService.removeAnnotation(id)) },
    createDataset: (name, kind) => guard(() => dataService.createDataset(name, kind)),
    deleteDataset: async (id) => { await guard(() => dataService.deleteDataset(id)) },
    addToDataset: (id, obs) => guard(() => dataService.addObservations(id, obs)),
    removeFromDataset: async (d, o) => { await guard(() => dataService.removeItem(d, o)) },
    train: async (id, name, forceFail) => (await guard(() => trainingService.create(id, { modelName: name, forceFail }))) !== null,
  }
})

// 서비스 이벤트 → store 갱신. 학습 진행(300ms)처럼 잦은 이벤트는 refresh가 합쳐서 처리한다.
eventBus.subscribe((e) => {
  if (['observation.captured', 'observation.updated', 'dataset.changed', 'training.updated', 'model.registered', 'machine.deleted'].includes(e.type)) {
    if (useDataStore.getState().ready) setTimeout(() => void useDataStore.getState().refresh(), 0)
  }
})

export const statsOf = (s: Record<string, DatasetStats>, id: string) => s[id] ?? NO_STATS
export type { RegistryKind }
