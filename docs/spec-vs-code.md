# 기획서와 코드 비교

- 기준 기획서: `docs/plan-original.md`
- 확인 일자: 2026-11-27
- 방법: 기획서 문장을 항목으로 나누고, 각 항목을 코드에서 직접 열어 확인했다. 상태는 `구현됨` / `일부` / `다르게 구현` / `미구현` 네 가지다.
- 대상 코드: `/home/happy704/PAVECO/projects/one-call` (Next.js 16, 모바일 웹). `.env.local`과 `voip-module/voip.txt`는 열지 않았다.

## 요약

| 상태 | 개수 |
| --- | --- |
| 구현됨 | 12 |
| 일부 | 6 |
| 다르게 구현 | 9 |
| 미구현 | 17 |
| 합계 | 44 |

큰 차이 5가지

| # | 기획서 | 지금 코드 | 근거 |
| --- | --- | --- | --- |
| 1 | AI가 3곳에 동시에 전화 | 한 곳씩 차례로 걸고, 받아주는 곳이 나오면 나머지는 걸지 않는다. SIP 계정이 한 번에 한 통만 되기 때문이다. 시뮬레이션도 같은 순서다 | `src/app/api/calls/route.ts`, `src/lib/demoCalls.ts` |
| 2 | 실제 전화망은 로드맵, 데모는 시뮬레이터 | SIP로 데모용 010 번호에 실제 발신(`VOIP_ENABLED=1`), 요금 없는 테스트 전화기 모드(`VOIP_TEST_PHONE=1`), 브라우저 시뮬레이션 세 경로가 있다. 통화 중 대화는 Gemini Live가 한다 | `voip/call-worker.mjs`, `src/server/testPhone.ts`, `src/lib/realCalls.ts` |
| 3 | LLM은 Claude API | Gemini다. 상담·통화는 `gemini-3.8-live`, 구급대원 음성 정리는 `gemini-3.8-flash` | `src/content/live.ts`, `src/app/api/ems/parse/route.ts` |
| 4 | 공공데이터·카카오맵·카카오모빌리티·Supabase로 후보·도착 시간·공유 캐시 처리 | 모두 없다. 병원 목록과 도착 시간은 `demo-contacts.json` 고정값(일반 2곳, 응급실 2곳)이고, 10분 공유 캐시·안내 인원 집계·결과 지도도 없다 | `src/data/demo-contacts.json`, `src/app/page.tsx`, `src/app/map/page.tsx` |
| 5 | 기획서에 없음 | 구급대원용 응급실 수용 문의(병원 뺑뺑이 방지)가 별도 탭으로 구현되어 있다. 음성 보고를 Gemini가 구조화하고, AI가 응급실에 차례로 수용·시술팀 여부를 묻는다 | `src/components/ems/`, `src/app/api/ems/parse/route.ts`, `voip/call-worker.mjs` |

## 1. 서비스 소개(세 단계 흐름)

