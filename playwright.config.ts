import { defineConfig } from '@playwright/test'

/** E2E: 설치된 Google Chrome을 사용(브라우저 다운로드 불필요). dev 서버는 3100 포트. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1, // 시나리오가 한 브라우저 컨텍스트의 IndexedDB 상태를 이어서 쓴다
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3100', channel: 'chrome', headless: true, trace: 'retain-on-failure' },
  webServer: { command: 'npm run dev', url: 'http://localhost:3100', reuseExistingServer: true, timeout: 120_000 },
})
