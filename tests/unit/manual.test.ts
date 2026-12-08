import { describe, expect, it } from 'vitest'
import { GROUPS, MANUAL, QUICK_START } from '@/components/manual/steps'

describe('매뉴얼 콘텐츠', () => {
  it('단계 id가 유일하고 빠진 단계가 없다', () => {
    const ids = MANUAL.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(12)
  })
  it('5분 따라하기는 존재하는 단계만 가리킨다', () => {
    const ids = new Set(MANUAL.map((s) => s.id))
    for (const id of QUICK_START) expect(ids.has(id)).toBe(true)
  })
  it('모든 단계는 알려진 그룹에 속하고 성공 기준을 가진다', () => {
    for (const s of MANUAL) { expect(GROUPS).toContain(s.group); expect(s.success.length).toBeGreaterThan(0) }
  })
})