| # | 기획서 주장 | 상태 | 지금 코드 | 근거 |
| --- | --- | --- | --- | --- |
| 1 | 증상 유형과 위치만 받으면 시작한다 | 구현됨 | 홈의 [말로 상담 시작]에서 Gemini Live 음성 상담이 아이/어른, 증상, 위치를 하나씩 묻고 요약 확인 뒤 전화 단계로 넘어간다 | `src/app/page.tsx`, `src/components/LiveCall.tsx`, `src/content/live.ts` |
| 2 | 공공데이터로 지금 문 연 진료처를 추린다 | 미구현 | 공공데이터 호출이 없다. 진료시간 정보도 없이 고정 JSON에서 종류(category)로만 고른다 | `src/data/demo-contacts.json`, `src/lib/demoCalls.ts`(`pickCandidates`) |
| 3 | AI가 여러 곳에 동시에 전화한다 | 다르게 구현 | 차례로 한 곳씩 걸고, 받아줌(ok)이 나오면 멈춘다. 다음 발신 전 1초 쉰다 | `src/app/api/calls/route.ts`(`callAt`), `src/lib/demoCalls.ts`(`simulateCalls`) |
| 4 | 받아주는 가까운 병원 한 곳으로 안내한다 | 구현됨 | 받아줌 중 도착이 가장 빠른 곳, 없으면 도착+대기가 가장 짧은 곳, 없으면 회신 약속한 곳을 고른다. AI가 음성으로 안내하고 결과 카드에 전화 걸기·지도 검색 링크를 띄운다 | `src/components/result/board.ts`(`pickBest`), `src/components/result/ResultCard.tsx`, `src/content/live.ts`(6. 결과 안내) |
| 5 | 부산·울산·경남 시·도 경계를 넘는 생활권 그대로 찾는다 | 미구현 | 지역·경계 처리 코드가 없다. 받아 적기용 단어 목록에 부울경 지명이 있을 뿐이다 | `src/content/live.ts`(`VOCABULARY`), `src/data/demo-contacts.json` |
| 6 | 진단은 하지 않는다 | 구현됨 | 상담 지침에서 진단·병명 단정·약·처치 안내를 금지한다. 병원 통화 지침도 진단·의학적 조언을 금지한다. 홈 하단에 고지 문구가 있다 | `src/content/live.ts`, `voip/call-worker.mjs`(`HOSPITAL_SYSTEM`), `src/content/site.ts`(`disclaimer`) |
| 7 | 위험 징후가 있으면 119로 바로 연결한다 | 다르게 구현 | 상담 AI가 위험 징후를 들으면 `connect_119`를 부르고 "화면 위쪽 빨간 119 버튼"을 누르라고 안내한다. 119에 직접 연결하지 않는다. 실제 발신이 켜져 있으면 데모용 010 번호(가상 119)에 AI가 신고 안내 전화를 건다 | `src/content/live.ts`(2. 위험 징후, `connect_119`), `src/components/LiveCall.tsx`(`handleToolCalls`, `tel:119`), `voip/call-worker.mjs`(`EMERGENCY_SYSTEM`) |

## 2. 기능 1 — AI 대리 전화

| # | 기획서 주장 | 상태 | 지금 코드 | 근거 |
| --- | --- | --- | --- | --- |
| 8 | 지금 진료 시간인 후보 3곳을 고른다 | 일부 | 종류가 맞는 곳을 도착 시간 순으로 최대 3곳 고른다. 진료시간 확인은 없고, 데모 데이터에는 일반 진료처가 2곳뿐이다 | `src/lib/demoCalls.ts`(`pickCandidates`), `src/data/demo-contacts.json` |
| 9 | 각 후보의 도착 예정 시각을 계산한다 | 미구현 | 계산하지 않는다. JSON의 `etaMin` 고정값(18분, 24분)을 그대로 통화 문구와 결과에 쓴다 | `src/data/demo-contacts.json` |
| 10 | 첫마디에 AI 안내 전화임을 밝힌다 | 구현됨 | 병원 통화 첫마디: "안녕하세요, 한번콜 AI 데모 안내 전화입니다. 환자 대신 접수 문의드립니다…" 공식 시스템인 척하지 않는다 | `voip/call-worker.mjs`(`FIRST_LINE`), `src/lib/demoCalls.ts`(시뮬레이션 문구) |
| 11 | "○세 환자, 발열, 약 25분 뒤 도착인데 접수 가능한가요?"만 묻는다 | 구현됨 | 환자(아이/어른, 나이를 말했으면 나이)·증상·도착 분을 한 문장으로 묻는다. 그 밖의 환자 정보는 지어내지 않고 "도착하면 직접 말씀드리겠다"고 답한다 | `voip/call-worker.mjs`(`FIRST_LINE`, `HOSPITAL_SYSTEM`), `src/content/live.ts`(`call_hospitals` 인자) |
| 12 | 통화 내용을 화면에 자막으로 보여 준다 | 구현됨 | 통화 중 AI와 병원 쪽 말을 실시간 자막으로 보여 준다(말하는 중인 칸은 계속 갱신). 진행판에 "3곳 중 2번째 확인 중" 같은 상태가 함께 뜬다 | `src/components/result/LiveTranscript.tsx`, `src/components/result/board.ts`(`transcriptReduce`), `src/components/result/CallProgress.tsx` |
| 13 | 결과는 받아줌 / 대기 ○분 / 마감 세 가지로만 보여 준다 | 다르게 구현 | 다섯 가지다: 받아줌(ok), 대기(wait), 마감(closed), 확인 후 회신(callback), 확인 못 함(unknown). 이모지 대신 lucide 아이콘을 쓴다 | `src/components/result/board.ts`(`ResultStatus`), `voip/call-worker.mjs`(`report_result`), `src/components/LineIcon.tsx` |
| 14 | 확인한 결과를 10분간 다른 시민과 공유한다 | 미구현 | 저장소·캐시가 없다. 홈의 "방금 확인된 곳"은 흐리게 처리된 예시 화면이다 | `src/app/page.tsx`, `src/content/site.ts`(`HOME.recent`) |
| 15 | 같은 곳에는 10분에 한 번만 전화한다 | 미구현 | 호출 제한 코드가 없다. 서버는 동시에 한 묶음만 발신하도록 막을 뿐이다 | `src/app/api/calls/route.ts`(`__oneCallBusy`) |
| 16 | 안내 인원을 세고, 일정 인원 이상이면 재확인하며 "○분 전 확인 · 이후 ○명 안내됨"을 표시한다 | 미구현 | 집계·재확인이 없다. 홈 예시에 "○분 전 확인" 글자만 있다 | `src/app/page.tsx` |

