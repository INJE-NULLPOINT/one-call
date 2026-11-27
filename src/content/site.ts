// 화면 문구는 모두 여기서 고친다.
// [예시] 표시가 붙은 항목은 실제 데이터가 붙기 전의 자리표시다(병원 이름·결과·시간 등).

export const APP = {
  name: '한번콜',
  description:
    '아플 때 한 번만 누르세요. AI가 부울경 야간·휴일 진료처에 대신 전화해 도착했을 때 받아주는 곳으로 안내합니다.',
  region: '부울경',
};

export type IconName =
  | 'home'
  | 'map'
  | 'users'
  | 'menu'
  | 'phone'
  | 'chevron'
  | 'pin'
  | 'child'
  | 'bandage'
  | 'pill'
  | 'alert'
  | 'search'
  | 'message'
  | 'user'
  | 'ambulance'
  | 'mic';

export type Tab = { href: string; label: string; icon: IconName };

export const TABS: Tab[] = [
  { href: '/', label: '홈', icon: 'home' },
  { href: '/find', label: '병원 찾기', icon: 'search' },
  { href: '/ems', label: '구급대원용', icon: 'ambulance' },
];

export type Status = 'ok' | 'wait' | 'closed';

export const STATUS_LABEL: Record<Status, string> = {
  ok: '받아줌',
  wait: '대기',
  closed: '마감',
};

export const HOME = {
  headline: '아플 때\n한 번만 누르세요',
  sub: 'AI가 문 연 진료처에 대신 전화해 도착했을 때 받아주는 곳으로 안내해요.',

  // 분류를 몰라도 바로 시작할 수 있는 첫 화면의 큰 단추
  start: {
    label: '말로 상담 시작',
    hint: '어디가 아픈지 말만 하세요',
    href: '/find',
  },

  filters: [
    { key: 'child', label: '소아', desc: '달빛어린이병원', icon: 'child' },
    { key: 'injury', label: '야간 외상', desc: '봉합·엑스레이', icon: 'bandage' },
    { key: 'pharmacy', label: '심야약국', desc: '진료 후 약 받기', icon: 'pill' },
  ] satisfies { key: string; label: string; desc: string; icon: IconName }[],

  // [예시] 최근 10분 안에 다른 시민의 요청으로 확인된 결과(공유 캐시)
  recent: {
    title: '방금 확인된 곳',
    sample: '예시 화면',
    note: '서비스가 열리면 다른 분들이 10분 안에 확인한 결과가 여기 보여요(지금은 예시)',
    items: [
      { name: '예시 소아청소년과의원', area: '경남 김해시', eta: 18, status: 'ok', checked: 3 },
      { name: '예시 365의원', area: '부산 사하구', eta: 24, status: 'wait', wait: 20, checked: 6 },
      { name: '예시 정형외과의원', area: '경남 창원시 진해구', eta: 27, status: 'closed', checked: 8 },
    ] satisfies { name: string; area: string; eta: number; status: Status; wait?: number; checked: number }[],
  },

  guardian: {
    title: '부모님 대신 찾아 드려요',
    desc: '부모님 주소로 찾고, 결과는 문자 링크와 음성 안내로 보내요. 부모님은 앱 설치가 필요 없어요.',
    href: '/guardian',
    badge: '준비 중',
  },

  // 홈 소개: 숫자는 기획서에서 출처를 다시 확인한 것만 쓴다(docs/team-page.md 숫자 검증 기록)
  why: {
    title: '왜 한번콜인가요',
    lead: '지도 앱의 "진료 중"과 실제로 "받아줌"은 달라요. 가 보면 접수가 끝나 있기도 해요. 그래서 한번콜이 먼저 전화로 확인해요.',
    stats: [
      { value: '13.5%', label: '부산 고령자 혼자 사는 가구', note: '특·광역시 중 최고' },
      { value: '1곳', label: '동남권 소아전문응급센터', note: '수도권은 9곳' },
      { value: '0곳', label: '부산 강서구 응급실', note: '2026년 6월부터' },
    ],
    source: '2025 인구주택총조사 등 보도 자료 기준',
  },
  ems: {
    title: '구급대원이신가요?',
    desc: '환자 정보를 말하면 AI가 응급실에 수용 여부를 대신 물어요.',
    href: '/ems',
  },
  steps: [
    { title: '문 연 곳 추리기', desc: '지금 진료 중인 곳을 골라요' },
    { title: 'AI가 차례로 전화', desc: '"○분 뒤 도착하는데 접수 되나요?"를 물어요' },
    { title: '받아주는 곳 안내', desc: '받아준다고 답한 한 곳으로 길을 안내해요' },
  ],

  disclaimer: '한번콜은 진단을 하지 않아요. 진료처 연결만 돕습니다. AI 전화는 첫마디에 AI 안내 전화임을 밝혀요.',
};

// 아직 안 만든 화면의 안내 문구
export const PENDING: Record<string, { title: string; desc: string }> = {
  '/map': { title: '지도', desc: '부울경 경계 없는 결과 지도는 준비 중이에요.' },
  '/guardian': { title: '보호자', desc: '부모님 대신 찾기 화면은 준비 중이에요.' },
  '/more': { title: '더보기', desc: '더보기 화면은 준비 중이에요.' },
  '/ems': { title: '구급대원용', desc: '구급대원용 화면은 준비 중이에요.' },
};
