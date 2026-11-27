// 데모 통화 시뮬레이터. 실제 전화는 걸지 않는다.
// 연락처는 src/data/demo-contacts.json(임시 가상 010 번호)에서 읽는다.
import contacts from '@/data/demo-contacts.json';
import type { LineIconName } from '@/components/LineIcon';
import type { CallEvent, CallTarget } from './realCalls';

type OnLine = (text: string, icon?: LineIconName) => void;

export type Category = 'child' | 'injury' | 'general' | 'pharmacy';
export type CallStatus = 'ok' | 'wait' | 'closed';

type Hospital = (typeof contacts.hospitals)[number];

export type CallResult = {
  name: string;
  area: string;
  phone: string;
  etaMin: number;
  status: CallStatus;
  waitMin?: number;
  reply: string;
  note?: string;
  quote?: string; // 상대가 실제로 한 말 한 줄(시뮬레이션은 reply와 같다)
};

export const EMERGENCY = contacts.emergency;

const STATUS_TEXT: Record<CallStatus, string> = { ok: '받아줌', wait: '대기', closed: '마감' };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 실제 통화처럼 말이 실시간으로 나오는 모습을 흉내 낸다(live 이벤트로 조금씩, 끝나면 확정 이벤트).
async function speak(
  target: CallTarget,
  who: 'ai' | 'callee',
  text: string,
  onEvent: ((e: CallEvent) => void) | undefined,
  alive: () => boolean,
) {
  const step = Math.max(2, Math.ceil(text.length / 18));
  for (let i = step; i < text.length; i += step) {
    if (!alive()) return;
    onEvent?.({ type: 'live', target, who, text: text.slice(0, i) });
    await sleep(90);
  }
  if (alive()) onEvent?.({ type: who, target, text });
}

const toTarget = (h: { id: string; name: string; area: string; phone: string; etaMin: number }): CallTarget => ({
  id: h.id,
  name: h.name,
  area: h.area,
  phone: h.phone,
  etaMin: h.etaMin,
});

// 상황에 맞는 곳을 도착 시간 순으로 최대 3곳 고른다.
export function pickCandidates(category: Category): Hospital[] {
  const list = contacts.hospitals.filter((h) => h.category.includes(category));
  const pool = list.length ? list : contacts.hospitals.filter((h) => h.category.includes('general'));
  return [...pool].sort((a, b) => a.etaMin - b.etaMin).slice(0, 3);
}

// 실제 발신과 같은 순서로: 한 곳씩 차례로 걸고, 받아주는 곳이 나오면 멈춘다. alive()가 false면 중단.
// onEvent에는 /api/calls 스트림과 같은 모양의 이벤트를 내서 진행판이 두 경로를 똑같이 그린다.
export async function simulateCalls(
  args: { category: Category; patient: string; symptom: string },
  onLine: OnLine,
  alive: () => boolean,
  onEvent?: (e: CallEvent) => void,
): Promise<CallResult[]> {
  const targets = pickCandidates(args.category);
  onLine('데모 모드: 실제 병원이 아니라 임시 가상 010 번호로 거는 시뮬레이션이에요.', 'demo');
  onEvent?.({ type: 'plan', targets: targets.map(toTarget) });
  const results: CallResult[] = [];
  for (const [i, h] of targets.entries()) {
    const target = toTarget(h);
    onLine(`${h.name}(${h.area}) → 가상 번호 ${h.phone} 발신 중…`, 'dialing');
    onEvent?.({ type: 'dialing', target });
    await sleep(1200);
    if (!alive()) break;
    onEvent?.({ type: 'answered', target });
    const ask = `AI 안내 전화입니다. ${args.patient}, ${args.symptom}, 약 ${h.etaMin}분 뒤 도착인데 접수 가능한가요?`;
    await speak(target, 'ai', ask, onEvent, alive);
    onLine(`AI → ${h.name}: "${ask}"`, 'ai');
    await sleep(600);
    if (!alive()) break;
    const r = h.demoResult as { status: CallStatus; waitMin?: number; reply: string };
    await speak(target, 'callee', r.reply, onEvent, alive);
    onLine(`${h.name}: "${r.reply}"`, 'callee');
    onLine(
      `${STATUS_TEXT[r.status]}${r.status === 'wait' ? ` ${r.waitMin}분` : ''} · ${h.name} · 도착 약 ${h.etaMin}분 (가상 번호 ${h.phone})`,
      r.status,
    );
    onEvent?.({ type: 'result', target, status: r.status, waitMin: r.waitMin, quote: r.reply });
    onEvent?.({ type: 'ended', target });
    results.push({ ...target, ...r, quote: r.reply });
    if (r.status === 'ok') {
      const rest = targets.slice(i + 1);
      if (rest.length) {
        const message = `받아주는 곳을 찾아서 나머지(${rest.map((x) => x.name).join(', ')})는 걸지 않았어요.`;
        onLine(message, 'skipped');
        onEvent?.({ type: 'skipped', message });
      }
      break;
    }
  }
  if (alive()) onEvent?.({ type: 'done' });
  return results;
}

