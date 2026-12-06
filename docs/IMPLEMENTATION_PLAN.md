# IMPLEMENTATION PLAN

학습 비중: **Configure · Mock Runtime · 3D Scene에 집중**. 각 Phase 종료 시 `tsc --noEmit`, `next build`, `vitest`를 실행하고 실패 항목을 보고한다. 또한 각 Phase 완료 후 "테크니컬 PM 기술 리뷰"(10개 항목)를 수행한다.

| Phase | 범위 | 시간 비중 | 완료 기준 (DoD) |
|---|---|---|---|
| 0 | 설계 문서 일체 | 15% | 문서 9종 작성, 검토 항목 승인, 확인/추정 구분 완료 |
| 1 | 프로젝트 스캐폴딩, Global/Machine Nav, Fleet(Location·Machine CRUD, Status), 리사이즈 패널, Repository(IndexedDB) | 10% | Location/Machine 생성·이동·삭제, 새로고침 후 유지, 빌드·타입 통과 |
| 2 ★ | Domain 타입·Zod, Dependency Graph, Config Builder/JSON 공유 store, 검증, Save/Discard, History·Diff·복구 | 25% | 시나리오 3~6, 15 통과. 순환/중복/미존재 의존성 단위테스트, Builder↔JSON 동기화 테스트 |
| 3 ★ | Runtime 인터페이스, MockRuntime, 이벤트 버스, Control 카드 7종, Logs(자동 기록·필터·Export), Connect(동적 코드) | 20% | 시나리오 7~9. 명령→RuntimeState→Log 연결 테스트, 카드 자동 생성 |
| 4 ★ ✅ | Frame Graph, 3D Scene(Monitor/Build), Config 양방향 연동, Mock Motion | 20% | 시나리오 13~14. Frame 순환 검증, Build 저장 시 revision 생성 — **완료(2026-12-06)**: 단위 테스트 87개, 브라우저 검증(Build 저장 v4 source=scene, 기즈모 드래그, Undo, Motion Completed/Failed) |
| 5 ✅ | Data(Observation·Gallery·Dataset·Labeling), Mock Training, Registry(+Add to Machine) | 10% | 시나리오 10~12 — **완료(2026-12-06)**: 단위 테스트 98개, 브라우저 검증(캡처→Dataset→라벨→학습→Registry→Add to Machine, 설정 v5·v6 source=registry) |
| 6 ✅ | Fragments, Dashboards, Organization/Role Switcher, E2E 통합 | 별도 | 시나리오 1~16 Playwright 전부 통과 — **완료(2026-12-06)**: 단위 테스트 109개, Playwright 19개(시나리오 1~16 + Phase 6 보강 17~19) 통과, Fragment 적용→effective 설정→Runtime/Dashboard 반영 확인 |

## Phase 0 산출물 체크
README, CLAUDE.md, docs/{IA, FEATURE_SPEC, DOMAIN_MODEL, ARCHITECTURE, UI_REFERENCE, IMPLEMENTATION_PLAN, TEST_SCENARIOS}.md, references/viam-screenshots/.

## 확인된 사실 vs 추정 (요약)
**확인(공식 문서 직접 열람, 2026-12-06)**: config 필드(name/api/model/attributes/depends_on/frame), modules 항목 필드, 리소스 이름 머신 전체 유일·`builtin` 예약, Builder·JSON 동일 config 및 "Config out of date" 흐름, Frame 필드/기본값/단위(mm), 3D Scene 4모드·패널, Org>Location>Machine 계층(location 3단계), Owner/Operator/Member 역할 및 Operator=CONTROL만, API key 1회 노출, 로그 필터 4종, capture/sync 분리, 태그=분류·bbox=검출, `builtin` motion service, 모듈 semver.
**미확인/추정**: Config History UI(CLI 기능 가능성), Dashboards·Datasets·Training UI 세부, Connect 코드샘플 내용, Fragments 스키마(`fragments[]` 필드 형태), 서비스 config 스키마, Motion 독립 탭 존재 여부, fine-grained 권한 상세, Member 정책 모델.
**학습용 제안**: STL/GLTF Import, Alerts, Audit, Mock Role Switcher 권한 매트릭스, 컴포넌트 프레임 1개 단순화.

## 검토 요청 사항 (Phase 1 착수 전 결정 필요)
1. 프로젝트 위치: `kpi/robot-platform-lab/` 독립 폴더 (권장) vs 다른 경로.
2. 패키지 매니저: npm (현 환경 기준) vs pnpm.
3. 라우트 `/machines/[machineId]/scene` (공식 관례 추정) vs 요청서의 `machine/[machineId]/3d-scene`.
4. Motion을 독립 탭으로 유지(요청서) vs Control 내 카드로 통합(공식 구조).
5. Role: Owner/Operator/Member 3종 vs 요청서의 2종.
6. 스크린샷 제공 시점 (Phase 1 시작 전에 Configure/Control/3D Scene 먼저 권장).
