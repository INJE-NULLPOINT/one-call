<p align="center">
  <img src="docs/images/readme-banner.png" alt="한번콜 — 2026 동남권 이노베이션 해커톤 ICT INNOHACK 최우수상" width="100%">
</p>

<h1 align="center">한번콜 (one-call)</h1>

<p align="center">
  <b>아플 때 한 번만 누르세요.</b><br>
  AI가 부산·울산·경남 야간·휴일 진료처에 대신 전화해 <b>"도착했을 때 받아주는 곳"</b>으로 안내합니다.
</p>

<p align="center">
  <img alt="최우수상" src="https://img.shields.io/badge/2026_ICT_INNOHACK-%EC%B5%9C%EC%9A%B0%EC%88%98%EC%83%81-e0a100?style=flat-square">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Gemini Live" src="https://img.shields.io/badge/Gemini-Live-2f6bff?style=flat-square&logo=googlegemini&logoColor=white">
  <img alt="SIP" src="https://img.shields.io/badge/VoIP-SIP-12875a?style=flat-square">
</p>

---

## 수상

**2026 동남권 이노베이션 해커톤 ICT INNOHACK — 최우수상**
트랙 1: 지역과 사람을 연결하는 서비스

## 한눈에 보기

밤이나 휴일에 아프면 지도 앱에는 "진료 중"으로 나오는데, 막상 가 보면 접수가 끝나 있습니다. 여러 곳에 직접 전화를 돌리다 지치면 결국 응급실로 갑니다.

한번콜은 **증상과 위치를 말로 듣고, AI가 진료처에 직접 전화해 지금 받아주는지 확인**한 뒤 가장 빨리 진료받을 수 있는 한 곳을 알려 줍니다. 같은 기술로 구급대원이 응급실마다 돌리던 **수용 문의 전화도 AI가 대신**합니다.

<p align="center">
  <img src="docs/images/readme-flow.png" alt="한번콜 동작 흐름: 음성 상담 → 후보 추리기 → AI가 전화 → 받아주는 곳 안내" width="100%">
</p>

> 진단은 하지 않습니다. 위험 징후(의식 저하, 호흡곤란, 가슴 통증 등)가 들리면 AI가 질문을 멈추고 119로 안내합니다.

## 왜 필요한가

**"진료 중"과 "받아줌"은 다릅니다.** 진료 중인 병원 목록은 있지만, 지금 접수가 되는지는 전화해 봐야 압니다. 서울시도 야간·휴일 진료기관을 "방문 전 반드시 전화로 확인"하라고 안내합니다.

**동남권에서는 이 문제가 더 아픕니다.**

| 동남권의 현실 | 의미 |
| --- | --- |
| 부산 고령자 혼자 사는 가구 **13.5%**, 특·광역시 중 최고 (2025 인구주택총조사) | 밤에 대신 전화해 줄 사람이 곁에 없습니다 |
| 소아전문응급의료센터가 동남권엔 **양산 1곳**, 수도권엔 9곳 (전국 14곳) | 열 같은 경증은 달빛어린이병원으로 먼저 나눠야 합니다 |
| 부산 강서구는 2026년 6월 구 내 유일한 응급실이 문을 닫아 **응급실 0곳** | 생활권은 김해·진해·사하로 이어지는데 행정은 셋으로 나뉩니다 |
| 경남 18개 시·군 중 **14곳**이 응급의료 취약지 | 헛걸음 한 번의 거리가 깁니다 |

**응급실은 이미 한계입니다.** 2025년 10월 부산에서 중증 고교생이 병원에 14차례 수용을 거절당한 끝에 숨졌습니다. 한번콜은 갈 곳을 못 찾아 응급실로 향하던 경증 환자를 받아주는 동네 진료처로 먼저 나눠 보내는 <b>"앞 단계 필터"</b>가 되어, 응급실이 중증에 집중하도록 돕습니다.

**실제로 물어봤습니다.** 「한번콜 30초 설문」 응답 33명(부울경 27명) 중 일반인 29명의 <b>86%</b>가 "이런 서비스가 있으면 좋겠다", <b>79%</b>가 "쓸 의향이 있다"고 답했습니다. 최근 1년 사이 야간·휴일 진료처를 찾아본 사람은 17명 중 15명(88%)이 쓸 의향을 보였습니다.