## 3. 기능 2 — 결과 지도와 상황 필터

| # | 기획서 주장 | 상태 | 지금 코드 | 근거 |
| --- | --- | --- | --- | --- |
| 17 | 경계 없는 결과 지도에 받아주는 곳만 띄운다 | 미구현 | `/map`은 "준비 중" 화면이고 탭에도 없다. 결과 카드의 지도 버튼은 카카오맵 웹 검색 링크(`map.kakao.com/link/search`)를 여는 것뿐이다 | `src/app/map/page.tsx`, `src/content/site.ts`(`PENDING`, `TABS`), `src/components/result/ResultCard.tsx`(`mapUrl`) |
| 18 | 강서구에서 찾으면 김해·사하·진해 후보를 함께 비교한다 | 미구현 | 데모 데이터는 강서구 명지동, 사하구 하단동 두 곳뿐이고 위치에 따라 후보가 바뀌지 않는다 | `src/data/demo-contacts.json` |
| 19 | 소아 필터: 달빛어린이병원 | 일부 | 홈 [소아] → `/find?type=child` → 상담 AI가 아이인지 다시 묻지 않고 `category=child`로 찾는다. 실제 달빛어린이병원 데이터는 없다 | `src/app/page.tsx`, `src/app/find/page.tsx`, `src/content/live.ts`(`SITUATION`) |
| 20 | 공단 야간 경증 외상 필터, 봉합·엑스레이 가능 여부는 통화로 확인 | 일부 | 홈 [야간 외상] → `category=injury`. 병원 통화 지침에 봉합·엑스레이를 따로 묻는 문장은 없고, 상대가 말한 가능한 처치를 note에 적는다 | `src/content/site.ts`(`filters`), `src/content/live.ts`, `voip/call-worker.mjs`(`HOSPITAL_SYSTEM`) |
| 21 | 심야약국 필터 | 일부 | 홈 [심야약국] → `category=pharmacy`. 상담 AI가 증상 대신 "어떤 약이 필요하세요?"를 묻는다. 약국 데이터는 없고 데모 병원이 약국 종류도 겸한다 | `src/content/live.ts`, `src/data/demo-contacts.json` |
| 22 | 위험 징후를 고르면 검색 대신 119 연결 버튼만 뜬다 | 다르게 구현 | 홈의 위험 징후 카드는 사용자 요청으로 지웠다. 상담 화면 상단에 119 전화 버튼이 늘 있고, 상담 AI가 위험 징후(의식 저하, 호흡곤란, 가슴 통증, 지혈 안 되는 상처, 절단 의심, 경련, 마비, 심한 알레르기)를 들으면 질문을 멈추고 그 버튼을 누르라고 안내한다 | `src/app/page.tsx`, `src/components/LiveCall.tsx`, `src/content/live.ts`(2. 위험 징후) |

## 4. 기능 3 — 보호자(자녀) 연동