// ── 구급대원용: 응급실 수용 문의 ──────────────────────────────────────
export type EmsNeed = 'cardio' | 'stroke' | 'trauma' | 'pediatric' | 'obstetric' | 'general';
type Er = (typeof contacts.ers)[number];

// 필요한 처치를 모두 할 수 있는 곳을 도착 시간 순으로. 없으면 일부라도 되는 곳.
export function pickErs(needs: EmsNeed[]): Er[] {
  const want = needs.length ? needs : ['general'];
  const full = contacts.ers.filter((e) => want.every((n) => e.capabilities.includes(n)));
  const pool = full.length ? full : contacts.ers.filter((e) => want.some((n) => e.capabilities.includes(n)));
  return [...(pool.length ? pool : contacts.ers)].sort((a, b) => a.etaMin - b.etaMin);
}

const EMS_STATUS: Record<CallStatus, string> = { ok: '수용', wait: '조건부', closed: '불가' };

// 실제 발신이 꺼졌을 때: 한 곳씩 차례로, 수용하는 곳이 나오면 멈춘다(실제 발신과 같은 순서).
export async function simulateEms(
  args: { needs: EmsNeed[]; summary: string },
  onLine: OnLine,
  alive: () => boolean,
  onEvent?: (e: CallEvent) => void,
): Promise<CallResult[]> {
  const targets = pickErs(args.needs);
  onLine('데모 모드: 실제 응급실이 아니라 임시 가상 010 번호로 거는 시뮬레이션이에요.', 'demo');
  onEvent?.({ type: 'plan', targets: targets.map(toTarget) });
  const results: CallResult[] = [];
  for (const [i, e] of targets.entries()) {
    const target = toTarget(e);
    onLine(`${e.name}(${e.area}) → 가상 번호 ${e.phone} 발신 중…`, 'dialing');
    onEvent?.({ type: 'dialing', target });
    await sleep(1200);
    if (!alive()) break;
    onEvent?.({ type: 'answered', target });
    const ask = `119 구급대 이송 수용 문의드립니다. ${args.summary}, 약 ${e.etaMin}분 후 도착 예정인데 수용 가능하십니까?`;
    await speak(target, 'ai', ask, onEvent, alive);
    onLine(`AI → ${e.name}: "${ask}"`, 'ai');
    await sleep(800);
    if (!alive()) break;
    const r = e.demoResult as { status: CallStatus; reply: string; note: string };
    await speak(target, 'callee', r.reply, onEvent, alive);
    onLine(`${e.name}: "${r.reply}"`, 'callee');
    onLine(`${EMS_STATUS[r.status]} · ${e.name} · ${r.note}`, r.status);
    onEvent?.({ type: 'result', target, status: r.status, note: r.note, quote: r.reply });
    onEvent?.({ type: 'ended', target });
    results.push({ ...target, status: r.status, reply: r.reply, note: r.note, quote: r.reply });
    if (r.status === 'ok') {
      const rest = targets.slice(i + 1);
      if (rest.length) {
        const message = `수용 병원을 찾아서 나머지(${rest.map((x) => x.name).join(', ')})는 걸지 않았어요.`;
        onLine(message, 'skipped');
        onEvent?.({ type: 'skipped', message });
      }
      break;
    }
  }
  if (alive()) onEvent?.({ type: 'done' });
  return results;
}
