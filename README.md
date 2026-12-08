# Robot Simulation Club

로봇 개발 플랫폼(Viam)의 **UX · 정보구조 · 도메인 모델 · Mock Runtime**을 직접 만들어 보며 이해하기 위한 개인 학습 프로젝트입니다. UI를 똑같이 베끼는 것이 목적이 아니라 **객체·관계·상태 흐름**을 이해하는 것이 목적입니다.

> **실제 로봇, Viam API, 인증, 학습 실행은 전혀 없습니다.** 모든 가상 값에는 `MOCK` 표시가 붙습니다. 독립 브랜드이며 Viam의 로고·상표·자산을 사용하지 않습니다. 이 프로젝트는 Viam과 무관한 비공식 학습 자료입니다.

**현재 상태: Phase 0~6 모두 완료** — Fleet · Configure · Control/Logs/Connect · 3D Scene/Motion · Data/Training/Registry · Fragments/Dashboard/Organization · Playwright E2E 26개 · MJCF(+STL 형상) 가져오기 · Semantic Graph · Capabilities(단계별 동작 정의·시뮬레이션) · Manual(처음 쓰는 사람을 위한 단계별 매뉴얼).

- 🌐 **라이브 데모**: <https://robot-platform-lab.vercel.app> — 설치 없이 바로 체험 (Vercel, `main` push 시 자동 배포 · 데이터는 각자의 브라우저 IndexedDB에만 저장)
- 저장소: <https://github.com/seonghyeonOrNot/Robot-Platform-Lab>
- 노션 정리(작성자 개인 워크스페이스, 접근 권한 필요): [화면별 기능·사용법 온톨로지](https://app.notion.com/p/42ec0f61d074819bb4a4fb2ceea5dfb7) · [Viam 분석](https://app.notion.com/p/42bc0f61d0748187b54dd0b223ea64f1)

## 빠른 시작

설치 없이 보려면 [robot-platform-lab.vercel.app](https://robot-platform-lab.vercel.app)을 여세요. 로컬에서 실행하려면:

```bash
git clone https://github.com/seonghyeonOrNot/Robot-Platform-Lab.git
cd Robot-Platform-Lab
npm install
npm run dev        # http://localhost:3100
```

필요한 것: Node.js 20 이상(Next.js 16), 최신 Chrome. 서버 없이 브라우저만으로 동작하며 데이터는 브라우저 IndexedDB(`robot-platform-lab`)에 저장됩니다. **초기화**: DevTools → Application → IndexedDB에서 `robot-platform-lab` 삭제 후 새로고침.

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 (포트 3100) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest 단위 테스트 (174개) |
| `npm run build` / `npm start` | 프로덕션 빌드 / 실행 |
| `npm run e2e` | Playwright E2E 26개. 설치된 Google Chrome 사용, 3100 포트의 dev 서버를 재사용(없으면 자동 기동) |

## 화면 지도

| 화면 | 주소 | 하는 일 |
|---|---|---|
| Fleet · Locations | `/fleet` | Location 트리(최대 3단계)와 Machine 생성·이동·삭제 |
| Fleet · Machines | `/fleet/machines` | 전체 Machine 표, 검색·상태 필터, Go online / Go offline |
| Fleet · Fragments | `/fleet/fragments` | 공유 설정 조각: 변수, 버전·태그, 머신에 적용 |
| Fleet · Dashboards | `/fleet/dashboards` | Fleet KPI, 센서별 가상 차트 |
| Machine · Configure | `/machines/[id]/configure` | Builder(그래프·상세·검증) / JSON / History(Diff·복구) / Settings |
| Machine · Control | `/machines/[id]/control` | 리소스별 제어 카드 자동 생성, 명령 실행, 오류 주입 |
| Machine · Logs | `/machines/[id]/logs` | 레벨·키워드·정규식·소스·기간 필터, Export |
| Machine · Connect | `/machines/[id]/connect` | 가상 연결 정보와 SDK 예제 코드 |
| Machine · 3D Scene | `/machines/[id]/scene` | three.js 뷰. Monitor(읽기) / Build(편집), Frame 편집 |
| Machine · Motion | `/machines/[id]/motion` | Mock Motion Service (목표 좌표로 이동) |
| Data | `/data` | Observations / Datasets(라벨) / Training(Mock) |
| Registry | `/registry` | 가상 모듈·학습한 모델, Add to Machine |
| Organization | `/organization` | Settings / Members / Roles / API Keys / Billing |

상단 **Role** 드롭다운(Owner / Operator / Member)으로 화면 권한 가드를 체험할 수 있습니다. 새로고침하면 Owner로 돌아가며, 클라이언트 가드는 UX일 뿐 보안이 아닙니다.

## 사용법: 10분 둘러보기

1. **Machine 켜기** — `/fleet/machines`에서 `helix-arm`의 **Go online**.
2. **설정** — 이름을 눌러 Configure → 리소스 추가(+)로 `board`, `motor`, `camera`, `sensor` 추가 → motor를 선택해 board에 의존성 연결 → **Save** (History에 새 revision).
3. **제어** — Control의 motor 카드에서 Power `0.4` → **Run**. 상태가 `running · power 40%`로 바뀝니다.
4. **로그** — Logs에서 `SetPower: 0.4` (source=`motor-1`) 확인.
5. **데이터** — camera 카드 **Capture**를 4번 → Data → 이미지마다 분류 라벨 2종(예: `cup`, `box`) → 체크 후 **Dataset에 추가** → Datasets에서 **모델 학습 (Mock)** (약 8초) → Registry에 모델 등록.
6. **공간** — 3D Scene → Build 모드에서 `camera-1`을 선택해 **Add frame** → x 값 입력 → Save. Motion 탭에서 목표 좌표로 이동.
7. **공유** — Fleet → Fragments에서 Fragment 생성(`temp-${zone}` 센서 + 변수 `zone`) → **Apply to Machine**(변수 값 지정) → Dashboards에서 해당 센서 차트 확인.
8. **MJCF 가져오기** — Configure → Builder 목록 위의 업로드(⬆) 버튼 → MuJoCo `.xml` 선택 → 미리보기·경고 확인 → **가져와서 저장**. 관절은 `servo`, 최상위 body는 `base`, site는 센서/generic으로 바뀌고 `frame.parent`가 관절 체인을 따라 연결됩니다(m→mm). 3D Scene에서 확인하세요. XML과 **STL 파일을 함께 선택**(또는 폴더 선택)하면 3D Scene에 강체 형상이 보입니다(툴바 '형상' 체크로 켜고 끄고, '투명도' 슬라이더로 10~100% 조절). 충돌체·액추에이터는 가져오지 않습니다.
9. **Semantics(의미 관계)** — Configure → **Semantics** 탭 → **이름 규칙으로 제안 받기** → 목록 확인 후 적용 → Save. `left_knee part_of left_leg`, `left_knee mirror_of right_knee`, `imu senses base` 같은 관계가 `semantics` 필드로 저장됩니다. 3D Scene의 World 패널에서 **하위 시스템** 보기로 전환해 다리·머리 단위로 볼 수 있습니다.
10. **Capabilities(동작 정의)** — Configure → **Capabilities** 탭에서 `head_shake` 같은 동작을 ①②③ 단계 순서로 정의합니다(단계마다 관절 목표 각도·속도·유지 시간). 관절의 하드 한계(MJCF range 등)·운영 한계(하드의 80%)와 비교해 검증하고, **재생**으로 순서대로 시뮬레이션한 뒤 Save. **자세 만들기**를 켜면 3D에서 부품을 끌어 관절을 돌려 자세를 만들고(하드 한계 밖으로는 안 돌아감) **이 자세를 새 단계로** 저장할 수 있습니다. **현재 자세를 새 단계로** 버튼은 Mock 로봇의 지금 관절 각도(Control·3D에서 만든 자세)를 직전 단계와 달라진 관절만 새 단계로 저장합니다. 저장된 동작은 Control → **Actions**에서 Mock 로봇으로 실행합니다. 수치는 출처(MJCF/데이터시트/직접 측정/추정)를 함께 기록하며 Viam 공식 기능이 아닌 학습용입니다 🧪.
10. **권한** — Organization에서 API Key를 만들면 비밀값이 **한 번만** 보입니다. Role을 Operator로 바꾸고 Machine에 들어가 보세요(Control 탭만 허용).

## 핵심 개념

- **Configuration이 단일 진실 원천**: Builder · JSON · 3D Build가 하나의 draft를 공유하고, 확정은 `ConfigService.save()` 한 경로뿐입니다. 저장할 때마다 append-only revision이 쌓이며 복구도 새 revision입니다. Runtime은 **저장된** 설정만 실행합니다.
- **네 가지 데이터는 따로 저장**: Configuration / RuntimeState(휘발) / LogEvent / Observation.
- **세 그래프는 별개**: Semantic Graph(`semantics`: part_of·mirror_of·senses·actuates·kind_of, 🧪 학습용 설계)도 아래 두 그래프와 섞지 않습니다.
- **두 그래프는 별개**: Dependency Graph(`depends_on`, 준비 순서)와 Frame Graph(`frame.parent`, 공간 좌표). 위치(Pose)는 저장하지 않고 부모 체인에서 합성합니다(mm, Z-up).
- **Fragment는 참조만 저장**: 머신 설정에는 `fragments: [{id, variables?, version?}]`만 들어가고, 실행·검증은 Fragment를 펼친 *effective 설정*을 씁니다. `version` 생략=최신 따라가기, 숫자=고정, 문자열=태그.
- **데이터 파이프라인**: Observation → Dataset(참조) → 라벨(Annotation) → Training(Mock) → Model → Registry → Add to Machine → Configuration.

## 아키텍처

```
Presentation (src/app, src/components, src/stores)
   ↓
Application  (src/application: services, container.ts = 조립부)
   ↓
Domain       (src/domain: React/IO import 금지, 순수 로직)
   ↓
Repository / Runtime (src/repositories: IndexedDB, MockRuntime)
```

UI는 mock 데이터를 직접 만지지 않고 반드시 Service를 거칩니다. 자세한 설명은 [ARCHITECTURE](docs/ARCHITECTURE.md).

기술 스택: Next.js 16(App Router) · React 19 · TypeScript · Tailwind v4 · Zustand · Zod · idb · @xyflow/react · three.js · Monaco(CDN, 실패 시 textarea) · Vitest · Playwright.

## 문서

- [IA & 라우팅](docs/IA.md)
- [기능 명세](docs/FEATURE_SPEC.md) — Phase별 구현 메모 포함
- [도메인 모델](docs/DOMAIN_MODEL.md)
- [아키텍처](docs/ARCHITECTURE.md)
- [UI 레퍼런스 & 캡처 목록](docs/UI_REFERENCE.md)
- [구현 계획](docs/IMPLEMENTATION_PLAN.md)
- [테스트 시나리오](docs/TEST_SCENARIOS.md) — E2E 16개 + 보강 3개
- [CLAUDE.md](CLAUDE.md) — 프로젝트 원칙(확인된 사실 ✅ / 학습용 설계 🧪 / 미확인 🟡 구분)

## 테스트

- 단위(`tests/unit`): 의존성·프레임 그래프, 검증, ConfigService, MockRuntime, 모션, 데이터/학습, Fragment, 조직 권한.
- E2E(`tests/e2e`): `scenarios.spec.ts`(시나리오 1~16, 한 컨텍스트에서 순서대로) + `phase6.spec.ts`(Fragment · Role · API Key · MJCF 가져오기 · Semantics · Capabilities). Monaco CDN은 차단하고 textarea 폴백으로 편집합니다. 시나리오 6은 폴백 대기 때문에 약 35초 걸립니다.

## 알려진 한계

- MJCF 가져오기는 body/joint/site와 시각용 mesh(STL)를 변환합니다(충돌체·primitive geom·actuator·`<include>`·xyaxes 미지원). 형상은 설정이 아니라 이 브라우저의 Asset 저장소(IndexedDB)에만 저장되며, STL은 저장소에 올리지 않습니다(라이선스). 형상은 관절을 움직여도 따라 움직이지 않는 정적 자세(0 각도)입니다. 서보 각도는 0 기반으로 옮기고 원래 범위는 `attributes.mjcf`에 기록합니다 🧪.
- Fragment의 `modules`는 effective 설정에는 합쳐지지만 Builder의 Modules 목록에는 보이지 않습니다.
- Apply 대화상자에서 숫자처럼 보이는 변수는 숫자로 변환됩니다(`"007"` → `7`).
- Member의 Scope는 표시만 하고 화면 필터링에 적용하지 않습니다. Role은 새로고침 시 초기화됩니다.
- Connect의 SDK 예제는 Python 연결부만 공식 문서로 확인했습니다. Monaco 편집기와 Detection Dataset 학습 화면은 브라우저에서 직접 확인하지 못했습니다.
- `npm audit`에 취약점 2건(dompurify 계열, monaco-editor 경유)이 있으며 학습용 로컬 앱이라 위험은 낮다고 판단했습니다.

## 참고한 공식 문서 (2026-12-06 열람)

docs.viam.com: hardware/machine-configuration, hardware/configure-hardware, reference/services/frame-system, visualization/3d-scene(+build/monitor), organization/overview, organization/rbac, organization/api-keys, fleet/overview, hardware/fragments, data/overview, data/capture-sync/overview, train/annotate-data, monitor/default-interface, monitor/troubleshoot, motion-planning.

## 스크린샷

`references/viam-screenshots/`는 로컬 참고용 폴더입니다. Viam 화면 캡처는 저작권·개인정보(API Key 등) 문제로 저장소에 올리지 않습니다.
