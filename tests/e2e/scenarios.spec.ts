import { expect, test, type Page, type BrowserContext } from '@playwright/test'

/**
 * docs/TEST_SCENARIOS.md 의 E2E 16개. 시나리오는 한 컨텍스트(=한 IndexedDB)에서 순서대로 이어진다.
 * Monaco는 CDN에서 오므로 막아 두고 textarea 폴백(8초 후)을 쓴다 → 네트워크 없이도 결정적.
 */
test.describe.configure({ mode: 'serial' })

let ctx: BrowserContext
let page: Page
let machineId = ''
const pageErrors: string[] = []
const NAME = 'e2e-bot'
const MOTOR = 'motor-1'

test.use({ actionTimeout: 8_000 })
test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.route(/cdn\.jsdelivr\.net|unpkg\.com/, (r) => r.abort())
  page = await ctx.newPage()
  // 차단한 CDN(Monaco 로더)의 스크립트 로드 실패는 메시지 없는 Event로 올라온다 → 무시, 그 외 오류는 모아서 마지막에 검증
  page.on('pageerror', (e) => { if (e.message && e.message !== 'Event') pageErrors.push(e.message) })
})
test.afterAll(async () => { await ctx.close() })
test.afterAll(() => { expect(pageErrors).toEqual([]) })

const go = (path: string) => page.goto(path)
const tab = (name: string) => page.getByRole('tab', { name, exact: true })
const machinePath = (slug: string, q = '') => `/machines/${machineId}/${slug}${q}`
const saveBtn = () => page.getByRole('button', { name: 'Save', exact: true })

