# UI REFERENCE

현재 `references/viam-screenshots/`는 **비어 있음**(캡처 미제공). 아래는 공식 문서 텍스트 기반 구조 정보이며, 색상·여백·타이포그래피는 캡처 수령 전까지 **확정하지 않음**. 임의로 "Viam과 동일"이라고 주장하지 않는다.

## 확인된 UI 구조 (문서 기반)
- 머신 페이지 탭: CONFIGURE / CONTROL / LOGS / CONNECT (+ 3D Scene). 상단 Part 선택기.
- Configure: Builder(리소스 카드·`+` 추가·모델 선택·Attributes·Save), JSON 모드, 각 컴포넌트의 Test 섹션, Quick test tray, fragment 카드(Variables 섹션).
- Config 충돌 시 "Config out of date" 배너 → Review → Merge changes / Save anyway / Discard changes and reload.
- Control: 리소스/서비스별 카드, Motion Move 섹션(Motion service, Destination frame 기본 world, Destination pose mm, World state/Constraints JSON, Execute), Code sandbox(TS 브라우저 실행·Py/Go 클라우드).
- Logs: Level / Keyword(regex) / Time range·Live / Source 필터, Activity log 필터, 공유 링크.
- 3D Scene: World 패널, Details 패널(parent, local/world pose, geometry), Settings(Frames/Cameras/Vision refresh), 4모드, Build 시 편집 배너 + Undo/Redo, "+ Obstacle(Simple/Bounds/Complex)".
- Connect: API key ID/값(1회 노출), machine address.

## 클론 UI 원칙
- 데스크톱 우선 개발자 콘솔, 다크/라이트는 토큰으로 분리(CSS variables).
- 독립 브랜드 사용: 이름 `Robot Simulation Club`, Viam 로고·상표·자산 미사용.
- 모든 가상 값에 `MOCK` 배지: Credentials, Motion, Training metrics, Billing.
- 상태 UI: Empty / Loading / Error / Offline / Unsaved를 컴포넌트 단위로 정의.
- 접근성: 키보드 포커스 링, 상태는 색상+텍스트 병기.

## 필요한 레퍼런스 캡처 목록 (30)
(저장 전 API Key·이메일·개인정보 마스킹)

Fleet: ☐ Fleet 전체 ☐ Location 상세 ☐ Machine 등록 다이얼로그 ☐ Fragment 관리 ☐ Dashboard
Configure: ☐ 빈 Builder ☐ 컴포넌트 추가된 Builder ☐ Add Resource 다이얼로그 ☐ 모델 선택 ☐ 컴포넌트 상세 패널 ☐ JSON Editor ☐ History(있다면) ☐ Machine Settings ☐ **Config out of date 배너**
Workspace: ☐ Control ☐ Logs ☐ Connect ☐ 3D Scene Monitor ☐ 3D Scene Build ☐ Motion(Control의 Motion 카드)
Data/Registry: ☐ Data 갤러리 ☐ Data 상세 ☐ Dataset 목록·상세 ☐ Labeling ☐ Training ☐ Registry 목록 ☐ Registry 상세
Org: ☐ Settings ☐ Members/권한 ☐ API Key ☐ Billing

우선 수집 순서(학습 비중 반영): **Configure → Control → 3D Scene → Logs → Connect → 나머지**.