## 화면

<p align="center">
  <img src="docs/images/readme-screens.png" alt="한번콜 화면: 홈, 병원 찾기, 구급대원용, 수용 결과" width="100%">
</p>

<sub>스크린샷의 병원 이름과 결과는 데모용 예시입니다.</sub>

## 주요 기능

### 1. AI 대리 전화 (시민용)

- 홈의 **[말로 상담 시작]** → AI가 음성으로 아이/어른, 증상, 위치를 묻고 요약을 확인합니다.
- 위치는 휴대폰 GPS로 잡아 주소로 바꾸고, "지금 ○○동 ○○로 근처로 나오는데, 맞으세요?"라고 확인합니다.
- AI가 첫마디에 AI 안내 전화임을 밝히고, **도착 예정 시점 기준**으로 접수 가능 여부를 묻습니다. 통화 내용은 **실시간 자막**으로 보입니다.
- 결과는 받아줌 / 대기 ○분 / 마감 / 확인 후 회신 / 확인 못 함으로 정리하고, 가장 빨리 진료받을 수 있는 한 곳을 **결과 카드**(전화 걸기, 지도 검색, 공유)와 음성으로 안내합니다.
- 상황 필터: 소아(달빛어린이병원), 야간 외상(봉합·엑스레이), 심야약국.
- 멀리 사는 가족 대신 찾기: "부모님 대신 찾는다"고 말하면 GPS 대신 환자가 있는 곳을 물어 찾습니다.

### 2. 구급대원용 수용 병원 찾기

- 구급대원이 말로 보고하면 AI가 연령·성별·주증상·KTAS·활력징후·의식 수준(AVPU)·심전도·발병 시각·혈당 칸을 채우고 복창합니다.
- 필요한 처치가 되는 응급실에 AI가 "119 구급대 이송 수용 문의"를 하고, 흉통·뇌졸중·중증 외상이면 PCI·혈전 치료·외상 수술팀 가능 여부도 묻습니다.
- 결과를 수용 / 조건부·회신 대기 / 불가로 나누고, 이송 인계 문구를 한 번에 복사합니다.

### 3. 안전장치

- **010 휴대폰 번호 외에는 걸리지 않습니다.** 서버 API와 통화 프로세스 두 곳에서 따로 막습니다. 119·070·지역번호로는 발신하지 않습니다.
- 전화번호는 서버만 알고, 브라우저로 보내지 않습니다.
- 데모에서는 실제 병원 대신 **데모용 번호**로 겁니다. 통화 기록에는 항상 "데모" 꼬리표가 붙습니다.
- **테스트 전화기 모드:** 통신사로 걸지 않고 PC 화면(`/test-phone`)이 병원 전화기가 됩니다. 요금이 없습니다.
- **시뮬레이션 모드:** 회선 없이 브라우저 안에서 통화 흐름을 재현합니다.

## 시스템 구조

<p align="center">
  <img src="docs/images/readme-arch.png" alt="한번콜 시스템 구조" width="100%">
</p>

| 영역 | 사용 기술 |
| --- | --- |
| 프론트엔드 | Next.js 16 (App Router), React 19, TypeScript, CSS Modules, lucide-react, AudioWorklet(마이크 스트리밍), Geolocation, Web Speech API |
| 백엔드 | Next.js API Routes — 음성 상담 토큰, 통화 진행 스트리밍(NDJSON), 구급대원 음성 정리, 주소 변환 |
| 전화 | Node.js 통화 작업 프로세스(`voip/call-worker.mjs`)가 SIP로 발신, 전화 음성(μ-law 8kHz) ↔ AI 음성 변환 |
| AI | Google Gemini — 상담·통화는 Gemini Live(`gemini-3.8-live`), 구급대원 보고 정리는 `gemini-3.8-flash` |
| 위치 | OpenStreetMap Nominatim (좌표 → 주소) |

## 지금 상태와 로드맵

