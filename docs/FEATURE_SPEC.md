# FEATURE SPEC — 화면별 기능과 우선순위

P0 핵심 · P1 후속 · P2 고급. 우선순위는 **학습 프로젝트용**이며 Viam의 실제 우선순위가 아님.
학습 비중이 높은 영역(★): **Configure, Mock Runtime(Control), 3D Scene**.

표기: ✅확인 🟡부분 🧪제안

## 1. Fleet
| 기능 | P | 근거 |
|---|---|---|
| Location CRUD (3단계 중첩) | P0 | ✅ |
| Machine CRUD / 이동(같은 org 내) / 삭제 | P0 | ✅ (org 간 이동 불가) |
| Connection Status: Online / Offline / Awaiting setup | P0 | 🟡 |
| Machine Part (1 machine → N part) | P1 | ✅ |
| Fragment CRUD, 적용, `$variable`, version tag | P1 | ✅ |
| Dashboards (가상 센서 차트, Recharts) | P1 | 🟡 |
| Fleet Deployment, Alerts | P2 | 🧪 |

## 2. Configure ★
| 기능 | P | 비고 |
|---|---|---|
| Builder: Resource 목록·검색·유형 필터(Component/Service/Module) | P0 | |
| Add Resource → Model 선택 다이얼로그 | P0 | |
| Dependency Graph (React Flow), depends_on 편집 | P0 | |
| Attributes 폼 (모델별 Zod 스키마에서 생성) | P0 | |
| JSON 모드 (Monaco) — Builder와 **동일 store** | P0 | ✅ 공식도 동일 config 편집 |
| Save / Discard / Unsaved 경고 | P0 | |
| Validation: 이름 중복(**머신 전체 유일**), 필수값, 순환/미존재 depends_on, 예약어 `builtin` | P0 | ✅ |
| "Config out of date" 충돌 흐름 (Merge / Save anyway / Discard) | P1 | ✅ 공식 UX를 모방 |
| Frame 편집: parent, translation(mm), orientation, geometry | P1 | ✅ 기본 parent=`world` |
| History: 저장 리비전, Diff, 복구 | P1 | 🧪 (공식 UI 미확인) |
| Data Capture 설정 (주기·메서드) | P1 | ✅ capture/sync는 별개 단계 |
| Test Panel (리소스 단위) | P1 | ✅ |
| Remote Parts / AI Assistant | P2 | |

Component 우선 지원: Board, Motor, Servo, Camera, Sensor, Arm, Gripper (+Base, Generic은 Phase 3 이후).
Config 구조는 `components[] / services[] / modules[]` + `name, api, model, attributes, depends_on, frame`. 공식 문서에서 `api`(현행)와 `type`(구 템플릿 표기) 혼용 확인 → `api` 사용.

## 3. Control ★ (Mock Runtime)
Configure의 리소스 → 카드 자동 생성 (`resourceType → CardComponent` 레지스트리).
| 리소스 | 명령 | RuntimeState |
|---|---|---|
| Motor | SetPower, GoFor, Stop | power, rpm, position, isMoving |
| Servo | Move, GetPosition, Stop | angle |
| Arm | MoveToJointPositions | joints[] |
| Gripper | Open, Grab, Stop | state |
| Board | GPIO Get/Set | pins{} |
| Camera | GetImage | (Observation 생성) |
| Sensor | GetReadings | (Observation 생성) |
| Base | MoveStraight, Spin, Stop | v, ω |
| Generic | DoCommand(JSON) | - |
모든 명령 → `Command` 기록 → `RuntimeState` 갱신 → `LogEvent` 생성(자동). Code Sandbox는 **미리 정의된 가상 명령만** 실행(코드 eval 금지).

## 4. Logs
Level(DEBUG/INFO/WARN/ERROR, 기본 INFO ✅), Keyword(+regex ✅), Time range/Live ✅, Source(리소스명 ✅), Pause, Detail, JSON/CSV Export.

