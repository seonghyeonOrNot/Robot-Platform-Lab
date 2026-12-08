import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/** Phase 6 보강 시나리오(17~19): Fragment 적용·버전, Role 가드·API Key, Dashboard. 독립된 컨텍스트(새 IndexedDB). */
test.describe.configure({ mode: 'serial' })
test.use({ actionTimeout: 8_000 })

let ctx: BrowserContext
let page: Page
test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.route(/cdn\.jsdelivr\.net|unpkg\.com/, (r) => r.abort())
  page = await ctx.newPage()
})
test.afterAll(async () => { await ctx.close() })

test('17. Fragment 생성 → 변수와 함께 Machine에 적용 → effective 설정·Dashboard에 반영, 로컬 설정엔 참조만', async () => {
  await page.goto('/fleet/fragments')
  await page.getByRole('button', { name: '새 Fragment' }).click()
  await page.getByLabel('Fragment 이름').fill('zone-sensor')
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).click()
  // form_input/fill은 JSON을 그대로 넣는다
  await page.getByLabel('Fragment 설정 JSON').fill(JSON.stringify({ components: [{ name: 'temp-${zone}', api: 'rdk:component:sensor', model: 'fake', attributes: {} }], services: [], modules: [] }))
  await page.getByLabel('변수 기본값 JSON').fill('{"zone":"a"}')
  await page.getByLabel('태그(선택)').fill('stable')
  await page.getByRole('button', { name: '새 버전으로 저장' }).click()
  await expect(page.getByRole('list', { name: '버전 이력' })).toContainText('stable')

  await page.getByRole('button', { name: 'Apply to Machine' }).click()
  await page.getByLabel('대상 Machine').selectOption({ label: 'helix-arm' })
  await page.getByLabel('Fragment 버전').selectOption('stable')
  await page.getByLabel('변수 zone').fill('b')
  await page.getByRole('button', { name: '적용하고 저장' }).click()
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('source=fragment')
  await page.getByRole('dialog').getByRole('button', { name: '닫기', exact: true }).last().click()
  await expect(page.getByRole('table', { name: 'Fragment 사용 현황' })).toContainText('helix-arm')
  await expect(page.getByRole('table', { name: 'Fragment 사용 현황' })).toContainText('태그 stable')

  // 사용 중인 Fragment는 삭제 불가
  await page.getByRole('button', { name: 'Fragment 삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click()
  await expect(page.getByText(/사용 중이라 삭제할 수 없습니다/)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '취소' }).click()

  // Dashboard: Fragment가 만든 temp-b 센서 차트
  await page.goto('/fleet/dashboards')
  await page.getByLabel('대시보드 Machine').selectOption({ label: 'helix-arm (Laboratory)' })
  await expect(page.getByLabel('temp-b 차트')).toBeVisible()
  await expect(page.getByTestId('kpi-Fragment 사용')).toHaveText('1/1')
})

test('18. Role Switcher: Operator는 Configure·Organization 접근 차단(UX 가드), Billing은 Owner만', async () => {
  await page.goto('/organization?tab=billing')
  await expect(page.getByText('Learning (무료)')).toBeVisible()
  await page.getByLabel('Mock role').selectOption('member')
  await expect(page.getByRole('alert').filter({ hasText: '접근 권한이 없습니다' })).toContainText('org.billing')
  // Role은 메모리 상태(새로고침하면 owner로 초기화) → 전환 후에는 클라이언트 내비게이션만 쓴다
  await page.goto('/fleet/machines')
  await page.getByLabel('Mock role').selectOption('operator')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await expect(page.getByText('이 역할은 이 탭을 볼 수 없습니다')).toBeVisible()
  await page.getByRole('tab', { name: 'Control' }).click()
  await expect(page.getByText('이 역할은 이 탭을 볼 수 없습니다')).toHaveCount(0)
  await page.getByLabel('Mock role').selectOption('owner')
})