| 지금 데모에서 됨 | 예정 |
| --- | --- |
| 음성 상담, 위험 징후 시 119 안내 | 공공데이터(국립중앙의료원·심평원)로 "지금 문 연 곳" 고르기 — 지금은 데모용 고정 목록 |
| GPS → 주소 변환과 음성 확인 | 후보 전체에 동시 전화 — 지금은 회선이 하나라 한 곳씩 차례로, 받아주면 멈춤 |
| 데모용 번호로 실제 AI 발신 | 카카오모빌리티로 도착 예정 시각 계산 — 지금은 고정값 |
| 실시간 자막, 진행판, 결과 카드 | 부울경 경계 없는 결과 지도 |
| 구급대원용 탭 | 확인 결과 10분 공유, 같은 병원에는 10분에 1통(사용자 1만 명이어도 병원당 시간당 최대 6통) |
| 테스트 전화기, 시뮬레이션, 대화 자동 시험 도구 | 보호자에게 음성 안내·큰 글씨 카드·문자 링크 보내기 |

## 실행 방법

Node.js 20 이상이 필요합니다.

```bash
npm install
cp .env.example .env.local   # GEMINI_API_KEY를 채운다
npm run dev                  # http://127.0.0.1:4300
```

| 환경 변수 | 설명 |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API 키 (필수) |
| `VOIP_TEST_PHONE` | `1`이면 통신사 대신 `/test-phone` 화면으로 겁니다(요금 없음). 실제 발신보다 우선합니다 |
| `VOIP_ENABLED` | `1`이면 SIP로 실제 발신합니다. 켜져 있어도 010 번호만 걸립니다. 둘 다 `0`이면 시뮬레이션 |
| `DEMO_PHONE_119` · `DEMO_PHONE_A` · `DEMO_PHONE_B` | 실제 발신할 데모용 010 번호. 저장소에는 예시 번호(010-0000-xxxx)만 있고, 비어 있으면 실제 발신은 거부됩니다 |
| `VOIP_MODULE_DIR` | (선택) SIP 발신 모듈 위치. 모듈과 SIP 계정 정보는 이 저장소에 없습니다 |

> API 키, SIP 계정, 실제 데모용 전화번호는 `.env.local`과 별도 모듈에만 두고 커밋하지 않습니다(`.gitignore`의 `.env*`).

**테스트 전화기로 해 보기:** `VOIP_TEST_PHONE=1`로 서버를 띄우고, 한 창에 `/test-phone`을 열어 둔 채 다른 창(휴대폰 화면 크기)에서 상담을 시작합니다. AI가 걸면 테스트 전화기에서 벨이 울리고, 받아서 병원 직원 역할을 하면 됩니다.

**대화 자동 시험** (AI가 환자·병원 직원 역할을 연기, 실제 발신 없음):

```bash
node scripts/convo/intake.mjs <시나리오.json>   # 상담 AI 흐름
node scripts/convo/call.mjs <시나리오.json>     # 병원·응급실 통화 흐름
```

## 폴더 구조

```
src/
  app/              화면(홈, 병원 찾기, 구급대원용 ems, 테스트 전화기)과 API
    api/calls/      AI 발신 시작·진행 스트리밍
    api/ems/parse/  구급대원 음성 보고 → 구조화
    api/geo/        좌표 → 주소
    api/live/       Gemini Live 토큰
  components/       LiveCall(음성 상담), result(자막·결과 카드), ems, phone(테스트 전화기)
  content/          live.ts(상담 AI 지침), site.ts(화면 문구)
  data/             demo-contacts.json(데모용 병원·응급실 목록)
  lib/              phoneSafety.ts(010 외 발신 차단), demoCalls.ts(시뮬레이션), geo.ts
voip/call-worker.mjs  실제 전화 한 통을 맡는 작업 프로세스(SIP + Gemini Live)
scripts/convo/        대화 흐름 자동 시험 도구
```

## 팀원

최우준 · 성수인 · 강은진 · 이도원 · 김동우

## 저작권

Copyright © 2026 NULLPOINT. All rights reserved.

이 프로젝트의 저작권은 **NULLPOINT**가 소유합니다. 저작권자의 사전 서면 허락 없이 이 저장소의 코드, 문서, 이미지 등 전부 또는 일부를 **배포, 복제, 수정하는 것을 금지**합니다.

단, 프로젝트에 포함된 오픈소스 구성 요소(LINE Seed KR 글꼴 등)와 외부 라이브러리는 각자의 라이선스를 따릅니다. 전문은 [LICENSE](LICENSE)에 있습니다.
