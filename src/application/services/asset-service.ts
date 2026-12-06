import type { Visual } from '@/domain/mjcf'
import type { EventBus } from '@/events/bus'
import type { AssetRepository, VisualSet } from '@/repositories/asset-repository'

export interface SaveVisualsInput {
  partId: string
  visuals: Record<string, Visual[]>
  source: string
  /** 파일 이름(소문자 비교) → STL 바이트 */
  files: Map<string, ArrayBuffer>
}
export interface SaveVisualsResult { savedFiles: string[]; missingFiles: string[] }

/** 3D 형상 자산(STL + Visual 목록) 저장·조회. 설정(ConfigService)과 독립이며 Runtime에는 영향이 없다. */
export class AssetService {
  constructor(private repo: AssetRepository, bus?: EventBus) {
    // Machine이 삭제되면 그 Part의 형상 자산도 지운다(고아 데이터 방지).
    bus?.subscribe((e) => { if (e.type === 'machine.deleted') for (const id of e.partIds) void this.clear(id) })
  }

  async saveVisuals(input: SaveVisualsInput): Promise<SaveVisualsResult> {
    const wanted = [...new Set(Object.values(input.visuals).flat().map((v) => v.file))]
    const lower = new Map([...input.files].map(([k, v]) => [k.toLowerCase(), v]))
    const savedFiles: string[] = [], missingFiles: string[] = []
    await this.clear(input.partId)
    for (const file of wanted) {
      const data = lower.get(file.toLowerCase())
      if (!data) { missingFiles.push(file); continue }
      await this.repo.meshes.put({ id: `${input.partId}/${file}`, partId: input.partId, file, data })
      savedFiles.push(file)
    }
    await this.repo.visualSets.put({ id: input.partId, visuals: input.visuals, source: input.source, importedAt: Date.now() })
    return { savedFiles, missingFiles }
  }

  async getVisualSet(partId: string): Promise<VisualSet | undefined> { return this.repo.visualSets.get(partId) }
  async getMesh(partId: string, file: string): Promise<ArrayBuffer | undefined> { return (await this.repo.meshes.get(`${partId}/${file}`))?.data }

  async clear(partId: string) {
    for (const m of await this.repo.meshes.all()) if (m.partId === partId) await this.repo.meshes.delete(m.id)
    await this.repo.visualSets.delete(partId)
  }
}
