/**
 * Phase 5 도메인: Data → Dataset → Training → Model → Registry.
 * 핵심 흐름: Observation(관측) —[선택]→ DatasetItem —[라벨]→ TrainingJob —[완료]→ MlModel(Registry) —[Add to Machine]→ Configuration.
 * 공식 문서(docs.viam.com/data/*, train/annotate-data) 기준: 태그=이미지 전체 분류, bounding box=검출. 캡처와 동기화는 별개 단계.
 */
export type DatasetKind = 'classification' | 'detection'

/** Observation에 붙는 라벨. 이미지 전체 분류(classification) 또는 영역 검출(bbox). 좌표는 0~1 정규화. */
export type Annotation =
  | { id: string; observationId: string; type: 'classification'; label: string }
  | { id: string; observationId: string; type: 'bbox'; label: string; box: { x: number; y: number; w: number; h: number } }

export interface Dataset {
  id: string
  name: string
  kind: DatasetKind
  createdAt: number
}

/** Dataset은 Observation을 복사하지 않고 "참조"한다. */
export interface DatasetItem {
  /** `${datasetId}:${observationId}` — 같은 이미지를 한 Dataset에 두 번 넣을 수 없게 한다. */
  id: string
  datasetId: string
  observationId: string
  addedAt: number
}

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface TrainingMetrics { accuracy?: number; map?: number; finalLoss: number; epochs: number }

/** TrainingJob: Mock. 실제 학습은 하지 않으며 모든 지표는 가상(MOCK)이다. */
export interface TrainingJob {
  id: string
  datasetId: string
  datasetName: string
  kind: DatasetKind
  modelName: string
  version: string
  status: JobStatus
  progress: number
  /** 학습 시작 시점의 데이터 스냅샷(이후 Dataset이 바뀌어도 이 Job의 의미는 유지된다). */
  snapshot: { images: number; labels: string[] }
  forceFail: boolean
  createdAt: number
  startedAt?: number
  finishedAt?: number
  error?: string
  metrics?: TrainingMetrics
  modelId?: string
}

/** 학습으로 만들어진 가상 ML Model. Registry에 `model`로 노출된다. */
export interface MlModel {
  id: string
  name: string
  version: string
  kind: DatasetKind
  jobId: string
  datasetName: string
  labels: string[]
  metrics: TrainingMetrics
  createdAt: number
}

export const MIN_IMAGES = 4
export const MIN_CLASSES = 2

/** 학습 가능성 검사(도메인 규칙). 통과하면 null, 아니면 사용자에게 보일 사유. */
export function trainabilityError(kind: DatasetKind, images: number, labels: string[], boxes: number): string | null {
  if (images < MIN_IMAGES) return `이미지가 ${images}장입니다. 최소 ${MIN_IMAGES}장이 필요합니다.`
  if (kind === 'classification') {
    if (labels.length < MIN_CLASSES) return `분류 라벨이 ${labels.length}종입니다. 최소 ${MIN_CLASSES}종이 필요합니다(각 이미지에 분류 라벨을 달아 주세요).`
  } else if (boxes < 1) return '검출 학습에는 bounding box가 1개 이상 필요합니다.'
  return null
}

/** 결정적 의사난수(0~1): 같은 입력이면 같은 가상 지표. */
export function seeded(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  return ((h >>> 0) % 10000) / 10000
}

export function mockMetrics(kind: DatasetKind, seed: string, images: number): TrainingMetrics {
  const r = seeded(seed)
  // 이미지가 많을수록 약간 좋아지는 가짜 경향(학습용 — 실제 모델 성능과 무관).
  const base = Math.min(0.12, images / 400)
  const score = +(0.72 + base + r * 0.12).toFixed(3)
  return kind === 'classification'
    ? { accuracy: score, finalLoss: +(0.9 - score * 0.6 + r * 0.05).toFixed(3), epochs: 12 }
    : { map: +(score - 0.12).toFixed(3), finalLoss: +(1.1 - score * 0.6 + r * 0.05).toFixed(3), epochs: 12 }
}

export const compareSemver = (a: string, b: string) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d }
  return 0
}
export const isSemver = (v: string) => /^\d+\.\d+\.\d+$/.test(v)
export const nextPatch = (v: string) => { const [a = 0, b = 0, c = 0] = v.split('.').map(Number); return `${a}.${b}.${c + 1}` }