## 5. Connect
Machine ID/Part ID/가상 address, 가상 API Key(ID·마스킹 값, 값은 생성 시 1회만 표시 ✅), Python/TS/Go 예제는 **현재 config의 리소스명으로 동적 생성**. 모든 인증정보에 `MOCK` 배지. 실제 호출 없음.

## 6. 3D Scene ★
> **Phase 4 구현 메모 (학습용 결정)**: 렌더러는 **three.js**(WebGLRenderer + OrbitControls + TransformControls, Z-up·mm 그대로)를 직접 사용한다(R3F 미사용 — 씬 객체를 이름으로 유지해 in-place 갱신하는 구조를 코드에서 그대로 보이게 하기 위함). 처음엔 Canvas 2D 직접 투영으로 만들었으나 조명·깊이 정렬·기즈모 품질 한계로 교체했다. Build는 월드 축 이동 기즈모(+ Details 수치 입력)만 지원하고 회전 기즈모·cylinder·Obstacle·Snapping은 미구현. Move 모드는 Motion 탭으로 통합, Replay는 제외.
| 기능 | P |
|---|---|
| R3F Viewport, Orbit/Pan/Zoom, Grid, Axes | P1 |
| World Panel (Frame Tree) / Details Panel (parent, local·world pose, geometry) | P1 |
| Monitor Mode (읽기 전용, 런타임 상태 반영) | P1 |
| Build Mode: Translate/Rotate, geometry(box/sphere/capsule/cylinder), Undo/Redo, Save→Config | P1 |
| "Frameless components" 그룹 + Add frame | P1 ✅ |
| Obstacle 추가 (`rdk:builtin:obstacle`, geometries attr) | P2 ✅ |
| Local/World, Snapping, Point Cloud, Trajectory | P2 |
| Move 모드 / Replay 모드 | P2 (Move는 Motion과 통합 가능) |
| STL/GLTF Import | P2 🧪 (공식 UX 미확인 — 제안 기능) |
단위: 위치 mm. 빌드모드 저장 시 orientation은 `ov_degrees`로 재기록 ✅ (kinematic only, 물리엔진 아님).

## 7. Motion
리소스 선택, Motion service(`builtin`), Reference frame(기본 `world`), Target pose(mm), Constraints(JSON, 선택), Execute/Stop, 상태 `Planning→Moving→Completed|Failed`. 구현은 **선형 보간 Mock Motion**이며 UI에 항상 `Mock Motion` 배지(역기구학·충돌회피 없음).

## 8. Data / 9. Registry / 10. Organization
> **Phase 5 구현 메모**: Observation의 `tags`는 검색용 메타데이터, 학습용 정답 라벨은 별도 `Annotation`(분류 1개/이미지, bbox 다수)으로 분리했다(🧪 학습용 구분 — 공식 문서는 분류 라벨을 'tag'로 부른다). Dataset은 Observation을 복사하지 않고 참조하며 이미지만 담는다. 학습 가능 기준(이미지 ≥4, 분류 라벨 ≥2종 / bbox ≥1)과 Mock 지표 공식은 임의 값이다. Registry는 정적 가상 모듈 3종 + 내가 학습한 Model이며, Add to Machine은 설정 저장까지 한 번에 처리한다(학습용 단순화). 추가된 모듈 리소스가 `modules[]`에 없으면 `MODULE_MISSING` 경고.
- Data: 이미지·센서 목록, 필터(Location/Machine/Component/기간/Tag), 상세, Dataset(추가/제외), Classification tag(이미지 전체)·Bounding box(detection), Mock Training Job(Pending→Running→Completed|Failed, 가상 지표 `MOCK`), 완료 시 Registry에 가상 Model 등록.
- Registry: 검색, 유형 필터(Module/Model/Fragment/…), 상세, semver 버전(미고정=자동 최신 ✅), Add to Machine → **Configure에 modules[] + 리소스 생성** (공식: modules 항목 `type:"registry", name, module_id, version`).
- Organization: Members, Role(Owner/Operator/Member ✅), Scope(org/location/machine ✅), API Key(Owner/Operator, 값 1회 노출 ✅), Billing(owner 전용 ✅), Audit(🧪). 클라이언트 권한 체크는 **UX일 뿐 보안이 아님**.

