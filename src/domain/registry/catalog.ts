import { apiFor } from '../models/config'

/**
 * 학습용 가상 Registry 카탈로그. 실제 Viam Registry의 모듈이 아니다(🧪). 모듈 ID 형식 `<publisher>:<name>`은 공식 문서의 module_id 예시를 따랐다.
 * 공식: 모듈 항목은 modules[] = { type:'registry', name, module_id, version }, 버전을 고정하지 않으면 최신을 따른다.
 */
export type RegistryKind = 'module' | 'model' | 'fragment'

export interface ModuleModel { api: string; model: string; label: string }
export interface RegistryModule {
  kind: 'module'
  id: string
  moduleId: string
  name: string
  publisher: string
  description: string
  versions: string[]
  models: ModuleModel[]
}

export const REGISTRY_MODULES: RegistryModule[] = [
  {
    kind: 'module', id: 'mock-labs:thermo', moduleId: 'mock-labs:thermo', name: 'thermo', publisher: 'mock-labs',
    description: '가상 온도·습도 센서 모듈(MOCK).', versions: ['0.1.0', '0.2.0', '1.0.0'],
    models: [{ api: apiFor('component', 'sensor'), model: 'mock-labs:thermo:dht', label: 'DHT thermo sensor' }],
  },
  {
    kind: 'module', id: 'mock-labs:usbcam', moduleId: 'mock-labs:usbcam', name: 'usbcam', publisher: 'mock-labs',
    description: '가상 USB 카메라 모듈(MOCK). 이미지를 만들어 Data에 쌓입니다.', versions: ['0.3.0', '0.4.1'],
    models: [{ api: apiFor('component', 'camera'), model: 'mock-labs:usbcam:webcam', label: 'USB webcam' }],
  },
  {
    kind: 'module', id: 'mock-labs:mini-arm', moduleId: 'mock-labs:mini-arm', name: 'mini-arm', publisher: 'mock-labs',
    description: '가상 6축 소형 로봇팔과 그리퍼 모듈(MOCK).', versions: ['1.2.0', '1.3.0'],
    models: [
      { api: apiFor('component', 'arm'), model: 'mock-labs:mini-arm:arm6', label: '6-DOF arm' },
      { api: apiFor('component', 'gripper'), model: 'mock-labs:mini-arm:claw', label: 'Claw gripper' },
    ],
  },
]

export const findModule = (moduleId: string) => REGISTRY_MODULES.find((m) => m.moduleId === moduleId)
/** 이 모델이 (설정에 포함된) 모듈이 제공하는 모델인가. 외부 모듈 모델에 대한 MODEL_UNKNOWN 경고를 줄이는 데 쓴다. */
export const moduleProvides = (moduleIds: string[], api: string, model: string) =>
  moduleIds.some((id) => findModule(id)?.models.some((m) => m.api === api && m.model === model))
