# CLAUDE.md — Robot Simulation Club

로봇 개발 플랫폼(Viam 분석 기반)의 **개인 학습용 클론**. 목적은 UI 복제가 아니라 객체·관계·상태 흐름 이해.

## 원칙
- 실제 로봇/Viam API/인증/학습 실행 없음. 모든 가상 값에 `MOCK` 표시.
- 확인된 Viam 사실과 학습용 추정을 구분한다 (docs 내 ✅🟡🧪). 확인 못 한 화면을 "동일"이라 주장하지 않는다.
- Viam 로고/상표/자산 사용 금지. 독립 브랜드 사용.
- 사용자가 학습할 수 있도록 구현 후 기술 리뷰(10개 항목, 실제 파일·함수 인용)를 제공한다.

## 아키텍처 규칙
- 레이어: Presentation → Application → Domain → Repository/Runtime. Domain은 React/IO import 금지.
- UI에서 mock 데이터 직접 조작 금지. Service 경유.
- Configuration이 단일 진실 원천. Builder/JSON/3D Build는 draft → `ConfigService.save()`만 확정.
- Configuration / RuntimeState / LogEvent / Observation은 별도 저장소·store.
- Dependency Graph(depends_on)와 Frame Graph(frame.parent)는 별개 자료구조. 섞지 않는다.
- 위치 단위 mm. 리소스 이름은 머신 전체 유일, `builtin` 예약.
- 클라이언트 권한 체크는 UX일 뿐 보안이 아니다.

## 작업 규칙
- Phase 순서대로 진행 (docs/IMPLEMENTATION_PLAN.md). 각 Phase 끝에 `tsc --noEmit`, build, vitest 실행·보고.
- 상위 폴더(`kpi/`)의 다른 프로젝트(helixbeam-form 등)는 수정하지 않는다.
- 문서: docs/ 참고 — IA, FEATURE_SPEC, DOMAIN_MODEL, ARCHITECTURE, UI_REFERENCE, IMPLEMENTATION_PLAN, TEST_SCENARIOS.
- 학습 비중: Configure, Mock Runtime, 3D Scene.