> **Phase 6 구현 메모**: ① Fragment는 머신 설정의 `fragments: [{id, variables?, version?}]` **참조**만 저장하고(복사 안 함), 실제 실행/검증은 `expandFragments`가 만든 *effective config*를 쓴다(`ConfigService.loadEffective/validate`). `version` 생략=최신 따라가기, 숫자=고정, 영문 시작 문자열=태그(🧪 학습용 설계). 변수는 `$name`/`${name}`, 머신의 `variables`가 Fragment 기본값을 덮어쓴다. 이름 충돌은 오류(Viam의 덮어쓰기 `fragment_mods`는 미구현 🟡). Fragment가 새 revision/태그 이동으로 effective 설정이 바뀌면 참조 머신만 `fragment.changed`로 reconfigure. ② Dashboard의 센서값은 (머신, 센서, 시각)의 결정적 **가상 신호**이며 Data 캡처와 무관(🧪). ③ Organization의 `can(role, action)`은 UX 가드이며 보안이 아니다. 아래 표는 *초안*이고 실제 구현 매트릭스는 `src/domain/organization.ts`(Owner 전부, Member=Billing·멤버/키 관리 제외, Operator=조회+Control)를 따른다.

### 권한 매트릭스(초안, 🟡 — Phase 6 이전 fine-grained-permissions 문서 추가 조사 필요)
| 기능 | Owner | Operator | Member |
|---|---|---|---|
| Configure/Logs/Connect 탭 | ✔ | ✘ | access policy 의존 |
| Control 탭 | ✔ | ✔ | access policy 의존 |
| Config 편집 | ✔ | ✘ | ✘ |
| Billing / 조직·모듈 삭제 | ✔ | ✘ | ✘ |


### MJCF 가져오기 (Phase 6 이후 추가) 🧪
`src/domain/mjcf.ts`의 `importMjcf`/`mergeImported`. body→frame, hinge 관절→servo, 최상위 body→base, site→sensor/generic. m→mm, 회전은 quaternion. 서보 범위는 0 기반(min=0,max=hi-lo)이며 원본 범위는 `attributes.mjcf.range_deg`. 저장은 `ConfigService.save(source='import')` 한 경로. Open Duck Mini V2(관절 14·리소스 20개)로 검증.


### 3D에서 끌어 자세 만들기 🧪
Capabilities 시뮬레이션 영역의 "자세 만들기"(`capabilities-view.tsx`). `SceneCanvas`의 `onJointDrag`: 부품을 누르면 `jointOf`가 그 부품을 움직이는 가장 가까운 관절(자기 또는 조상 중 회전축 보유)을 고르고, `jointFrame`이 월드 회전축·중심을 구한다. 축에 수직인 평면에 시선 레이를 교차시켜 시작 지점 대비 부호 있는 각도(`signedAngleDeg`)를 구해 시작 각도에 더한다. 하드 한계로 clamp, 운영 한계 밖이면 경고 색. 만든 자세는 `captureMoves`로 새 단계가 된다("마지막 단계 자세/로봇 현재 자세 불러오기" 지원). 한 부품은 자신을 소유한 하나의 관절만 돌린다(예: 머리 형상이 head_roll 소유면 yaw는 그 위 부품을 끌어야 함). 편집 중 재생은 막는다.

### 현재 자세 저장 🧪
Configure → Capabilities의 "현재 자세를 새 단계로": Mock 런타임의 servo 상태를 관절 각도로 환산(`jointAnglesFromStates`)해, 직전 단계까지 누적된 자세와 0.5° 넘게 다른 관절만 새 단계 이동으로 만든다(`captureMoves`, 순수 함수). 각 단계의 카메라 버튼은 그 단계 관절 목표를 지금 각도로 갱신한다. Online Machine에서만 사용 가능. 결과는 draft이므로 Save해야 확정된다.

