// 서버(/api/calls)에 실제 발신을 맡기고, 진행 상황을 채팅 줄로 바꾼다.
// 서버가 실제 발신을 꺼 두었으면(403) null을 돌려 → 호출한 쪽이 시뮬레이션으로 대신한다.

export type CallTarget = { id: string; name: string; area: string; phone: string; etaMin: number };

import { STATUS_ICON, type LineIconName } from '@/components/LineIcon';

// 통화 진행 줄을 화면에 쌓는 함수. icon은 lucide 아이콘 이름(이모지 대신).
export type LineFn = (text: string, tag?: string, icon?: LineIconName) => void;

// /api/calls 스트림 한 줄. 진행판·결과 카드가 그대로 쓰도록 가공하지 않고 넘긴다.
export type CallEvent = {
  type: string;
  target?: CallTarget;
  targets?: CallTarget[];
  status?: string;
  waitMin?: number;
  note?: string;
  quote?: string;
  text?: string;
  who?: 'ai' | 'callee';
  testPhone?: boolean; // plan 이벤트: 통신사 대신 이 PC의 테스트 전화기로 거는지 // live(실시간 자막) 이벤트에서 누가 말하는 중인지
  message?: string;
  reason?: string;
};

export type RealResult = {
  name: string;
  area: string;
  phone: string;
  etaMin: number;
  status: string;
  waitMin?: number;
  note?: string;
  quote?: string;
};

const TAG_REAL = '데모 · 실제 발신';
const TAG_TEST = '데모 · 테스트 전화기';
const STATUS: Record<string, string> = {
  ok: '받아줌',
  wait: '대기',
  closed: '마감',
  callback: '확인 후 회신',
  unknown: '확인 못 함',
};

export async function realCalls(
  body: Record<string, unknown>,
  line: LineFn,
  alive: () => boolean,
  opts: { status?: Record<string, string>; intro?: string; onEvent?: (e: CallEvent) => void } = {},
): Promise<RealResult[] | null> {
  const statusText = { ...STATUS, ...opts.status };
  // 꼬리표는 plan 이벤트를 받고 정한다(테스트 전화기인지 실제 발신인지 서버가 알려 준다)
  let TAG = TAG_REAL;
  let res: Response;
  try {
    res = await fetch('/api/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
  if (res.status === 403) return null;
  if (!res.ok || !res.body) {
    const b = await res.json().catch(() => ({}));
    const message = `발신하지 못했어요: ${b.error ?? res.status}`;
    line(message, TAG, 'error');
    // 진행판이 '확인 중'에 멈춰 있지 않게 끝을 알린다
    opts.onEvent?.({ type: 'error', message });
    opts.onEvent?.({ type: 'done' });
    return [];
  }

  const results: RealResult[] = [];
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!alive()) {
      // 상담을 끝냈으면 스트림을 닫는다 → 서버가 진행 중인 발신을 취소한다
      await reader.cancel().catch(() => {});
      break;
    }
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const raw = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (!raw.trim()) continue;
      let e: CallEvent;
      try {
        e = JSON.parse(raw) as CallEvent;
      } catch {
        continue;
      }
      opts.onEvent?.(e);
      const t = e.target;
      const who = t ? `${t.name}(${t.phone})` : '';
      switch (e.type) {
        case 'plan':
          TAG = e.testPhone ? TAG_TEST : TAG_REAL;
          line(
            e.testPhone
              ? '통신사로 걸지 않고 이 PC의 테스트 전화기(/test-phone)로 겁니다. 요금이 나가지 않아요.'
              : (opts.intro ?? '실제 병원·119가 아니라, 데모용으로 등록한 010 휴대폰 번호로 진짜 전화를 겁니다.'),
            TAG,
            'demo',
          );
          if (e.targets?.length)
            line(`${e.targets.length}곳에 차례로 확인해요: ${e.targets.map((x) => x.name).join(', ')}`, TAG, 'plan');
          break;
        case 'notice':
          line(`${e.message}`, TAG, 'error');
          break;
        case 'blocked':
          line(`${e.message}`, TAG, 'blocked');
          break;
        case 'dialing':
          line(`${who} ${TAG === TAG_TEST ? '테스트 전화기로 거는 중…' : '실제 발신 중…'}`, TAG, 'dialing');
          break;
        case 'ringing':
          line(`${t?.name} 벨 울리는 중`, TAG, 'ringing');
          break;
        case 'answered':
          line(`${t?.name} 전화 받음 · AI가 통화 중`, TAG, 'answered');
          break;
        case 'ai':
          line(`AI → ${t?.name}: "${e.text}"`, TAG, 'ai');
          break;
        case 'callee':
          line(`${t?.name}: "${e.text}"`, TAG, 'callee');
          break;
        case 'result':
          if (t) {
            results.push({
              name: t.name,
              area: t.area,
              phone: t.phone,
              etaMin: t.etaMin,
              status: e.status ?? 'unknown',
              waitMin: e.waitMin,
              note: e.note,
              quote: e.quote,
            });
            line(
              `${statusText[e.status ?? 'unknown'] ?? e.status}${e.status === 'wait' && e.waitMin ? ` ${e.waitMin}분` : ''} · ${t.name}${e.note ? ` · ${e.note}` : ''}`,
              TAG,
              STATUS_ICON[e.status ?? 'unknown'] ?? 'unknown',
            );
          }
          break;
        case 'error':
          line(`${t?.name ?? ''} ${e.message}`.trim(), TAG, 'error');
          break;
        case 'skipped':
          line(`${e.message}`, TAG, 'skipped');
          break;
        case 'retry':
          line(`${t?.name} ${e.message}`, TAG, 'retry');
          break;
        case 'canceled':
          line(`${t?.name} 받기 전에 발신 취소(벨 멈춤)`, TAG, 'canceled');
          break;
        case 'ended':
          line(`${t?.name} 통화 종료${e.reason ? ` (${e.reason})` : ''}`, TAG, 'ended');
          break;
      }
    }
  }
  return results;
}
