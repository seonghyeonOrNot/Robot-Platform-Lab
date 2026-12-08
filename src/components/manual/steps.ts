/**
 * 서비스 매뉴얼 콘텐츠(정적 데이터). 화면에 실제로 있는 버튼·탭 이름을 그대로 적는다.
 * 화면 문구가 바뀌면 이 파일과 tests/e2e(시나리오 26)를 함께 고친다.
 */
export interface ManualLink { label: string; href: string }
export interface ManualStep {
  id: string
  group: '시작하기' | '부품과 설정' | '보기와 제어' | '동작 만들기' | '정리'
  title: string
  /** 한 줄 요약: 이 단계가 끝나면 무엇을 할 수 있는가 */
  goal: string
  /** 바로 이동 링크 (machineId가 필요한 화면은 Fleet에서 시작) */
  go?: ManualLink
  /** 따라 하기: 순서대로 */
  steps: string[]
  /** 이렇게 보이면 성공 */
  success: string
  tips?: string[]
  warns?: string[]
  /** 확인된 사실이 아니라 학습용 추정이면 true (🧪) */
  learning?: boolean
}

const RAW: ManualStep[] = [
  {
    id: 'intro', group: '시작하기', title: '이 서비스는 무엇인가요?',
    goal: '로봇 개발 플랫폼의 구조(부품·설정·좌표계·상태)를 직접 만져 보며 배우는 학습용 시뮬레이터입니다.',
    steps: [
      '실제 로봇이나 외부 서버는 연결되지 않습니다. 모든 가상 값에는 MOCK 표시가 붙어 있습니다.',
      '데이터(설정·형상)는 이 브라우저에만 저장됩니다. 다른 브라우저나 기기에서는 보이지 않습니다.',
      '화면 윗줄 메뉴: Fleet(Machine 관리) · Data · Registry · Organization · Manual(지금 화면).',
      'Machine 화면의 탭: Configure(설정) · Control(제어) · Logs · Connect · 3D Scene · Motion.',
      '문서에서 ✅는 확인된 사실, 🟡은 미확인, 🧪는 학습용 추정을 뜻합니다. 이 서비스의 Semantics·Capabilities·정기구학은 🧪입니다.',
    ],
    success: '"설정 → 제어 → 3D → 동작"이 한 흐름으로 이어진다는 그림이 잡히면 충분합니다.',
    tips: ['처음이라면 "5분 따라하기"(Fleet → Configure → Control → Capabilities → Actions)부터 해 보세요. 로봇 모델 파일 없이도 됩니다. 3·4번(MJCF, Semantics)은 선택입니다.'],
  },
  {
    id: 'fleet', group: '시작하기', title: '1. Machine 고르기·만들기 (Fleet)',
    goal: '작업할 Machine(로봇 한 대)을 고르거나 새로 만듭니다.',
    go: { label: 'Fleet 열기', href: '/fleet' },
    steps: [
      '윗줄 메뉴에서 Fleet을 엽니다. 왼쪽은 Location(장소) 트리, 오른쪽은 Machine 표입니다.',
      '샘플 Machine(예: helix-arm)의 이름을 눌러 열면 바로 연습할 수 있습니다.',
      '새로 만들려면 Add machine → 이름과 Location을 고르고 만듭니다. 새 Machine은 Awaiting setup 상태로 시작합니다.',
      'Offline/Awaiting setup 상태면 제어할 수 없습니다. Machine 화면 위쪽의 Go online (mock)을 누르면 가상으로 Online이 됩니다.',
    ],
    success: 'Machine 화면이 열리고 Configure · Control · Logs · Connect · 3D Scene · Motion 탭이 보입니다.',
    tips: ['Location은 Machine을 묶는 폴더입니다. Location 추가 버튼(+)으로 만들 수 있습니다.'],
  },
  {
    id: 'configure', group: '부품과 설정', title: '2. 부품 추가하고 저장하기 (Configure → Builder)',
    goal: '부품(리소스)을 추가·편집하고 Save로 확정합니다. 설정이 모든 화면의 기준입니다.',
    steps: [
      'Machine 화면에서 Configure 탭 → Builder 보기를 엽니다.',
      '왼쪽 목록 위의 + (리소스 추가)를 누릅니다. 유형을 servo로 고르고 이름을 `neck`처럼 정한 뒤 Create를 누릅니다.',
      '목록에서 neck을 선택하면 오른쪽에 속성이 나옵니다. min_angle_deg = 0, max_angle_deg = 180으로 입력합니다(동작 한계의 기준이 됩니다).',
      '위쪽 저장 상태 줄에 "저장하지 않은 변경"이 보이면 Save를 누릅니다. 되돌리려면 Discard입니다.',
      '저장할 때마다 새 버전이 생깁니다. History 탭에서 이전 버전과 비교하고 복구할 수 있습니다.',
    ],
    success: '저장 상태 줄이 "저장된 버전 vN, 변경 없음"으로 바뀌고, 가운데 그래프에 neck이 나타납니다.',
    tips: [
      '리소스 이름은 Machine 전체에서 유일해야 합니다.',
      'JSON 탭에서 설정을 텍스트로 직접 볼 수 있습니다. 편집 후에도 Save를 거쳐야 확정됩니다.',
      '가운데 그래프는 "무엇이 먼저 준비되어야 하는가"(depends_on)를 보여 줍니다. 공간 위치(좌표계)와는 다른 그래프입니다.',
    ],
    warns: ['Save 전의 변경은 Control, 3D Scene(Monitor), Logs에 반영되지 않습니다.'],
  },
  {
    id: 'control', group: '보기와 제어', title: '5. 부품을 움직여 보기 (Control)',
    goal: '저장된 설정에서 자동 생성된 제어 카드로 Mock 로봇을 움직입니다.',
    steps: [
      'Machine이 Online인지 확인하고 Control 탭 → Resources를 엽니다.',
      '`neck` 카드의 Angle 슬라이더를 움직이고 Move를 누릅니다. 상태가 moving → idle로 바뀌고 angle 값이 갱신됩니다.',
      '아래의 "최근 명령"에서 보낸 명령과 결과(성공/실패)를 확인합니다.',
      '카드 오른쪽 위의 번개 아이콘(오류 주입)을 누르면 그 부품이 고장난 상태를 연습할 수 있습니다.',
    ],
    success: '카드의 angle이 입력한 값으로 바뀝니다. 로봇 형상(3D)이 있는 Machine은 오른쪽 3D 패널에서 같이 움직입니다.',
    tips: [
      '화면이 넓으면 오른쪽에 3D 패널이 열려 있습니다. 카드를 누르면 해당 부품이 강조됩니다. 접고 펴는 버튼도 있습니다.',
      'Control은 "저장된 설정"만 반영합니다. 저장하지 않은 변경이 있으면 위쪽에 안내가 나옵니다.',
    ],
    warns: ['Mock 로봇의 상태는 페이지를 새로고침하면 초기 자세로 돌아갑니다(설정은 유지).'],
  },
  {
    id: 'capability', group: '동작 만들기', title: '7. 동작을 단계별로 정의하고 시뮬레이션하기 (Capabilities)',
    goal: '"고개 젓기 = ① 오른쪽 ② 왼쪽 ③ 정면"처럼 동작을 순서대로 정의하고 미리 돌려 봅니다.',
    learning: true,
    steps: [
      'Configure 탭 → Capabilities 보기를 엽니다. 왼쪽 입력칸에 동작 이름(예: `nod`)을 쓰고 + 를 누릅니다.',
      '1단계: 관절을 `neck`으로 고르고 목표 각도를 60으로 입력합니다. 옆에 "하드 0~180° · 운영 18~162°"처럼 한계가 표시됩니다.',
      '단계 추가를 눌러 2단계를 만들고 관절 추가 → `neck`, 목표 0을 입력합니다. 단계는 위에서 아래로 실행됩니다. 위/아래 화살표로 순서를 바꿀 수 있습니다.',
      '아래 "시뮬레이션"에서 재생을 누릅니다. 단계 목록이 ① 진행 중 → ② … 로 바뀌고, 관절 게이지가 움직입니다.',
      '문제가 없으면 Save로 저장합니다.',
    ],
    success: '재생이 끝나면 "총 N초 · 2단계"와 함께 단계가 모두 "완료"로 표시됩니다.',
    tips: [
      '하드 한계 = 부품이 허용하는 범위(오류 기준). 운영 한계 = 그중 80%만 쓰는 안전 여유(경고 기준).',
      '수치 출처(MJCF · 데이터시트 · 직접 측정 · 추정)를 함께 기록하세요. "추정"이면 경고가 표시됩니다.',
      '속도를 비워 두면 기본 60°/s입니다. 관절별로 속도를 지정할 수 있습니다.',
    ],
    warns: ['시뮬레이션은 브라우저에서 계산만 하며 Mock 로봇에는 명령을 보내지 않습니다. 실행은 다음 단계입니다.'],
  },
  {
    id: 'actions', group: '동작 만들기', title: '8. 동작 실행하기 (Control → Actions)',
    goal: '저장한 동작을 Mock 로봇에서 단계 순서대로 실행합니다.',
    learning: true,
    go: { label: 'Fleet에서 Machine 열기', href: '/fleet' },
    steps: [
      'Control 탭 → Actions를 엽니다. 저장된 동작이 목록으로 나옵니다.',
      '동작 이름을 누르면 실행 전에 단계 목록과 시작 자세를 미리 볼 수 있습니다.',
      '실행을 누릅니다. 단계가 순서대로 진행되고 관절 게이지(형상이 있으면 3D도)가 움직입니다. 중간에 멈추려면 정지입니다.',
      '속도를 한꺼번에 바꾸려면 "기본 속도 덮어쓰기"에 °/s 값을 넣습니다(비우면 정의한 값).',
    ],
    success: '상태가 "completed · N/N단계"로 끝나고, Logs에 시작과 완료가 기록됩니다.',
    warns: [
      'Machine이 Offline이거나 한계 위반이 있으면 실행되지 않고 이유가 표시됩니다.',
      '실행은 "로봇의 현재 자세"에서 시작합니다. 시뮬레이션(기준 자세 0° 시작)과 시작점이 다르면 첫 단계 시간이 달라질 수 있습니다.',
    ],
  },
  {
    id: 'mjcf', group: '부품과 설정', title: '3. (선택) 로봇 모델 가져오기 — MJCF',
    goal: 'MuJoCo 모델(.xml)을 가져와 관절·좌표계를 한 번에 만들고, STL을 같이 고르면 3D 형상까지 봅니다.',
    learning: true,
    steps: [
      'Configure → Builder 목록 위의 업로드(⬆) 버튼 "MJCF 가져오기"를 누릅니다.',
      'MJCF .xml과 STL 파일들을 함께 선택하거나, "폴더에서 선택"으로 assets 폴더가 든 폴더를 고릅니다.',
      '미리보기에서 부품 수, STL 확인 개수, 변환 경고를 읽습니다. 이름이 겹치면 건너뛰기/교체를 고릅니다.',
      '가져와서 저장을 누릅니다. 설정은 새 버전(source=import)으로 저장됩니다.',
    ],
    success: 'Builder 목록에 관절(servo)과 base가 생기고, 3D Scene에서 형상이 보입니다.',
    tips: [
      '관절(hinge)은 servo, 최상위 body는 base, 이름 있는 site는 sensor/generic으로 변환됩니다. 길이는 m → mm입니다.',
      '관절 각도 범위는 0 기준(servo 0~(hi−lo))으로 옮기고, 원래 범위는 속성에 기록합니다.',
    ],
    warns: [
      '형상(STL)은 설정이 아니라 이 브라우저에만 저장됩니다. 모델 파일은 직접 받은 것만 쓰고, 라이선스를 확인하세요. 이 서비스의 저장소에는 모델 파일이 들어 있지 않습니다.',
      '충돌체·primitive 형상·actuator는 가져오지 않습니다. 물리 엔진(MuJoCo 시뮬레이션)도 아직 없습니다.',
    ],
  },
  {
    id: 'semantics', group: '부품과 설정', title: '4. (선택) 부품 사이의 관계 정의 (Semantics)',
    goal: '"왼쪽 무릎은 왼쪽 다리의 일부", "왼쪽·오른쪽 짝" 같은 의미 관계를 만듭니다.',
    learning: true,
    steps: [
      'Configure 탭 → Semantics 보기를 엽니다.',
      '이름 규칙으로 제안 받기를 누르면 left_/right_, neck/head 같은 이름에서 그룹과 관계를 제안합니다.',
      '제안 목록을 확인하고 필요 없는 항목을 해제한 뒤 "선택한 N개 적용"을 누릅니다.',
      '왼쪽의 하위 시스템 트리와 오른쪽의 관계 목록(예: left_knee part_of left_leg)을 확인하고 Save합니다.',
    ],
    success: '그룹(예: head_group, legs)과 관계 목록이 보입니다. 3D Scene의 World 패널에서 "하위 시스템" 보기로도 볼 수 있습니다.',
    tips: ['의존 관계(depends_on), 좌표계(Frame), 의미 관계(Semantics)는 서로 다른 그래프입니다.'],
  },
  {
    id: 'scene', group: '보기와 제어', title: '6. 3D로 보기 (3D Scene)',
    goal: '부품의 공간 위치와 형상을 3D로 확인하고, Build 모드에서 위치를 옮깁니다.',
    go: { label: 'Fleet에서 Machine 열기', href: '/fleet' },
    steps: [
      'Machine 화면에서 3D Scene 탭을 엽니다. 기본은 Monitor(읽기 전용, 저장된 설정 + 현재 상태)입니다.',
      '마우스 드래그로 시점 회전, 휠로 확대/축소합니다. 전체 보기 버튼으로 모든 부품이 보이게 맞춥니다.',
      '위쪽 체크박스로 격자·축·이름·형상을 켜고 끄고, 투명도 슬라이더로 형상의 불투명도를 바꿉니다.',
      '왼쪽 World 패널의 트리나 3D의 부품을 눌러 선택하면 오른쪽에 좌표(Frame) 상세가 나옵니다.',
      '위치를 바꾸려면 Build 모드로 바꾸고, 부품을 선택해 축 핸들을 끌거나 값을 입력한 뒤 Save합니다.',
    ],
    success: '선택한 부품이 강조되고 좌표가 표시됩니다. Build에서 Save하면 새 버전이 생깁니다.',
    warns: ['부품 위에서 마우스 휠을 쓰면 페이지가 아니라 3D가 확대/축소됩니다.'],
    tips: ['servo는 Control에서 움직이면 Monitor에서 형상이 따라 움직입니다(MJCF로 가져온 관절 한정).'],
  },
  {
    id: 'pose', group: '동작 만들기', title: '9. 3D에서 끌어 자세 만들기',
    goal: '3D 형상을 직접 끌어 원하는 자세를 만들고, 그 자세를 동작의 단계로 저장합니다.',
    learning: true,
    steps: [
      'Configure → Capabilities에서 동작을 고르고 시뮬레이션 영역의 자세 만들기를 켭니다.',
      '3D에서 부품을 눌러 끌면 그 부품을 움직이는 관절이 돌아갑니다. 돌린 관절과 각도가 아래 칩으로 표시됩니다.',
      '이 자세를 새 단계로를 누르면, 직전 단계와 달라진 관절만 새 단계로 저장됩니다.',
      '필요하면 마지막 단계 자세 불러오기, 로봇 현재 자세 불러오기, 자세 초기화를 씁니다.',
      '단계 목록 아래의 "현재 자세를 새 단계로" 버튼은 Control에서 만든 Mock 로봇의 지금 자세를 그대로 단계로 만듭니다.',
    ],
    success: '단계 목록에 "(3D)" 단계가 추가되고, 해당 관절의 목표 각도가 채워집니다.',
    warns: [
      '한 부품은 그 부품을 소유한 관절 하나만 돌립니다. 원하는 관절이 안 돌면 다른 부품(예: 목 쪽)을 끌어 보세요.',
      '하드 한계 밖으로는 돌아가지 않습니다. 운영 한계를 넘으면 칩이 노란색입니다.',
    ],
  },
  {
    id: 'logs', group: '정리', title: '10. 기록 확인과 문제 해결 (Logs)',
    goal: '명령·실행·설정 저장 기록을 확인합니다.',
    steps: [
      'Machine 화면에서 Logs 탭을 엽니다. 실시간(Live)으로 쌓이며 일시정지할 수 있습니다.',
      'DEBUG/INFO/WARN/ERROR 단추와 검색창(정규식 지원), 소스 필터로 좁힙니다.',
      '동작을 실행하면 source가 capability인 줄로 "시작 / 1/3단계 시작 / 완료"가 남습니다.',
      '오른쪽 위의 JSON/CSV 버튼으로 내보낼 수 있습니다.',
    ],
    success: '방금 한 조작에 해당하는 줄이 최신 시각으로 보입니다.',
  },
  {
    id: 'faq', group: '정리', title: '자주 겪는 문제',
    goal: '막혔을 때 먼저 확인할 것들입니다.',
    steps: [
      'Control이 비활성/제어 불가 → Machine이 Offline입니다. 위쪽 Go online (mock)을 누르세요.',
      '변경했는데 Control·3D에 반영 안 됨 → Save 하셨나요? 저장하기 전에는 반영되지 않습니다.',
      '새로고침했더니 로봇 자세가 처음으로 돌아감 → Mock 런타임 상태는 저장되지 않습니다. 설정은 그대로입니다.',
      '3D에 형상이 안 보이고 마커만 보임 → STL을 함께 선택하지 않았거나 다른 브라우저입니다. MJCF 가져오기를 다시 하세요.',
      '동작 실행이 거부됨 → 단계의 목표 각도가 하드 한계를 넘었거나 관절이 없습니다. Capabilities의 오류 메시지를 확인하세요.',
      '자세 만들기에서 원하는 관절이 안 돌아감 → 부품마다 소유 관절이 정해져 있습니다. 다른 부품을 끌어 보세요.',
      '저장하지 않고 이동하려 함 → 경고가 뜹니다. Save 또는 Discard를 고르세요.',
    ],
    success: '여전히 막히면 Logs의 ERROR/WARN 줄이 가장 빠른 단서입니다.',
  },
]

/** 학습 순서(그룹이 이어지도록 정렬). 단계 번호는 제목의 숫자와 같다. */
const ORDER = ['intro', 'fleet', 'configure', 'mjcf', 'semantics', 'control', 'scene', 'capability', 'actions', 'pose', 'logs', 'faq']
export const MANUAL: ManualStep[] = ORDER.map((id) => RAW.find((x) => x.id === id)!)

export const GROUPS: ManualStep['group'][] = ['시작하기', '부품과 설정', '보기와 제어', '동작 만들기', '정리']

/** "5분 따라하기": 로봇 모델 파일 없이 서비스의 핵심 흐름을 한 바퀴 도는 경로(MANUAL의 id). */
export const QUICK_START = ['fleet', 'configure', 'control', 'capability', 'actions']
