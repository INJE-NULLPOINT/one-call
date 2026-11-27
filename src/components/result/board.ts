// 통화 진행판·결과 카드가 쓰는 상태. 실제 발신(/api/calls)과 시뮬레이션이 같은 이벤트를 내므로 한 리듀서로 모은다.
import type { LineIconName } from '@/components/LineIcon';
import type { CallEvent, CallTarget } from '@/lib/realCalls';

export type DetailLine = { text: string; icon?: LineIconName };

// 통화 중 실시간 자막 한 칸. final=false면 아직 말하는 중(같은 칸이 계속 갱신된다).
export type TranscriptEntry = {
  targetId: string;
  targetName: string;
  who: 'ai' | 'callee';
  text: string;
  final: boolean;
};

// live(말하는 중) → 같은 칸 갱신, ai/callee(말 끝남) → 확정. 구급대원 화면도 이 함수를 쓴다.
export function transcriptReduce(list: TranscriptEntry[], e: CallEvent): TranscriptEntry[] {
  const t = e.target;
  if (!t || !e.text) return list;
  const who = e.type === 'live' ? e.who : e.type === 'ai' || e.type === 'callee' ? e.type : undefined;
  if (!who) return list;
  const final = e.type !== 'live';
  const last = list[list.length - 1];
  if (last && !last.final && last.who === who && last.targetId === t.id) {
    return [...list.slice(0, -1), { ...last, text: e.text, final }];
  }
  // 다른 사람이 말하기 시작했는데 앞 칸이 확정되지 않았으면 확정 처리한다
  const closed = last && !last.final ? [...list.slice(0, -1), { ...last, final: true }] : list;
  return [...closed, { targetId: t.id, targetName: t.name, who, text: e.text, final }];
}

export type ResultStatus = 'ok' | 'wait' | 'closed' | 'callback' | 'unknown';

export type BoardResult = CallTarget & {
  status: ResultStatus;
  waitMin?: number;
  note?: string;
  quote?: string;
  at: number; // 답을 받은 시각(ms). "오전 2:07에 받아준다고 답함"에 쓴다
};

export type Board = {
  real: boolean; // 데모 010 번호로 진짜 전화를 거는지(아니면 시뮬레이션)
  testPhone?: boolean; // 통신사 대신 이 PC의 테스트 전화기로 거는지
  targets: CallTarget[];
  current?: CallTarget;
  stage?: 'dialing' | 'ringing' | 'answered' | 'retry';
  results: BoardResult[];
  notices: string[]; // 건너뜀·차단·오류 안내
  lines: DetailLine[]; // '통화 내용 자세히'에 넣는 세부 통화 줄
  transcript: TranscriptEntry[]; // 실시간 통화 자막
  done: boolean;
  stopped: boolean; // 사용자가 상담을 끝내 확인이 중간에 멈춤
};

export const emptyBoard = (real: boolean): Board => ({
  real,
  targets: [],
  results: [],
  notices: [],
  lines: [],
  transcript: [],
  done: false,
  stopped: false,
});

const STATUSES: ResultStatus[] = ['ok', 'wait', 'closed', 'callback', 'unknown'];
const asStatus = (s?: string): ResultStatus => (STATUSES.includes(s as ResultStatus) ? (s as ResultStatus) : 'unknown');

export function boardReduce(b: Board, e: CallEvent, now: number): Board {
  const t = e.target;
  switch (e.type) {
    case 'live':
    case 'ai':
    case 'callee':
      return { ...b, transcript: transcriptReduce(b.transcript, e) };
    case 'plan':
      return { ...b, targets: e.targets ?? b.targets, testPhone: !!e.testPhone };
    case 'dialing':
    case 'ringing':
    case 'answered':
    case 'retry': {
      if (!t) return b;
      // plan 이벤트가 없던 옛 서버도 진행판이 그려지게 처음 보는 곳은 목록에 붙인다
      const targets = b.targets.some((x) => x.id === t.id) ? b.targets : [...b.targets, t];
      return { ...b, targets, current: t, stage: e.type };
    }
    case 'result':
      if (!t) return b;
      return {
        ...b,
        results: [
          ...b.results.filter((r) => r.id !== t.id),
          { ...t, status: asStatus(e.status), waitMin: e.waitMin, note: e.note, quote: e.quote, at: now },
        ],
      };
    case 'ended':
    case 'canceled':
      return t && b.current?.id === t.id ? { ...b, current: undefined, stage: undefined } : b;
    case 'skipped':
    case 'notice':
    case 'blocked':
    case 'error':
      return e.message ? { ...b, notices: [...b.notices, e.message] } : b;
    case 'done':
      return { ...b, done: true, current: undefined, stage: undefined };
    default:
      return b;
  }
}

export const STATUS_LABEL: Record<ResultStatus, string> = {
  ok: '받아줌',
  wait: '대기',
  closed: '마감',
  callback: '확인 후 회신',
  unknown: '확인 못 함',
};

// 받아주는 곳 중 도착이 가장 빠른 곳 → 없으면 대기(도착+대기 합이 짧은 곳) → 없으면 회신 약속한 곳
export function pickBest(results: BoardResult[]): BoardResult | undefined {
  const by = (s: ResultStatus) => results.filter((r) => r.status === s);
  const ok = by('ok').sort((a, b) => a.etaMin - b.etaMin)[0];
  if (ok) return ok;
  const wait = by('wait').sort((a, b) => a.etaMin + (a.waitMin ?? 0) - (b.etaMin + (b.waitMin ?? 0)))[0];
  if (wait) return wait;
  return by('callback').sort((a, b) => a.etaMin - b.etaMin)[0];
}

// "3곳 중 2번째 확인 중 · A 병원 벨 울리는 중 · 1곳 마감"
export function progressText(b: Board): { head: string; detail: string; tally: string } {
  const total = b.targets.length;
  const idx = b.current ? b.targets.findIndex((x) => x.id === b.current?.id) + 1 : 0;
  const head =
    total === 0
      ? '전화할 곳을 고르고 있어요'
      : idx > 0
        ? `${total}곳 중 ${idx}번째 확인 중`
        : `${total}곳 중 ${b.results.length}곳 확인함`;
  const stageText: Record<NonNullable<Board['stage']>, string> = {
    dialing: '전화 거는 중',
    ringing: '벨 울리는 중',
    answered: '통화 중',
    retry: '다시 거는 중',
  };
  const detail = b.current && b.stage ? `${b.current.name} ${stageText[b.stage]}` : '';
  const counts = STATUSES.map((s) => [s, b.results.filter((r) => r.status === s).length] as const).filter(
    ([, n]) => n > 0,
  );
  const tally = counts.map(([s, n]) => `${n}곳 ${STATUS_LABEL[s]}`).join(', ');
  return { head, detail, tally };
}

export const formatTime = (ms: number) =>
  new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' }).format(ms);

export function answerPhrase(r: BoardResult): string {
  const at = formatTime(r.at);
  switch (r.status) {
    case 'ok':
      return `${at}에 받아준다고 답함`;
    case 'wait':
      return `${at}에 ${r.waitMin ? `${r.waitMin}분 정도 ` : ''}기다리면 된다고 답함`;
    case 'callback':
      return `${at}에 확인 후 다시 연락 준다고 답함`;
    case 'closed':
      return `${at}에 지금은 어렵다고 답함`;
    default:
      return `${at}에 확인하지 못함`;
  }
}