### Control의 3D 패널 🧪
Control → Resources 탭 오른쪽에 접을 수 있는 3D 패널(`control/scene-panel.tsx`). 3D Scene Monitor와 같은 렌더러·저장된 설정·런타임 servo 상태를 읽기만 하며, 카드를 누르면 해당 부품이 강조된다. 화면을 오가지 않고 서보 움직임을 본다.

### Capabilities (Phase 6 이후 추가) 🧪
`src/domain/capability.ts`, `capability-service.ts`. 동작을 단계(steps) 순서로 정의 → `planCapability`가 단계별 이동·유지 프레임을 계산 → 같은 계획을 (a) Configure의 로컬 시뮬레이션과 (b) Control → Actions의 Mock 실행이 공유. 실행은 한계 위반·오프라인·중복 실행을 거부하고 로그(source=capability)를 남기며 Machine offline/삭제/설정 저장 시 자동 정지. 수치 출처 필드로 신뢰도를 구분. 정기구학 🧪: `worldPoses(config, overrides, jointAngles)`가 로컬 회전 = 기준 회전 ∘ Rot(축, θ)로 계산(축은 MJCF 가져오기 때 `attributes.mjcf.axis`에 저장, hinge만). 자식 Frame과 STL 형상이 부모 관절을 따라 움직인다. 입력: Capability 시뮬레이션 미리보기 · Control → Actions 실행 · 3D Scene Monitor(런타임 servo 상태, 관절각 = servo 각도 + zero_offset). Build 모드는 기준 자세. 관절 pos 오프셋·ball/slide 관절·충돌 검사는 미지원.

### Semantic Graph (Phase 6 이후 추가) 🧪
`src/domain/graphs/semantic.ts`. 설정의 선택 필드 `semantics: {groups:[{name,label?}], relations:[{from,to,type}]}`. 관계 5종: part_of, mirror_of, senses, actuates, kind_of. 노드는 리소스 또는 그룹 이름. 검증: 없는 노드·자기참조·그룹/리소스 이름 충돌·part_of 순환(오류), 대칭 유형 불일치·senses/actuates 원천 유형(경고). 리소스 삭제/이름 변경 시 관계 자동 정리·추종. `suggestSemantics`는 left_/right_·neck/head 이름과 sensor의 frame 부모로 초안을 만든다(추정, 사용자 확인 후 적용). 화면: Configure → Semantics, 3D Scene World 패널의 '하위 시스템' 보기. 영향 분석·Dashboard 연동은 아직 없음. Viam 공식 기능으로는 확인되지 않음(🟡).


### MJCF 형상(STL) 표시 🧪
`importMjcf`가 시각용 mesh geom을 `visuals`(리소스 frame 기준 mm·quaternion·rgba·scale)로 돌려주고, `AssetService`가 STL 바이트와 함께 Asset 저장소(IDB `meshAssets`, `visualSets`, DB v6)에 저장한다. 설정(Configuration)과 별도 저장 — 용량이 크고 '설정'이 아니라 '모양'이기 때문. 3D Scene은 STLLoader로 읽어 mm 스케일(×1000)로 그린다. Machine 삭제 시 자산도 삭제. 형상이 있는 리소스는 마커를 숨기고 형상을 선택 대상으로 쓴다. 관절 각도에 따른 움직임(FK)은 없음.

### Manual (Phase 6 이후 추가)
`/manual` — 처음 쓰는 사람을 위한 단계별 매뉴얼(정적 콘텐츠, 서버·저장소 없음). 12단계(소개~자주 겪는 문제), `?step=<id>`로 단계 이동, 소개에 "5분 따라하기"(Fleet→Configure→Control→Capabilities→Actions). 각 단계: 목표 · 따라 하기 · 성공 확인 · 팁/주의. 확인된 사실이 아닌 기능은 🧪 학습용으로 표시.
