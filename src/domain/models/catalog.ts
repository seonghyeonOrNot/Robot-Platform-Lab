import { z } from 'zod'
import { apiFor, type ResourceConfig } from './config'

/**
 * 학습용 모델 카탈로그. 실제 Viam Registry의 모델/속성 스키마가 아니다(fake 모델 기반 🧪).
 * 실제 유효성은 Registry에서 확인해야 한다.
 */
export interface AttrField {
  key: string
  label: string
  kind: 'number' | 'string' | 'boolean' | 'select' | 'resource'
  required?: boolean
  min?: number
  max?: number
  options?: string[]
  /** kind === 'resource'일 때 참조 대상 컴포넌트 유형(예: 'board'). 의존성 그래프의 암시적 간선이 된다. */
  refType?: string
  hint?: string
}

export interface ModelDef {
  model: string
  api: string
  label: string
  description: string
  attrs: AttrField[]
}

const c = (type: string, label: string, description: string, attrs: AttrField[] = [], model = 'rdk:builtin:fake'): ModelDef =>
  ({ model, api: apiFor('component', type), label, description, attrs })

export const CATALOG: ModelDef[] = [
  c('board', 'Fake board', 'GPIO·ADC를 흉내 내는 가상 보드'),
  c('motor', 'Fake motor', '가상 모터. board 속성은 암시적 의존성이 된다.', [
    { key: 'max_rpm', label: 'max_rpm', kind: 'number', required: true, min: 1, hint: '최대 회전수(RPM)' },
    { key: 'board', label: 'board', kind: 'resource', refType: 'board', hint: '연결된 보드 (선택)' },
  ]),
  c('servo', 'Fake servo', '가상 서보', [
    { key: 'min_angle_deg', label: 'min_angle_deg', kind: 'number', min: 0, max: 360 },
    { key: 'max_angle_deg', label: 'max_angle_deg', kind: 'number', min: 0, max: 360 },
    { key: 'board', label: 'board', kind: 'resource', refType: 'board' },
  ]),
  c('camera', 'Fake camera', '가상 이미지를 반환하는 카메라', [
    { key: 'width', label: 'width', kind: 'number', min: 16, max: 4096 },
    { key: 'height', label: 'height', kind: 'number', min: 16, max: 4096 },
  ]),
  c('sensor', 'Fake sensor', '임의 측정값을 반환하는 센서'),
  c('arm', 'Fake arm', '가상 로봇팔', [
    { key: 'joints', label: 'joints', kind: 'number', min: 1, max: 12, hint: '관절 수' },
  ]),
  c('gripper', 'Fake gripper', '가상 그리퍼'),
  c('base', 'Fake base', '가상 이동 베이스'),
  c('generic', 'Fake generic', 'DoCommand용 사용자 정의 장치'),
  { model: 'mock:tflite', api: apiFor('service', 'mlmodel'), label: 'Mock ML model', description: '학습된 모델을 싣는 가상 mlmodel 서비스(🧪 학습용 표현).', attrs: [
    { key: 'model_id', label: 'model_id', kind: 'string', hint: '예: me:cup-detector' },
    { key: 'model_version', label: 'model_version', kind: 'string' },
  ] },
  { model: 'rdk:builtin:builtin', api: apiFor('service', 'motion'), label: 'Builtin motion', description: '기본 모션 서비스(Mock)', attrs: [] },
]

export const findModel = (api: string, model: string) => CATALOG.find((m) => m.api === api && m.model === model)
export const modelsForApi = (api: string) => CATALOG.filter((m) => m.api === api)

/** AttrField 목록에서 Zod 스키마를 만든다. 정의되지 않은 속성은 허용(looseObject). */
export function attributesSchema(def: ModelDef) {
  const shape: Record<string, z.ZodType> = {}
  for (const f of def.attrs) {
    let t: z.ZodType
    switch (f.kind) {
      case 'number': { let n = z.number({ error: `${f.key}는 숫자여야 합니다` }); if (f.min !== undefined) n = n.min(f.min); if (f.max !== undefined) n = n.max(f.max); t = n; break }
      case 'boolean': t = z.boolean(); break
      case 'select': t = z.enum(f.options as [string, ...string[]]); break
      default: t = f.required ? z.string().min(1) : z.string()
    }
    shape[f.key] = f.required ? t : t.optional()
  }
  return z.looseObject(shape)
}

/** 이 리소스가 attribute로 참조하는 다른 리소스들 */
export function attributeRefs(r: ResourceConfig): { field: string; target: string; refType: string }[] {
  const def = findModel(r.api, r.model)
  if (!def) return []
  const out: { field: string; target: string; refType: string }[] = []
  for (const f of def.attrs) {
    const v = r.attributes?.[f.key]
    if (f.kind === 'resource' && typeof v === 'string' && v) out.push({ field: f.key, target: v, refType: f.refType ?? '' })
  }
  return out
}