test('19. API Key: 비밀값은 생성 직후 한 번만 보이고 목록엔 마스킹, 마지막 Owner 보호', async () => {
  await page.goto('/organization?tab=api-keys')
  await page.getByRole('button', { name: '키 만들기' }).click()
  await page.getByLabel('키 이름').fill('ci-key')
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).click()
  const secret = (await page.getByTestId('api-key-secret').textContent())!
  expect(secret).toMatch(/^mock_[0-9a-f]{48}$/)
  await page.getByRole('button', { name: '저장했습니다' }).click()
  const table = page.getByRole('table', { name: 'API Key 목록' })
  await expect(table).toContainText('ci-key')
  await expect(table).not.toContainText(secret)
  await page.reload()
  await expect(page.getByRole('table', { name: 'API Key 목록' })).not.toContainText(secret)

  await page.goto('/organization?tab=members')
  const owner = page.getByRole('row', { name: /Me \(Mock\)/ })
  await owner.getByRole('button', { name: '제거' }).click()
  await expect(page.getByText(/마지막 Owner/)).toBeVisible()
})

test('20. MJCF 가져오기: 파일 업로드 → 미리보기·경고 → 저장 → 관절 리소스와 Frame parent 확인', async () => {
  const xml = `<mujoco model="mini"><compiler angle="radian"/><worldbody>
    <body name="root" pos="0 0 0.2"><freejoint name="free"/><site name="imu" pos="0.1 0 0"/>
      <body name="leg" pos="0 0.03 0"><joint name="hip" type="hinge" range="-0.5 0.5"/>
        <body name="shin" pos="0 0 -0.08"><joint name="knee" type="hinge" range="-1 1"/><site name="foot" pos="0 0 -0.08"/></body></body>
    </body></worldbody></mujoco>`
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('button', { name: 'MJCF 가져오기' }).click()
  await page.getByLabel('MJCF 파일').setInputFiles({ name: 'mini.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) })
  const dlg = page.getByRole('dialog', { name: 'MJCF 가져오기' })
  await expect(dlg.getByRole('status')).toContainText('컴포넌트 5개')
  await expect(dlg.getByRole('list', { name: '가져올 리소스' })).toContainText('knee')
  await dlg.getByRole('button', { name: '가져와서 저장' }).click()
  await expect(dlg).toHaveCount(0)
  // 저장된 뒤 Builder 목록에 변환된 리소스가 보인다(Frame parent 정확성은 단위 테스트가 검증)
  for (const n of ['root', 'imu', 'hip', 'knee', 'foot']) await expect(page.getByRole('button', { name: new RegExp(`^${n}`) }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.getByText(/import/).first()).toBeVisible()
})

test('21. Semantics: MJCF 가져오기 → 이름 규칙 제안 → 적용·저장 → World 트리 하위 시스템 보기', async () => {
  const xml = `<mujoco><compiler angle="radian"/><worldbody><body name="trunk0"><freejoint name="fb"/><site name="imu2" pos="0 0 0"/>
    <body name="a"><joint name="left_knee" type="hinge" range="-1 1"/></body>
    <body name="b"><joint name="right_knee" type="hinge" range="-1 1"/></body></body></worldbody></mujoco>`
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('button', { name: 'MJCF 가져오기' }).click()
  await page.getByLabel('MJCF 파일').setInputFiles({ name: 'legs.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) })
  await page.getByRole('dialog', { name: 'MJCF 가져오기' }).getByRole('button', { name: '가져와서 저장' }).click()
  await expect(page.getByRole('dialog', { name: 'MJCF 가져오기' })).toHaveCount(0)

  await page.getByRole('tab', { name: 'Semantics' }).click()
  await page.getByRole('button', { name: '이름 규칙으로 제안 받기' }).click()
  const list = page.getByRole('list', { name: '제안 목록' })
  await expect(list).toContainText('left_knee')
  await expect(list).toContainText('mirror_of')
  await page.getByRole('button', { name: /선택한 \d+개 적용/ }).click()
  await expect(page.getByRole('list', { name: '그룹 목록' })).toContainText('left_leg')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/저장된 버전 v\d+/)).toBeVisible()
  await expect(page.getByRole('alert', { name: 'Semantics 검증' })).toHaveCount(0)

  // 관계를 지우면 즉시 목록에서 사라진다
  await page.getByRole('button', { name: '관계 삭제 left_knee mirror_of right_knee' }).click()
  await expect(page.getByRole('button', { name: '관계 삭제 left_knee mirror_of right_knee' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Discard' }).click()

  // 3D Scene: World 트리를 하위 시스템 기준으로 본다
  await page.getByRole('tab', { name: /3D Scene/ }).click()
  await page.getByRole('group', { name: '트리 보기 기준' }).getByRole('button', { name: '하위 시스템' }).click()
  await expect(page.getByLabel('World 패널')).toContainText('left_leg')
  await expect(page.getByLabel('World 패널')).toContainText('legs')
})

test('22. MJCF + STL 가져오기: 3D Scene에 형상이 보이고 "형상" 체크로 숨길 수 있다', async () => {
  const xml = `<mujoco><compiler angle="radian"/><asset><mesh file="tri.stl"/></asset>
    <worldbody><body name="shapebase"><freejoint name="fs"/><geom type="mesh" mesh="tri"/></body></worldbody></mujoco>`
  const stl = 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t\n'
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('button', { name: 'MJCF 가져오기' }).click()
  await page.getByLabel('MJCF 파일').setInputFiles([
    { name: 'shape.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) },
    { name: 'tri.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) },
  ])
  const dlg = page.getByRole('dialog', { name: 'MJCF 가져오기' })
  await expect(dlg.getByRole('status')).toContainText('STL 1/1')
  await dlg.getByRole('button', { name: '가져와서 저장' }).click()
  await expect(dlg).toHaveCount(0)
  await page.getByRole('tab', { name: /3D Scene/ }).click()
  await expect(page.getByTestId('scene-viewport')).toHaveAttribute('data-shape-count', '1')
  await page.getByLabel('형상 불투명도').fill('40')
  await expect(page.getByTestId('scene-viewport')).toHaveAttribute('data-shape-opacity', '0.4')
  await page.getByRole('checkbox', { name: '형상' }).uncheck()
  await expect(page.getByTestId('scene-viewport')).toHaveAttribute('data-shape-count', '0')
})

test('23. Capabilities: 단계별 동작 정의 → 한계 검증 → 시뮬레이션 → 저장 → Control Actions 실행', async () => {
  const xml = `<mujoco><compiler angle="radian"/><worldbody><body name="trunk9"><freejoint name="fb9"/>
    <body name="n"><joint name="neck_yaw" type="hinge" range="-1 1"/></body></body></worldbody></mujoco>`
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('button', { name: 'MJCF 가져오기' }).click()
  await page.getByLabel('MJCF 파일').setInputFiles({ name: 'neck.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) })
  await page.getByRole('dialog', { name: 'MJCF 가져오기' }).getByRole('button', { name: '가져와서 저장' }).click()
  await expect(page.getByRole('dialog', { name: 'MJCF 가져오기' })).toHaveCount(0)

  await page.getByRole('tab', { name: 'Capabilities' }).click()
  await page.getByLabel('새 동작 이름').fill('head_shake')
  await page.getByRole('button', { name: '동작 추가' }).click()
  await page.getByLabel('1단계 관절 1').selectOption('neck_yaw')
  await page.getByLabel('1단계 neck_yaw 목표 각도').fill('30')
  await page.getByRole('button', { name: '단계 추가' }).click()
  await page.getByRole('button', { name: '관절 추가' }).last().click()
  await page.getByLabel('2단계 관절 1').selectOption('neck_yaw')
  await page.getByLabel('2단계 neck_yaw 목표 각도').fill('-30')

  // 하드 한계(±57.3°) 밖 값은 오류로 표시
  await page.getByLabel('2단계 neck_yaw 목표 각도').fill('-90')
  await expect(page.getByRole('alert', { name: '동작 검증' })).toContainText('오류')
  await page.getByLabel('2단계 neck_yaw 목표 각도').fill('-30')

  // 시뮬레이션: 2단계까지 순서대로 재생
  await page.getByLabel('재생 배속').selectOption('4')
  await page.getByRole('button', { name: '재생' }).click()
  await expect(page.getByTestId('sim-time')).not.toContainText('경과 0.0초')
  await expect(page.getByLabel('3D 시뮬레이션 미리보기')).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/저장된 버전 v\d+/)).toBeVisible()

  // Control → Actions: Mock 로봇에서 실행
  await page.getByRole('tab', { name: 'Control' }).click()
  await expect(page.getByLabel('3D 패널', { exact: true })).toBeVisible() // Resources 탭: 카드 곁 3D 패널
  await page.getByLabel('3D 패널 접기').click()
  await expect(page.getByLabel('3D 패널 열기')).toBeVisible()
  await page.getByRole('tab', { name: 'Actions' }).click()
  await page.getByRole('button', { name: 'head_shake 실행' }).click()
  await expect(page.getByTestId('action-status')).toHaveAttribute('data-status', 'completed', { timeout: 20_000 })
  await expect(page.getByLabel('3D 실행 미리보기')).toBeVisible()
})

test('24. 현재 자세 저장: Control에서 서보를 움직이고 → Capabilities에서 새 단계로 캡처', async () => {
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Control' }).click()
  const card = page.getByRole('region', { name: 'neck_yaw 제어 카드' })
  await card.getByRole('slider', { name: 'Angle' }).fill('100')
  await card.getByRole('button', { name: 'Move' }).click()
  await expect(card.getByText('100.0°')).toBeVisible({ timeout: 8_000 })
  // 클라이언트 내비게이션으로 이동해 런타임 상태를 유지한다
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('tab', { name: 'Capabilities' }).click()
  await page.getByRole('button', { name: /^head_shake/ }).click()
  await page.getByRole('button', { name: '현재 자세를 새 단계로' }).click()
  await expect(page.getByTestId('capture-note')).toContainText('새 단계로 저장')
  await expect(page.getByLabel('3단계', { exact: true })).toBeVisible()
  await expect(page.getByLabel('3단계 neck_yaw 목표 각도')).toHaveValue('42.7') // 서보 100° = 관절 100 − 57.3(MJCF 하한 오프셋)
})

test('25. 3D 자세 만들기: 모드를 켜면 패널이 열리고, 돌린 관절이 없으면 단계 저장이 막힌다', async () => {
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: 'helix-arm' }).first().click()
  await page.getByRole('tab', { name: 'Configure' }).click()
  await page.getByRole('tab', { name: 'Capabilities' }).click()
  await page.getByRole('button', { name: /^head_shake/ }).click()
  await expect(page.getByLabel('자세 만들기 패널')).toHaveCount(0)
  await page.getByRole('button', { name: '3D 자세 만들기' }).click()
  await expect(page.getByLabel('자세 만들기 패널')).toBeVisible()
  await expect(page.getByTestId('edit-pose')).toContainText('아직 돌린 관절이 없습니다')
  await expect(page.getByRole('button', { name: '이 자세를 새 단계로' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '재생', exact: true })).toBeDisabled() // 편집 중에는 재생 불가
  await page.getByRole('button', { name: '3D 자세 만들기' }).click()
  await expect(page.getByLabel('자세 만들기 패널')).toHaveCount(0)
})

test('26. 매뉴얼: 메뉴로 열고, 다음/이전·5분 따라하기·단계 직접 이동이 동작한다', async () => {
  await page.goto('/fleet/machines')
  await page.getByRole('navigation', { name: 'Global' }).getByRole('link', { name: 'Manual' }).click()
  await expect(page).toHaveURL(/\/manual/)
  await expect(page.getByTestId('manual-progress')).toHaveText('1 / 12')
  await expect(page.getByLabel('5분 따라하기')).toBeVisible()
  await page.getByRole('link', { name: /^다음:/ }).click()
  await expect(page.getByTestId('manual-progress')).toHaveText('2 / 12')
  await page.getByRole('link', { name: /^이전:/ }).click()
  await expect(page.getByTestId('manual-progress')).toHaveText('1 / 12')
  await page.goto('/manual?step=capability')
  await expect(page.getByRole('heading', { name: /Capabilities/ }).first()).toBeVisible()
  await expect(page.getByLabel('성공 확인')).toBeVisible()
  await page.goto('/fleet/machines')
  await page.getByRole('link', { name: '매뉴얼 보기' }).click()
  await expect(page).toHaveURL(/\/manual$/)
})
