// 상담 AI(일반 사용자 탭) 대화 흐름 시험. 앱과 같은 지침·도구(src/content/live.ts)를 쓰고, 환자 역할은 AI가 연기한다.
// 사용: node scripts/convo/intake.mjs <시나리오.json>   → 대화 기록 JSON을 stdout에 출력
// 시나리오: { id, persona, location?: string(GPS 결과 문장) | null, situation?: 'child'|'injury'|'pharmacy',
//            toolResults?: { call_hospitals?: object[], connect_119?: object }, maxTurns?: number }
import fs from 'node:fs';
import { GoogleGenAI, Modality } from '@google/genai';
import { LIVE_CONFIG, LIVE_MODEL, liveKickoff } from '../../src/content/live.ts';
import { apiKey, roleReply, wait } from './common.mjs';

const sc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const log = []; // { who: 'ai'|'user'|'tool'|'note', text }
const toolCalls = [];
let current = '';
let turnResolve = null;
let toolHappened = false;

const DEFAULT_RESULTS = [
  { name: 'A 병원', area: '부산 강서구 명지동', phone: '010-0000-0001', etaMin: 18, status: 'ok', quote: '네, 오세요. 접수는 11시까지 받아요.' },
];

const ai = new GoogleGenAI({ apiKey: apiKey(), httpOptions: { apiVersion: 'v1beta' } });
const session = await ai.live.connect({
  model: LIVE_MODEL,
  config: { ...LIVE_CONFIG, responseModalities: [Modality.AUDIO] },
  callbacks: {
    onmessage: (m) => {
      for (const fc of m.toolCall?.functionCalls ?? []) {
        toolHappened = true;
        toolCalls.push({ name: fc.name, args: fc.args });
        log.push({ who: 'tool', text: `${fc.name}(${JSON.stringify(fc.args)})` });
        // 앱(LiveCall.tsx)이 실제로 돌려주는 모양을 흉내 낸다
        const response =
          fc.name === 'call_hospitals'
            ? { demo: true, done: true, instruction: '전화 확인이 모두 끝났다. 정해진 결과 안내 문장만 말하고 끝낸다.', results: sc.toolResults?.call_hospitals ?? DEFAULT_RESULTS }
            : fc.name === 'connect_119'
              ? (sc.toolResults?.connect_119 ?? { demo: true, connected: false, userAction: '화면 위쪽 빨간 119 버튼을 직접 눌러 전화해야 함' })
              : { error: 'unknown tool' };
        setTimeout(() => session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response }] }), 1200);
      }
      const sc2 = m.serverContent;
      if (sc2?.outputTranscription?.text) current += sc2.outputTranscription.text;
      if (sc2?.turnComplete && current.trim()) {
        log.push({ who: 'ai', text: current.trim() });
        current = '';
        const r = turnResolve;
        turnResolve = null;
        r?.();
      }
    },
    onerror: (e) => log.push({ who: 'note', text: `오류: ${e.message}` }),
    onclose: () => {},
  },
});

const nextAiTurn = (ms = 30000) =>
  new Promise((resolve) => {
    turnResolve = resolve;
    setTimeout(() => {
      if (turnResolve === resolve) {
        turnResolve = null;
        log.push({ who: 'note', text: '(AI가 30초 동안 답하지 않음)' });
        resolve();
      }
    }, ms);
  });

const location = sc.location === null ? 'GPS 위치를 잡지 못했습니다(위치 권한이 거부됐어요). 위치는 음성으로 물어보세요.' : (sc.location ?? 'GPS 위치: 부산광역시 강서구 명지동 명지국제1로 25 근처(오차 약 25m).');
session.sendRealtimeInput({ text: liveKickoff(location, sc.situation) });
await nextAiTurn();

const maxTurns = sc.maxTurns ?? 12;
let afterTool = 0;
for (let i = 0; i < maxTurns; i++) {
  const history = log.filter((l) => l.who === 'ai' || l.who === 'user').map((l) => ({ who: l.who === 'user' ? 'me' : 'other', text: l.text }));
  const r = await roleReply(sc.persona, history, '상담 AI');
  if (r.silent) {
    log.push({ who: 'note', text: '(사용자 침묵)' });
    await wait(8000);
    continue;
  }
  if (r.text) {
    log.push({ who: 'user', text: r.text });
    session.sendRealtimeInput({ text: r.text });
    await nextAiTurn();
    // 도구 호출 뒤에는 결과 안내 차례가 한 번 더 올 수 있다
    if (toolHappened) await nextAiTurn(8000).catch(() => {});
  }
  if (r.hangup) break;
  if (toolHappened && ++afterTool >= 2) break;
}
session.close();
await wait(300);
process.stdout.write(JSON.stringify({ id: sc.id, kind: 'intake', toolCalls, log }, null, 1) + '\n');
process.exit(0);