async function addResource(type: string) {
  await page.getByRole('button', { name: '리소스 추가' }).click()
  await page.getByRole('dialog').getByRole('button', { name: type, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
}
async function setJson(text: string) {
  await go(machinePath('configure', '?view=json'))
  const ta = page.getByLabel('JSON 편집')
  await ta.waitFor({ timeout: 20_000 })
  await ta.fill(text)
}

test('1. Location, Machine 생성 → awaiting_setup', async () => {
  await go('/fleet')
  await page.getByRole('button', { name: 'Location 추가', exact: true }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('E2E Lab')
  await page.getByRole('dialog').getByRole('button', { name: '추가', exact: true }).click()
  await page.getByRole('button', { name: 'Add machine' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill(NAME)
  await page.getByRole('dialog').getByRole('combobox').selectOption({ label: 'E2E Lab' })
  await page.getByRole('dialog').getByRole('button', { name: '추가', exact: true }).click()
  const row = page.getByRole('row', { name: new RegExp(NAME) })
  await expect(row).toContainText('E2E Lab')
  await expect(row).toContainText(/awaiting/i)
  await row.getByRole('link', { name: NAME }).click()
  await page.waitForURL(/\/machines\/[^/]+/)
  machineId = page.url().match(/machines\/([^/]+)/)![1]!
  await expect(page.getByLabel('Breadcrumb')).toContainText(NAME)
})

test('2. Machine Online 전환 → 배지·Control 활성', async () => {
  await go('/fleet/machines')
  const row = page.getByRole('row', { name: new RegExp(NAME) })
  await row.getByRole('button', { name: 'Go online' }).click()
  await expect(row).toContainText(/online/i)
  await go(machinePath('control'))
  await expect(page.getByText(/Online이 아니|Offline/).first()).toHaveCount(0)
})

test('3. Board·Motor·Servo·Camera·Sensor 추가 → 리소스 5개', async () => {
  await go(machinePath('configure'))
  for (const t of ['board', 'motor', 'servo', 'camera', 'sensor']) await addResource(t)
  const items = page.getByRole('button', { name: /^(board|motor|servo|camera|sensor)-\d/ })
  await expect(items).toHaveCount(5)
  await saveBtn().click()
  await expect(page.getByText('변경 없음')).toBeVisible()
})

test('4. Builder ↔ JSON 동일 Config (양방향)', async () => {
  await go(machinePath('configure', '?view=json'))
  const ta = page.getByLabel('JSON 편집')
  await ta.waitFor({ timeout: 20_000 })
  const cfg = JSON.parse(await ta.inputValue())
  expect(cfg.components.map((c: { name: string }) => c.name).sort()).toEqual(['board-1', 'camera-1', 'motor-1', 'sensor-1', 'servo-1'])
  // JSON에서 이름 바꾸고 → Builder에 반영
  cfg.components.find((c: { name: string }) => c.name === 'sensor-1').name = 'temp-1'
  await ta.fill(JSON.stringify(cfg, null, 2))
  await tab('Builder').click()
  await expect(page.getByRole('button', { name: /^temp-1/ })).toBeVisible()
  await saveBtn().click()
  await expect(page.getByText('변경 없음')).toBeVisible()
})

test('5. motor→board 의존성 저장 → revision, 그래프 엣지', async () => {
  await go(machinePath('configure'))
  await page.getByRole('button', { name: /^motor-1/ }).click()
  await page.getByLabel('의존성 추가').selectOption('board-1')
  await expect(page.getByLabel('Dependency Graph').locator('.react-flow__edge')).toHaveCount(1)
  await saveBtn().click()
  await tab('History').click()
  await expect(page.getByText(/^v\d+$/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /v\d+/ }).first()).toContainText(/depends_on|의존|motor-1/i)
})

test('6. 순환/미존재/중복/builtin → 검증 오류, 저장 차단', async () => {
  const bad = async (mutate: (c: any) => void, msg: RegExp) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    await go(machinePath('configure', '?view=json'))
    const ta = page.getByLabel('JSON 편집'); await ta.waitFor({ timeout: 20_000 })
    const cfg = JSON.parse(await ta.inputValue()); mutate(cfg)
    await ta.fill(JSON.stringify(cfg, null, 2))
    await tab('Builder').click()
    await expect(page.getByLabel('검증 결과')).toContainText(msg)
    await expect(saveBtn()).toBeDisabled()
    await page.getByRole('button', { name: 'Discard' }).click()
  }
  await bad((c) => { c.components.find((x: any) => x.name === 'board-1').depends_on = ['motor-1'] }, /순환/)
  await bad((c) => { c.components.find((x: any) => x.name === 'motor-1').depends_on = ['nope'] }, /nope/)
  await bad((c) => { c.components.find((x: any) => x.name === 'servo-1').name = 'motor-1' }, /중복/)
  await bad((c) => { c.components.find((x: any) => x.name === 'servo-1').name = 'builtin' }, /builtin|예약/)
})

test('7. Control → 리소스 카드 자동 생성', async () => {
  await go(machinePath('control'))
  for (const n of ['board-1', 'motor-1', 'servo-1', 'camera-1', 'temp-1']) await expect(page.getByLabel(`${n} 제어 카드`)).toBeVisible()
})

test('8. Motor SetPower 0.4 → RuntimeState power=0.4', async () => {
  await go(machinePath('control'))
  const card = page.getByLabel(`${MOTOR} 제어 카드`)
  await expect(card).toContainText('ready')
  await card.getByRole('slider', { name: 'Power' }).fill('0.4')
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card).toContainText(/0\.4/)
  await expect(card).toContainText('running') // RuntimeState: 모터가 회전 중(isMoving)
  await expect(card).toContainText('power40%')
})

test('9. 위 명령 → Logs에 INFO SetPower: 0.4 (source=motor-1)', async () => {
  await go(machinePath('logs'))
  const log = page.getByRole('log', { name: '머신 로그' })
  const row = log.getByRole('row').filter({ hasText: 'SetPower: 0.4' }).first()
  await expect(row).toBeVisible()
  await expect(row).toContainText('INFO'); await expect(row).toContainText(MOTOR)
})

test('10. Camera Capture → Data에 Observation(image) 등록', async () => {
  await go(machinePath('control'))
  const card = page.getByLabel('camera-1 제어 카드')
  await expect(card).toContainText('ready')
  for (let i = 0; i < 4; i++) { await card.getByRole('button', { name: 'Capture' }).click(); await page.waitForTimeout(250) }
  await go('/data?tab=observations')
  await expect(page.getByRole('list', { name: 'Observation 갤러리' }).getByRole('button', { name: 'camera-1 이미지 열기' })).toHaveCount(4)
})

test('11. 이미지를 Dataset에 추가 → 항목 수 +1(…+4), 라벨', async () => {
  await go('/data?tab=observations')
  const imgs = page.getByRole('list', { name: 'Observation 갤러리' }).getByRole('button', { name: 'camera-1 이미지 열기' })
  // 라벨 2종 × 2장
  for (let i = 0; i < 4; i++) {
    await imgs.nth(i).click()
    await page.getByLabel('분류 라벨').fill(i % 2 ? 'cup' : 'box')
    await page.getByLabel('Observation 상세').getByRole('button', { name: '설정' }).click()
    await expect(page.getByTestId('classification')).toHaveText(i % 2 ? 'cup' : 'box')
  }
  await page.getByLabel('Observation 상세').getByLabel('닫기').click()
  const checks = page.getByRole('checkbox', { name: '선택' })
  for (let i = 0; i < 4; i++) await checks.nth(i).check()
  await page.getByRole('button', { name: /Dataset에 추가 \(4\)/ }).click()
  await page.getByLabel('새 Dataset 이름').fill('e2e-set')
  await page.getByRole('dialog').getByRole('button', { name: '추가', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0) // 저장(Dataset 생성+항목 추가)이 끝난 뒤에 이동
  await go('/data?tab=datasets')
  await expect(page.getByRole('list', { name: 'Dataset 목록' })).toContainText('4장')
  await expect(page.getByRole('list', { name: 'Dataset 이미지' }).getByRole('listitem')).toHaveCount(4)
})

test('12. Mock Training 완료 → Registry에 가상 Model', async () => {
  await go('/data?tab=datasets')
  await page.getByRole('button', { name: '모델 학습 (Mock)' }).click()
  await page.getByLabel('모델 이름').fill('e2e-model')
  await page.getByRole('button', { name: '학습 시작' }).click()
  await go('/data?tab=training')
  await expect(page.getByRole('table', { name: '학습 작업' })).toContainText(/completed|완료/i, { timeout: 25_000 })
  await go('/registry')
  await page.getByRole('tab', { name: 'Model' }).click()
  await expect(page.getByRole('list', { name: 'Registry 목록' })).toContainText('e2e-model')
})

test('13. Frame translation 변경 → 월드 좌표 갱신', async () => {
  await go(machinePath('scene', '?mode=build'))
  await page.getByRole('button', { name: /^camera-1/ }).first().click()
  await page.getByRole('button', { name: 'Add frame' }).click()
  await page.locator('section').filter({ hasText: 'Local pose' }).getByLabel('x', { exact: true }).fill('250')
  await expect(page.getByLabel('월드 좌표')).toContainText('250')
})

test('14. Build 모드 변경 저장 → JSON frame 갱신, 새 revision', async () => {
  await saveBtn().click()
  await expect(page.getByText('변경 없음')).toBeVisible()
  await setJsonNoEdit()
  const cfg = JSON.parse(await page.getByLabel('JSON 편집').inputValue())
  expect(cfg.components.find((c: { name: string }) => c.name === 'camera-1').frame.translation.x).toBe(250)
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByText(/frame|camera-1/i).first()).toBeVisible()
})
async function setJsonNoEdit() {
  await go(machinePath('configure', '?view=json'))
  await page.getByLabel('JSON 편집').waitFor({ timeout: 20_000 })
}

test('15. History 복구 → Config·Control·Scene 원복', async () => {
  await go(machinePath('configure', '?view=history'))
  const items = page.getByRole('list').first().getByRole('button')
  await items.nth(1).click() // 바로 이전(= frame 추가 전) 버전
  await page.getByRole('button', { name: '이 버전으로 복구' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '복구' }).click()
  await setJsonNoEdit()
  const cfg = JSON.parse(await page.getByLabel('JSON 편집').inputValue())
  expect(cfg.components.find((c: { name: string }) => c.name === 'camera-1').frame).toBeUndefined()
  await go(machinePath('scene'))
  await page.getByRole('button', { name: /^camera-1/ }).first().click()
  await expect(page.getByText('frame이 없어 3D 공간에 배치되지 않습니다')).toBeVisible()
  await go(machinePath('control'))
  await expect(page.getByLabel('camera-1 제어 카드')).toBeVisible()
})

test('16. 새로고침 → 저장 상태 유지, Unsaved draft는 경고', async () => {
  await go(machinePath('configure'))
  const before = await page.getByRole('button', { name: /^(board|motor|servo|camera|temp)-\d/ }).count()
  await page.reload()
  await expect(page.getByRole('button', { name: /^(board|motor|servo|camera|temp)-\d/ })).toHaveCount(before)
  await go('/data?tab=datasets')
  await expect(page.getByRole('list', { name: 'Dataset 목록' })).toContainText('e2e-set')
  // 저장 안 된 draft가 있으면 beforeunload 경고가 등록된다.
  await go(machinePath('configure'))
  await addResource('sensor')
  await expect(page.getByText('저장하지 않은 변경')).toBeVisible()
  let kind = ''
  page.once('dialog', async (d) => { kind = d.type(); await d.accept() })
  await page.reload()
  expect(kind).toBe('beforeunload')
})
