# IA — Information Architecture & URL Routing

> 범례: ✅ 공식 문서로 확인 · 🟡 부분 확인 · 🧪 학습용 추정/제안 (실제 Viam과 다를 수 있음)

## 1. 전체 메뉴 트리

```
Global Navigation
├─ Fleet
│  ├─ Locations ✅ (org > location > machine, location은 최대 3단계 중첩)
│  │   └─ Location Detail → Machine List → Create Machine
│  ├─ Machines
│  ├─ Fragments ✅ (재사용 설정 블록, $variable, version tag)
│  ├─ Dashboards 🟡 (docs: monitor/dashboards)
│  ├─ Fleet Deployment 🧪(P2)
│  └─ Alerts 🧪(P2)
├─ Data
│  ├─ All Data (Image Gallery / Tabular / Point Cloud) 🟡
│  ├─ Datasets ✅ → Dataset Detail → Labeling(tag=classification, bbox=detection) ✅
│  └─ Training Jobs 🟡 → ML Models
├─ Registry
│  ├─ Modules / Models / Fragments / Applications / Training Scripts ✅(종류)
│  └─ My Modules → Publish Module 🧪(가상)
├─ Organization
│  ├─ Settings · Members · Roles & Permissions ✅ · API Keys ✅ · Billing ✅(owner 전용)
├─ User Settings / Documentation / Help  🧪

Machine Workspace  (/machines/:id/...)
├─ Configure  ✅ Builder | JSON | (History 🧪) | Machine Settings
├─ Control    ✅ (공식 탭명은 CONTROL, "TEST" 탭 아님) Resource Cards | Code Sandbox
├─ Logs       ✅ Level / Keyword(regex) / Time range / Source
├─ Connect    ✅ API key ID·address·SDK 코드 (코드 샘플 내용은 🟡)
├─ 3D Scene   ✅ 4 모드: Monitor | Build | Move | Replay
└─ Motion     🟡 (공식은 Control 탭의 Motion 카드 + 3D Scene Move 모드; 독립 탭은 🧪 제안)
```

### 사용자 요청서 대비 보정 사항 (조사 결과)
| 요청서 | 공식 문서 확인 결과 | 클론 결정 |
|---|---|---|
| 3D Scene = Monitor/Build | Monitor, Build, **Move, Replay** 4모드 | P1은 Monitor/Build, Move는 Motion 화면과 통합, Replay는 P2 |
| Operator 역할 | Operator는 **CONTROL 탭만** 볼 수 있음 (Configure/Logs/Connect 불가). 세 번째 역할 **Member**는 별도 access policy 필요 | Mock Role Switcher에 Owner/Operator/Member 3종 |
| Configure > History | 공식 페이지에서 History UI 미확인(CLI 기능으로 추정) | 🧪 학습용 기능으로 구현, UI 주장 안 함 |
| Location | 최대 3단계 중첩 | Location에 `parentId` 허용, 깊이 제한 3 |
| Billing | **org owner만** 열람 | 권한 매트릭스에 반영 |

## 2. URL Routing (Next.js App Router)

| 경로 | 화면 | 우선순위 |
|---|---|---|
| `/` | → `/fleet` redirect | P0 |
| `/fleet` | Fleet 홈 (Locations/Machines 탭) | P0 |
| `/fleet/locations/[locationId]` | Location 상세 + Machine 목록 | P0 |
| `/fleet/machines` | 전체 Machine 목록 | P0 |
| `/fleet/fragments` , `/fleet/fragments/[id]` | Fragment 목록/상세 | P1 |
| `/fleet/dashboards` | 대시보드 | P1 |
| `/fleet/deployments`, `/fleet/alerts` | 배포/알림 | P2 |
| `/machines/[machineId]` | → `/configure` redirect | P0 |
| `/machines/[machineId]/configure` | Builder (`?view=json\|history\|settings`, `?resource=motor-1`) | P0 |
| `/machines/[machineId]/control` | 제어 카드, `?tab=sandbox` | P0 |
| `/machines/[machineId]/logs` | 로그 (`?level=&q=&source=&from=&to=`) | P0 |
| `/machines/[machineId]/connect` | SDK 연결 | P0 |
| `/machines/[machineId]/scene` | 3D Scene (`?mode=monitor\|build`) | P1 |
| `/machines/[machineId]/motion` | Motion | P1 |
| `/data`, `/data/[dataId]` | All Data / 상세 | P1 |
| `/data/datasets`, `/data/datasets/[id]` | Dataset / Labeling | P1 |
| `/data/training`, `/data/training/[jobId]` | Training | P1 |
| `/registry`, `/registry/[type]/[id]`, `/registry/mine` | 카탈로그 | P1 |
| `/organization/(settings\|members\|roles\|api-keys\|billing)` | 조직 | P1 |

> 요청서의 폴더 구조는 `machine/[machineId]`였으나, 복수형 `/machines/[machineId]`가 Viam 실제 URL 관례에 가까워(🟡) 변경 제안. `3d-scene` 폴더명은 숫자 시작이라 `scene`으로 단순화. 승인 필요(검토 항목 #3).

## 3. 전역 레이아웃
- **Global Nav**(상단): Fleet / Data / Registry / Organization / Manual(단계별 사용 매뉴얼, 정적 콘텐츠 `src/components/manual/steps.ts`), Org Switcher, Role Switcher(Mock), User.
- **Machine Nav**(Machine 진입 시 2단 탭): Configure · Control · Logs · Connect · 3D Scene · Motion. 둘은 시각적으로 분리.
- Breadcrumb: `Org / Location / Machine / Part`.
- 3-pane 워크스페이스: 좌 Resource Tree · 중앙 Main · 우 Properties (리사이즈 가능).
- 공통 상태: Empty / Loading / Error / Offline / Unsaved changes 배지.
