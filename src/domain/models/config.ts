import { z } from 'zod'

/** 컴포넌트 유형. api = `rdk:component:<type>` (docs.viam.com/hardware/machine-configuration). */
export const COMPONENT_TYPES = [
  'board', 'motor', 'servo', 'camera', 'sensor', 'arm', 'gripper', 'base', 'generic',
] as const
export type ComponentType = (typeof COMPONENT_TYPES)[number]

export const SERVICE_TYPES = ['motion'] as const

export const RESERVED_NAMES = ['builtin'] as const

export const apiFor = (kind: 'component' | 'service', type: string) => `rdk:${kind}:${type}`

/** Frame: 공간 위치(mm)·방향·지오메트리. 편집은 3D Scene(Build)·Details 패널, 모르는 키는 보존(looseObject). */
export const FrameSchema = z.looseObject({
  parent: z.string().optional(),
  translation: z.looseObject({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() }).optional(),
  orientation: z.looseObject({}).optional(),
  geometry: z.looseObject({}).optional(),
})
export type Frame = z.infer<typeof FrameSchema>

/** 알 수 없는 키도 보존해야 JSON 편집에서 데이터가 사라지지 않는다 → looseObject. */
export const ResourceConfigSchema = z.looseObject({
  name: z.string(),
  api: z.string(),
  model: z.string(),
  attributes: z.record(z.string(), z.unknown()).default({}),
  depends_on: z.array(z.string()).optional(),
  frame: FrameSchema.optional(),
})
export type ResourceConfig = z.infer<typeof ResourceConfigSchema>

export const ModuleConfigSchema = z.looseObject({
  type: z.string(),
  name: z.string(),
  module_id: z.string(),
  version: z.string(),
})
export type ModuleConfig = z.infer<typeof ModuleConfigSchema>

export const MachineConfigSchema = z.looseObject({
  components: z.array(ResourceConfigSchema).default([]),
  services: z.array(ResourceConfigSchema).default([]),
  modules: z.array(ModuleConfigSchema).default([]),
})
export type MachineConfig = z.infer<typeof MachineConfigSchema>

export const emptyConfig = (): MachineConfig => ({ components: [], services: [], modules: [] })

export type RevisionSource = 'builder' | 'json' | 'scene' | 'registry' | 'fragment' | 'restore' | 'import'

export interface ConfigRevision {
  id: string
  partId: string
  version: number
  config: MachineConfig
  savedAt: number
  savedBy: string
  source: RevisionSource
  summary: string
}

export interface StoredConfig { id: string /* partId */; config: MachineConfig; version: number }

export type ResourceKind = 'component' | 'service'
export const kindOfApi = (api: string): ResourceKind | null =>
  api.startsWith('rdk:component:') ? 'component' : api.startsWith('rdk:service:') ? 'service' : null
export const typeOfApi = (api: string) => api.split(':')[2] ?? api
