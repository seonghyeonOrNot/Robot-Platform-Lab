# ARCHITECTURE

## 1. 레이어 (의존 방향 ↓ 만 허용)

```
Presentation  src/app, src/components      React 컴포넌트. 도메인 객체를 직접 변경 금지
   ↓
Application   src/application/services      유스케이스(MachineService, ConfigService, ControlService, ...)
   ↓                                        트랜잭션 + 이벤트 발행
Domain        src/domain                    순수 TS: models, Zod schemas, graphs, validation (React/IO 의존 없음)
   ↓
Repository    src/repositories              인터페이스 + IndexedDB/LocalStorage 구현
Runtime       src/runtime                   Runtime 인터페이스 + MockRuntime
```
규칙: (1) UI는 Service 호출 + Store 구독만. (2) Domain은 어떤 레이어도 import하지 않음. (3) Config / RuntimeState / LogEvent / Observation은 **별도 저장소·별도 store slice**.

## 2. 데이터 흐름 (명령 한 건)
```
MotorCard.onRun → ControlService.execute(machineId, cmd)
  → permission guard(Mock) → Runtime.execute(cmd)  [MockRuntime]
  → RuntimeState 갱신 → EventBus.emit('command.executed')
  → LogService.record(INFO "SetPower: 0.4", source=motor-1)
  → Zustand store 갱신 → Control/Logs/Scene/Dashboard가 구독하여 재렌더
```

## 3. 이벤트 버스 (화면 간 연결)
| 이벤트 | 발행 | 구독 |
|---|---|---|
| `machine.created` | MachineService | ConfigService(빈 config + revision 0) |
| `config.saved` | ConfigService | HistoryService(revision), LogService, Runtime.reconfigure, Scene |
| `resource.added/removed` | ConfigService | Control(카드), Connect(예제), Runtime(상태 생성/폐기) |
| `command.executed` | ControlService | LogService, Dashboard |
| `observation.captured` | Runtime/Camera | DataService |
| `dataset.changed` | DataService | TrainingService |
| `training.completed` | TrainingService | RegistryService(가상 Model 등록) |
| `module.installed` | RegistryService | ConfigService(modules[] + 리소스 추가) |
| `fragment.applied` | FragmentService | ConfigService(병합) |
| `scene.saved` | SceneService | ConfigService(frame 갱신) |
단일 진실 원천: **Configuration**. Builder/JSON/Scene Build는 각자 draft를 만들고 `ConfigService.save()`만이 확정. `config.saved` 시 Runtime이 reconfigure(공식: 저장 시 서버 자동 reload).

## 4. Mock Runtime 인터페이스

```ts
export interface Runtime {
  connect(machineId: string): Promise<void>
  disconnect(): Promise<void>
  reconfigure(config: MachineConfig): Promise<ReconfigureResult>  // 리소스별 ready/error
  execute(cmd: Command): Promise<CommandResult>
  getState(resource: string): RuntimeState
  subscribe(cb: (e: RuntimeEvent) => void): Unsubscribe     // state/log/observation
  capture(resource: string): Promise<Observation>
  setStatus?(s: 'online'|'offline'): void                   // Mock 전용 훅
}
```
- `MockRuntime`: tick 루프(예: 20Hz)로 목표값에 선형 보간(servo angle, motor rpm ramp), 결정적 난수 시드, 오류 주입 옵션(로그 WARN/ERROR 시나리오).
- `RealRuntime`(범위 외): 같은 인터페이스를 gRPC/WebRTC로 구현할 자리만 문서화.
- Runtime은 Config를 읽기만 하고 수정하지 않는다.

## 5. 기술 스택 & 환경 결정
- Next.js(App Router)+TS, Tailwind, shadcn/ui, React Flow(`@xyflow/react`), Monaco(`@monaco-editor/react`), R3F+Drei, Zustand, Zod, Recharts, `idb`, Vitest, Playwright.
- **환경 확인**: Node v22.14.0, npm 10.9.2. `/Users/seonghyeon/kpi` 루트에는 이미 `helixbeam-form`(Vite+React19+three+zustand) 프로젝트와 다수의 STP/HTML 작업물이 섞여 있고 git 저장소가 아님 → **새 하위 폴더 `robot-platform-lab/`에 독립 프로젝트로 생성**, 기존 파일은 건드리지 않음. (Vite→Next 변경 영향 없음.)
- 영속화: Repository 인터페이스 뒤에서 IndexedDB(`idb`). 로그/관측은 IndexedDB, 작은 설정은 같은 DB. 스키마 버전 필드를 두고 마이그레이션 훅 준비.
- SSR 주의: Monaco/R3F/React Flow는 `dynamic(..., {ssr:false})`, 저장소는 클라이언트 전용 초기화(hydration 불일치 방지).

## 6. 컴포넌트 구조 (요약)
```
components/
  layout/   GlobalNav, MachineNav, Breadcrumb, ResizablePanels, RoleSwitcher
  fleet/    LocationTree, MachineTable, CreateMachineDialog, StatusBadge
  builder/  ResourceList, AddResourceDialog, ModelPicker, DependencyGraph,
            AttributeForm, FrameForm, JsonEditor, HistoryDiff, UnsavedBar
  control/  CardRegistry, MotorCard, ServoCard, ArmCard, GripperCard, BoardCard,
            CameraCard, SensorCard, BaseCard, GenericCard, CodeSandbox
  scene/    SceneCanvas, WorldTree, DetailsPanel, TransformGizmo, ModeToggle
  data/ registry/ org/ common/(EmptyState, ErrorState, MockBadge, Toast)
```

## 7. 폴더 구조
요청서 구조 + 보강: `src/events/`(EventBus), `src/domain/graphs/{dependency,frame}.ts`(분리), `src/mock/seed/`, `src/runtime/cards-registry`(리소스 타입→카드 매핑은 presentation), `tests/{unit,e2e}`, `references/viam-screenshots/`.

## 8. 테스트 전략
- Vitest: 그래프(순환 탐지, 위상정렬), Config 검증, ConfigService 리비전/Diff, MockRuntime 보간, 이벤트 연결.
- Playwright: `TEST_SCENARIOS.md`의 시나리오 16개 중심.
