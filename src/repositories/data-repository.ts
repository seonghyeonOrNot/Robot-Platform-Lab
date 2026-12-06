import type { Annotation, Dataset, DatasetItem, MlModel, TrainingJob } from '@/domain/models/data'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

export interface DataRepository {
  annotations: EntityStore<Annotation>
  datasets: EntityStore<Dataset>
  items: EntityStore<DatasetItem>
  jobs: EntityStore<TrainingJob>
  models: EntityStore<MlModel>
}
export const createIdbDataRepository = (): DataRepository => ({
  annotations: new IdbStore('annotations'), datasets: new IdbStore('datasets'), items: new IdbStore('datasetItems'),
  jobs: new IdbStore('jobs'), models: new IdbStore('mlModels'),
})
export const createMemoryDataRepository = (): DataRepository => ({
  annotations: new MemoryStore(), datasets: new MemoryStore(), items: new MemoryStore(), jobs: new MemoryStore(), models: new MemoryStore(),
})
