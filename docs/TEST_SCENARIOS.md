# TEST SCENARIOS

E2E(Playwright) 통합 시나리오 16개 + 핵심 단위 테스트(Vitest).

## E2E
| # | 시나리오 | 기대 결과 | Phase |
|---|---|---|---|
| 1 | Location, Machine 생성 | 목록·Breadcrumb 표시, status=awaiting_setup | 1 |
| 2 | Machine을 Online으로 전환 | 상태 배지 Online, Control 활성 | 1 |
| 3 | Board, Motor, Servo, Camera, Sensor 추가 | Resource 목록 5개 | 2 |
| 4 | Builder 추가분이 JSON에 동일 반영, JSON 편집분이 Builder에 반영 | 두 화면 동일 Config | 2 |
| 5 | motor→board 의존성 설정 후 저장 | revision 생성, 그래프 엣지 표시 | 2 |
| 6 | 순환/미존재 depends_on, 중복 이름, `builtin` 이름 | 검증 오류, 저장 차단 | 2 |
| 7 | Control 열기 | 5개 리소스 카드 자동 생성 | 3 |
| 8 | Motor SetPower 0.4 실행 | RuntimeState power=0.4, isMoving | 3 |
| 9 | 위 명령 | Logs에 INFO `SetPower: 0.4` (source=motor-1) | 3 |
| 10 | Camera Capture | Data에 Observation(image) 등록 | 5 |
| 11 | 이미지를 Dataset에 추가 | Dataset 항목 수 +1 | 5 |
| 12 | Mock Training 완료 | Registry에 가상 Model 등록 | 5 |
| 13 | Frame translation 변경 | 3D 객체 위치 갱신 | 4 |
| 14 | Build Mode 이동 후 저장 | JSON의 frame 값 갱신, 새 revision | 4 |
| 15 | History에서 이전 버전 복구 | Config·Control 카드·Scene 원복 | 2 |
| 16 | 새로고침 | 저장된 모든 상태 유지 (Unsaved draft는 경고) | 전체 |

### E2E 구현 현황 (Playwright, `tests/e2e/`)
- `scenarios.spec.ts`: 위 16개를 **한 컨텍스트에서 순서대로** 실행(앞 시나리오의 Machine·설정·Dataset을 이어 씀). Monaco CDN은 차단하고 textarea 폴백(8초 후)으로 JSON을 편집 → 네트워크 없이 결정적. 시나리오 6(검증 4종)이 폴백 대기 때문에 ~35초로 가장 느리다.
- `phase6.spec.ts`(보강, 독립 컨텍스트): 17 Fragment 생성→태그→변수와 함께 적용→사용 중 삭제 차단→Dashboard 반영 / 18 Role Switcher(Billing Owner 전용, Operator는 Control만) / 19 API Key 비밀값 1회 노출·마지막 Owner 보호.
- Role은 메모리 상태라 새로고침하면 Owner로 초기화된다 → 역할 전환 뒤에는 클라이언트 내비게이션만 사용.
- 실행: `npm run e2e` (설치된 Google Chrome 사용, `channel: 'chrome'`).

## 단위 테스트 핵심
- `dependencyGraph`: 순환 탐지, 위상정렬, 자기참조, 존재하지 않는 대상.
- `frameGraph`: root=world, parent 순환 금지, 월드 포즈 합성(translation+orientation).
- **두 그래프 독립성**: camera.frame.parent=arm, depends_on=[] 가 유효함을 검증.
- `validateConfig`: 이름 유일, 필수 attribute. Fragment가 펼쳐진 **effective 설정**에 대해 검증(`ConfigService.validate`) — Fragment 리소스와 로컬 리소스 이름 충돌은 `FRAGMENT_NAME_CONFLICT`.
- Fragment(`tests/unit/fragment.test.ts`): `$var`/`${var}` 치환(타입 유지), 버전/태그 해석, 이름 충돌·없는 Fragment·없는 버전, apply가 revision(source=fragment) 생성, 최신 따라가기만 전파·고정/태그는 비전파, 사용 중 삭제 차단.
- Organization: 마지막 Owner 보호, API Key 비밀값 미저장, `can(role, action)` 매트릭스.
- `ConfigService`: save→revision append, restore→새 revision(이력 보존), diff.
- `MockRuntime`: 보간 수렴, stop 즉시 정지, reconfigure 시 제거된 리소스 상태 폐기.
- 권한: Operator는 Configure 라우트 접근 시 차단 UI(보안 아님을 주석화).

## 비기능
- 빌드·타입체크·린트 통과, SSR hydration 경고 0, 콘솔 에러 0.


## 20. MJCF 가져오기 (보강)
파일 업로드 → 미리보기(컴포넌트 수·경고) → 가져와서 저장(source=import) → Builder 목록에 root/imu/hip/knee/foot 표시, History에 import 기록. 변환 정확성(단위·좌표 합성·parent)은 `tests/unit/mjcf.test.ts`.

## 24. 3D 자세 만들기 (보강)
모드 토글 → 패널 표시 → 돌린 관절 없음 → 단계 저장·재생 비활성(E2E 25). 끌기 각도 계산은 `kinematics.test.ts`(jointOf, jointFrame, signedAngleDeg). 실제 끌기는 브라우저에서 수동 확인.

## 23. 현재 자세 저장 (보강)
Control에서 neck_yaw 서보를 100°로 이동 → 클라이언트 내비게이션으로 Capabilities → head_shake에서 "현재 자세를 새 단계로" → 새 단계의 neck_yaw 목표가 관절 각도(42.7°)로 채워짐(E2E 24). 계산은 `capability.test.ts`의 captureMoves.

## 22. Capabilities (보강)
MJCF(neck_yaw) 가져오기 → Capabilities 탭에서 head_shake 2단계 정의 → 하드 한계 밖 값은 오류 표시 → 시뮬레이션 재생 → Save → Control → Actions에서 실행해 completed 확인(E2E 23). 시뮬레이션·실행 화면에 3D 미리보기가 함께 보인다. 정기구학은 `tests/unit/kinematics.test.ts`, 계획·검증은 `tests/unit/capability.test.ts`, 실행은 `capability-service.test.ts`.

## 21. Semantics (보강)
MJCF(left_knee/right_knee) 가져오기 → Semantics 탭에서 이름 규칙 제안 → 적용·Save → 관계 삭제 → Discard → 3D Scene World 패널을 '하위 시스템'으로 전환해 left_leg/legs 확인. 규칙·검증은 `tests/unit/semantic.test.ts`.

## 22. MJCF + STL 형상 (보강)
XML+STL 선택 → 'STL 1/1' 확인 → 저장 → 3D Scene `data-shape-count`=1 → '형상' 체크 해제 시 0. 변환·자산은 `tests/unit/mjcf.test.ts`, `tests/unit/asset-service.test.ts`.

## 26. Manual (보강)
상단 Manual 메뉴 → /manual 진입, 진행도 "1 / 12" → 다음/이전 이동 → `?step=capability` 직접 진입 시 성공 확인 표시 → Fleet 하단 "매뉴얼 보기" 링크(E2E 26). 콘텐츠 일관성(id 유일·5분 따라하기 참조·그룹)은 `tests/unit/manual.test.ts`. 화면 라벨이 바뀌면 `steps.ts`와 이 시나리오를 함께 고친다.
