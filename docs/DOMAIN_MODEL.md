# DOMAIN MODEL

실제 Viam 내부 DB 스키마가 아니라 **공개 문서의 개념/Config 형식**에서 단순화한 학습용 모델. Object · Property · Relationship · Action 관점으로 정리.

## 1. 소유 계층 (Organization Graph)

```
Organization 1─* Location (parentId? 최대 깊이 3)
Location     1─* Machine            (machine은 정확히 1 location, org 간 이동 불가)
Machine      1─* MachinePart        (viam-server 인스턴스 단위, 첫 part = main)
MachinePart  1─1 Configuration ─* ConfigRevision
Organization 1─* Member(User+Role+Scope) / ApiKey / Fragment / RegistryItem
```

## 2. 엔티티 정의

| 엔티티 | 핵심 속성 | Action | 상태/불변식 |
|---|---|---|---|
| Organization | id, name, namespace | create, invite, switch | |
| Location | id, orgId, parentId?, name | create, rename, move, delete | depth ≤ 3, 비어있지 않으면 삭제 경고 |
| Machine | id, locationId, name, status | create, rename, move, delete | status: `awaiting_setup`/`online`/`offline` |
| MachinePart | id, machineId, name, isMain, lastSeen | add, restart | |
| Configuration | partId, components[], services[], modules[], fragments[] | save, discard, import, export | **단일 진실 원천** (Builder/JSON/3D가 공유) |
| ConfigRevision | id, partId, version, config, savedAt, savedBy, source | restore, diff | append-only. source: builder/json/scene/registry/fragment |
| Resource (abstract) | name, api, model, attributes, dependsOn[], frame? | add, remove, reconfigure | **name은 머신 전체 유일**, `builtin` 예약 |
| Component : Resource | api=`rdk:component:<type>` | control, read | |
| Service : Resource | api=`rdk:service:<type>` | execute | `motion/builtin` 기본 존재 |
| Module | moduleId(`ns:name`), version, type=`registry` | install, update, pin | version `latest` or pinned |
| Model | `namespace:family:name`, supportedApi, attributeSchema(Zod) | instantiate | 예: `rdk:builtin:fake` |
| Frame | parent(default `world`), translation(mm), orientation, geometry? | transform | orientation: ov_degrees\|ov_radians\|euler\|quaternion |
| RuntimeState | resourceName, type별 상태, updatedAt | update | **Configuration과 분리** |
| Command | id, resourceName, method, args, issuedAt, issuedBy | execute, cancel | 상태: pending/succeeded/failed |
| Observation | id, source, kind(image\|reading), value, capturedAt, tags[] | capture | |
| LogEvent | id, level, source, message, ts, part, detail? | record | |
| Dataset | id, name, dataIds[], labels | add, remove | |
| Annotation | dataId, kind(tag\|bbox), label, bbox? | add, edit | |
| TrainingJob | id, datasetId, kind, status, metrics(mock), modelId? | start, cancel | Pending→Running→Completed\|Failed |
| Fragment | id, name, description, config, variables(기본값), version(최신 revision) + FragmentRevision(version, config, variables, tag?) | create, saveVersion, setTag, apply, detach, delete | `$variable` 치환, 머신은 `fragments[]`에 참조(id, variables?, version?)만 저장 → effective config로 펼침. 사용 중 삭제 불가 (`src/domain/fragment.ts`) |
| ApiKey | id, scope, role, secretHash(mock) | create, delete | secret은 생성 시 1회만 노출 |
| User/Permission | userId, role(owner\|operator\|member), scope | switch(Mock) | 보안이 아닌 UX 가드 |

## 3. 세 개의 그래프 — 반드시 별개 자료구조

| | ① Organization Graph | ② Dependency Graph | ③ Frame Graph |
|---|---|---|---|
| 질문 | 누가 무엇을 소유/관리? | 무엇이 먼저 준비돼야 동작? | 무엇을 기준으로 위치가 정해짐? |
| 노드 | Org, Location, Machine, Part | Resource | Frame(world + 리소스별) |
| 엣지 | contains | `depends_on` + attribute 참조(예: motor.board) | `frame.parent` |
| 구조 | 트리 | **DAG** (순환 금지) | **트리**(root=`world`) |
| 저장 위치 | 각 엔티티 FK | `Resource.dependsOn` | `Resource.frame.parent` |
| UI | Fleet 트리/Breadcrumb | Configure 노드 그래프 | 3D Scene World Tree |
| 검증 | 깊이≤3 | 순환/미존재/자기참조 | 순환/미존재 parent |

예: `camera-1`의 frame.parent=`arm-1`(공간상 팔 위에 장착)이어도 `depends_on`에 `arm-1`이 없을 수 있음 → 두 그래프는 독립. 공식 문서도 frame(공간)과 depends_on(초기화 의존)을 별도로 기술(둘의 대비를 한 문장으로 서술한 곳은 못 찾음 — 🟡).
참고: Viam은 컴포넌트마다 프레임 2개(`<name>`, `<name>_origin`)를 생성. 클론에서는 단순화하여 1개만 사용(🧪).

## 4. TypeScript 스키마 스케치

```ts
type Status = 'awaiting_setup'|'online'|'offline'
interface Frame { parent: string; translation:{x:number;y:number;z:number};
  orientation:{type:'ov_degrees';value:{x:number;y:number;z:number;th:number}};
  geometry?: {type:'box'|'sphere'|'capsule'|'cylinder'; [dim:string]:number|string} }
interface ResourceConfig { name:string; api:string; model:string;
  attributes:Record<string,unknown>; depends_on?:string[]; frame?:Frame }
interface MachineConfig { components:ResourceConfig[]; services:ResourceConfig[];
  modules:{type:'registry';name:string;module_id:string;version:string}[];
  fragments?: {id:string; variables?:Record<string,unknown>}[] }
```
Zod 스키마는 `src/domain/schemas/`에 두고 타입은 `z.infer`로 파생.

## 5. 상태 전이
- Machine: `awaiting_setup → online ⇄ offline`  (Mock: 사용자가 토글 / Part 연결 시뮬레이션)
- Command: `pending → succeeded|failed`
- TrainingJob: `pending → running → completed|failed`
- MotionExecution: `idle → planning → moving → completed|failed|stopped`
- Config 편집: `clean → dirty → saved(new revision)` / `dirty → discarded`


## Capability 🧪 (학습용)
`capabilities: [{name, description?, source, repeat?, steps:[{name?, moves:[{resource, to_deg, speed_dps?}], hold_ms?}]}]` (설정의 선택 필드). 세 겹의 수치: 하드 한계(MJCF range → `attributes.limits.range_deg` 우선 → servo min/max), 운영 한계(중심 ± 하프레인지의 80%), 동작 정의(단계별 목표). 하드 초과는 오류, 운영 초과·추정 출처는 경고. 실행 상태(`CapabilityRunState`)는 설정이 아닌 휘발성 상태.

## Semantic Graph 🧪 (학습용)
| 개념 | 설명 |
|---|---|
| SemGroup | 하위 시스템 이름(예: left_leg). 리소스 이름과 겹치면 안 됨 |
| SemRelation | from → to + type(part_of / mirror_of / senses / actuates / kind_of) |
Dependency Graph·Frame Graph와 별개 자료구조이며 설정의 `semantics` 필드에 저장된다.
