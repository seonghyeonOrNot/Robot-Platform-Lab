import type { Visual } from '@/domain/mjcf'
import { IdbStore, MemoryStore, type EntityStore } from './entity-store'

/**
 * 3D 형상 자산. Configuration(설정)과 별도 저장소다: 용량이 크고(STL 바이너리), 로봇 "설정"이 아니라 "보이는 모양"이기 때문이다. 🧪
 * meshAssets: id = `${partId}/${file}` — STL 원본 바이트
 * visualSets: id = partId — 리소스 이름 → Visual[] (MJCF 가져오기 결과)
 */
export interface MeshAsset { id: string; partId: string; file: string; data: ArrayBuffer }
export interface VisualSet { id: string; visuals: Record<string, Visual[]>; source: string; importedAt: number }

export interface AssetRepository { meshes: EntityStore<MeshAsset>; visualSets: EntityStore<VisualSet> }
export const createIdbAssetRepository = (): AssetRepository => ({ meshes: new IdbStore('meshAssets'), visualSets: new IdbStore('visualSets') })
export const createMemoryAssetRepository = (): AssetRepository => ({ meshes: new MemoryStore(), visualSets: new MemoryStore() })