| # | 기획서 주장 | 상태 | 지금 코드 | 근거 |
| --- | --- | --- | --- | --- |
| 23 | 멀리 사는 자녀가 부모님 주소 기준으로 대신 확인한다 | 일부 | 전용 화면은 없다(`/guardian` 준비 중, 홈 카드에 "준비 중" 표시). 상담 지침에 "보호자가 다른 곳에 계신 가족 대신 찾는 경우면 GPS를 쓰지 않고 환자가 있는 곳을 묻는다"가 있어 말로는 가능하다 | `src/app/guardian/page.tsx`, `src/content/site.ts`(`HOME.guardian`), `src/content/live.ts`(3. 위치) |
| 24 | 확정된 곳을 부모님께 AI 음성 안내와 큰 글씨 카드("기사님께 보여 주세요")로 전달한다 | 미구현 | 관련 코드 없음 | - |
| 25 | 부모님은 설치·로그인 없이 문자 링크 하나만 연다 | 미구현 | 문자 발송·공유 링크가 없다. 결과 카드의 공유 버튼은 기기 공유 기능(`navigator.share`)으로 결과 문구를 보낼 뿐이다 | `src/components/result/ResultCard.tsx`(`share`) |

## 5. 기술 스택

| # | 기획서 주장 | 상태 | 지금 코드 | 근거 |
| --- | --- | --- | --- | --- |
| 26 | Next.js (React, TypeScript) | 구현됨 | Next.js 16.4.6, React 19.3.0, TypeScript 5. App Router, `cacheComponents` 사용 | `package.json`, `next.config.ts` |
| 27 | Tailwind CSS | 다르게 구현 | CSS Modules(`*.module.css`)와 `globals.css`. inje-map 디자인을 따르라는 지시 때문이다. 글꼴은 Pretendard, LINE Seed KR | `src/app/page.module.css`, `src/components/*.module.css`, `src/app/layout.tsx`, `public/fonts/` |
| 28 | Kakao Maps JavaScript API와 부울경 경계선 GeoJSON | 미구현 | 지도 SDK·GeoJSON 없음. 카카오맵 웹 검색 링크만 있다 | `src/components/result/ResultCard.tsx` |
| 29 | Web Speech API (브라우저 음성 안내) | 일부 | 구급대원 화면의 입력 복창에만 `speechSynthesis`를 쓴다. 일반 상담 음성은 Gemini Live가 낸다 | `src/components/ems/EmsAgent.tsx`(`speak`) |
| 30 | 모바일 웹 | 구현됨 | 모바일 우선 레이아웃, `viewport-fit=cover`, 하단 탭바(홈 / 병원 찾기 / 구급대원용) | `src/app/layout.tsx`, `src/components/TabBar.tsx`, `src/content/site.ts`(`TABS`) |
| 31 | PWA | 미구현 | manifest·서비스 워커 없음 | `public/`, `src/app/` |
| 32 | Next.js API Routes (Node.js) | 구현됨 | `/api/live/token`, `/api/calls`, `/api/ems/parse`, `/api/geo/reverse`, `/api/test-phone/*` | `src/app/api/` |
| 33 | Supabase (PostgreSQL): 10분 공유 캐시, 보호자 공유 링크 | 미구현 | DB 연동 없음(`package.json`에 의존성 없음) | `package.json` |
| 34 | 공공데이터 JSON 스냅샷 (API 장애 시 자동 대체) | 다르게 구현 | 공공데이터가 아닌 데모 전용 고정 JSON이 유일한 데이터다. 번호는 실제 병원이 아니라 데모용 010 번호다 | `src/data/demo-contacts.json` |
| 35 | LLM (Claude API) | 다르게 구현 | Google Gemini(`@google/genai`). 상담·통화 `gemini-3.8-live`, 구급대원 음성 구조화 `gemini-3.8-flash`. 브라우저에는 서버가 발급한 단기 토큰만 준다 | `package.json`, `src/content/live.ts`, `src/app/api/live/token/route.ts`, `src/app/api/ems/parse/route.ts` |
| 36 | 상황별 통화 스크립트를 만든다 | 구현됨 | 병원 접수 문의, 응급실 수용 문의, 119 신고 안내 세 가지 통화 지침과 첫마디가 있다. 응급실 문의는 필요 처치에 따라 PCI·혈전 치료·외상 수술팀 가능 여부를 함께 묻는다 | `voip/call-worker.mjs`(`HOSPITAL_SYSTEM`, `EMS_SYSTEM`, `EMERGENCY_SYSTEM`) |
| 37 | 통화 내용을 결과 데이터(수용 여부, 대기 시간, 접수 마감 시각)로 정리한다 | 구현됨 | AI가 `report_result`(status, waitMin, note, quote)를 부른다. 접수 마감 시각 같은 조건은 note에, 상대가 실제로 한 말은 quote에 남긴다. 조건부 답은 복창해 확인한다 | `voip/call-worker.mjs` |
| 38 | TTS로 대리 전화 시뮬레이션 (데모) | 다르게 구현 | 시뮬레이션은 음성 없이 자막만 글자 단위로 흘린다. 음성 통화는 실제 발신·테스트 전화기에서 Gemini Live 음성으로 한다 | `src/lib/demoCalls.ts`(`speak`), `voip/call-worker.mjs` |
| 39 | STT로 병원 응답 인식 (확장) | 구현됨 | 별도 STT가 아니라 Gemini Live의 입력 음성 인식으로 병원 쪽 말을 실시간으로 알아듣고 자막으로 보낸다. 전화 음성(μ-law 8kHz)을 PCM으로 바꿔 넣는다 | `voip/call-worker.mjs` |
| 40 | 국립중앙의료원 병·의원 찾기 Open API | 미구현 | 호출 없음 | - |
| 41 | 국립중앙의료원 응급의료기관 Open API | 미구현 | 호출 없음. 응급실 목록도 고정 JSON(`ers`)이다 | `src/data/demo-contacts.json` |
| 42 | 건강보험심사평가원 병원·약국 정보 | 미구현 | 호출 없음 | - |
| 43 | 카카오모빌리티 길찾기 API (도착 예정 시각) | 미구현 | 호출 없음 | - |
| 44 | 실제 전화망 연동은 로드맵, 데모는 발신만 시뮬레이터 | 다르게 구현 | 세 경로가 있다. ① 실제 발신: `voip-module`의 SIP로 SK브로드밴드 회선에서 데모용 010 번호에 건다(한 번에 한 통, 차례로). ② 테스트 전화기: 통신사 대신 `/test-phone` 화면으로 걸어 요금이 없다. ③ 시뮬레이션: 발신이 꺼져 있으면(403) 브라우저가 대신한다. 우선순위는 테스트 전화기 > 실제 발신 > 시뮬레이션 | `src/app/api/calls/route.ts`, `voip/call-worker.mjs`, `src/server/testPhone.ts`, `src/lib/realCalls.ts`, `src/lib/demoCalls.ts` |

참고: 팀원 역할, 데모·저장소 링크는 코드 항목이 아니라 표에서 뺐다. 개발 서버는 `https://dev-one-call.paveuniverse.com`(PIN 잠금)이고, GitHub 저장소는 아직 없다(git 미초기화).

## 6. 기획서에 없는 기능

| 기능 | 내용 | 근거 |
| --- | --- | --- |
| 구급대원용 응급실 수용 문의 | 별도 탭. 연령·성별·주증상·KTAS·필요 처치·활력징후·의식(AVPU)·심전도·발병 시각·혈당을 버튼으로 입력한다. 주증상과 KTAS가 있어야 발신된다. 필요 처치를 모두 할 수 있는 응급실을 도착 순으로 골라 차례로 묻고, 수용하는 곳이 나오면 멈춘다. 결과를 수용 / 조건부·회신 대기 / 불가·확인 못 함으로 나누어 보여 준다. 목적은 병원 뺑뺑이 방지다 | `src/components/ems/EmsAgent.tsx`, `src/components/ems/form.ts`, `src/components/ems/CallBoard.tsx`, `src/lib/demoCalls.ts`(`pickErs`, `simulateEms`) |
| 구급대원 음성 보고 구조화 | 구급대원이 말한 보고(WAV)를 `gemini-3.8-flash`가 JSON으로 정리해 입력 칸을 채운다. 들리지 않은 값은 추측하지 않는다. 채운 내용을 브라우저 음성으로 복창한다(끌 수 있음) | `src/app/api/ems/parse/route.ts`, `src/components/ems/useRecorder.ts`, `src/components/ems/EmsAgent.tsx` |
| 이송 인계 문구 복사 | 환자 요약, 위치, 문의한 응급실과 시각·결과를 한 덩어리 글로 만들어 복사한다 | `src/components/ems/EmsAgent.tsx`(`handoff`, `copyText`) |
| 실시간 통화 자막 | 병원과 AI가 나누는 말을 통화 중에 바로 보여 준다. 일반 상담, 구급대원 화면, 테스트 전화기가 같은 코드를 쓴다 | `src/components/result/LiveTranscript.tsx`, `src/components/result/board.ts` |
| 진행판과 결과 카드 | 진행판: "3곳 중 2번째 확인 중 · A 병원 벨 울리는 중 · 1곳 마감". 결과 카드: 고른 곳, "오전 2:07에 받아준다고 답함" 같은 답한 시각, 전화 걸기, 지도 검색, 공유, 통화 내용 자세히. 실제 병원으로 오해하지 않게 "데모 · 가상 번호 / 실제 발신 / 테스트 전화기" 표시를 늘 단다 | `src/components/result/CallProgress.tsx`, `src/components/result/ResultCard.tsx`, `src/components/result/CallDetails.tsx` |
| 테스트 전화기 | PC 브라우저를 병원 전화기로 쓰는 화면. 벨소리, 받기·끊기, 음소거, 실시간 자막이 있어 요금 없이 AI 통화를 시험한다 | `src/app/test-phone/page.tsx`, `src/components/phone/TestPhone.tsx`, `src/server/testPhone.ts`, `src/app/api/test-phone/` |
| 위치 자동 확인 | 브라우저 GPS로 좌표를 잡고 OpenStreetMap Nominatim으로 동·도로명 주소로 바꾼다. 상담 AI가 "지금 ○○동 ○○로 근처로 나오는데, 맞으세요?"라고 확인한다. 진행 상황은 쉬운 말로 화면에 뜬다 | `src/lib/geo.ts`, `src/app/api/geo/reverse/route.ts`, `src/content/live.ts` |
| 010 번호 안전장치 | 010 + 8자리 번호만 건다(119·112·070·지역번호·국제번호 차단). 서버와 통화 프로세스 두 곳에서 검사하고, 실제 발신은 `VOIP_ENABLED=1`일 때만 된다. 브라우저는 번호를 보내지 않고 서버가 대상을 고른다 | `src/lib/phoneSafety.ts`, `voip/call-worker.mjs`, `src/app/api/calls/route.ts` |
| 통화 안정 장치 | 상담을 끝내면 진행 중인 발신을 취소한다(벨 울리는 중이면 CANCEL). 발신 100초, 통화 90초 제한, "잠깐만요"에는 최대 30초 기다린다. 회신 번호는 지어내지 않는다 | `voip/call-worker.mjs`, `src/app/api/calls/route.ts` |
| 대화 시험 도구 | 환자·병원 직원 역할을 AI가 연기해 상담 AI와 통화 AI의 대화 흐름을 자동으로 시험한다. 통화 시험은 테스트 전화기 모드로만 돈다 | `scripts/convo/intake.mjs`, `scripts/convo/call.mjs`, `scripts/convo/common.mjs` |

## 7. 그 밖에 확인한 점

| 항목 | 내용 | 근거 |
| --- | --- | --- |
| README | `create-next-app` 기본 문서 그대로다 | `README.md` |
| 준비 중 문구 | `PENDING['/ems']`("구급대원용 화면은 준비 중")가 남아 있지만 `/ems`는 구현되어 이 문구가 쓰이지 않는다 | `src/content/site.ts`, `src/app/ems/page.tsx` |
| 홈 안내 단계 | 홈의 "한번콜은 이렇게 일해요"는 이미 "AI가 차례로 전화"로 적혀 있어 코드와 맞다 | `src/content/site.ts`(`HOME.steps`) |
| 상담 화면 도구 설명 | `live.ts`의 주석은 "실제 전화는 걸지 않는다"고 적혀 있으나, 실제 발신이 켜져 있으면 `/api/calls`로 실제 발신한다 | `src/content/live.ts`, `src/components/LiveCall.tsx` |
