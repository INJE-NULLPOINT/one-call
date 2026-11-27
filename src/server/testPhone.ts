// 테스트 전화기 중계소. 통화 프로세스(voip/call-worker.mjs, testPhone 모드)와 /test-phone 페이지를 잇는다.
// 개발 서버 한 프로세스 안에서만 쓰므로 globalThis에 둔다(HMR로 모듈이 다시 읽혀도 유지).
import type { ChildProcess } from 'node:child_process';

export type PhoneTarget = { id: string; name: string; area: string; phone: string; etaMin: number };
export type PhoneEvent = { type: string; [k: string]: unknown };
type Listener = (ev: PhoneEvent) => void;

type Hub = {
  child?: ChildProcess;
  target?: PhoneTarget;
  state: 'idle' | 'ringing' | 'talking';
  listeners: Set<Listener>;
};

const g = globalThis as unknown as { __oneCallTestPhone?: Hub };
export const hub: Hub = (g.__oneCallTestPhone ??= { state: 'idle', listeners: new Set() });

export const phoneOpen = () => hub.listeners.size > 0;

export function publish(ev: PhoneEvent) {
  for (const l of hub.listeners) l(ev);
}

export function snapshot(): PhoneEvent {
  return { type: 'state', state: hub.state, target: hub.target };
}

// 새 통화가 테스트 전화기로 걸려 온다
export function attach(child: ChildProcess, target: PhoneTarget) {
  hub.child = child;
  hub.target = target;
  hub.state = 'idle';
}

// 통화 프로세스가 낸 이벤트를 전화기 상태로 옮기고 그대로 전화기 화면에 넘긴다
export function relay(child: ChildProcess, ev: PhoneEvent) {
  if (hub.child !== child) return;
  if (ev.type === 'ringing') hub.state = 'ringing';
  if (ev.type === 'answered') hub.state = 'talking';
  // 전화기 화면의 실시간 자막(transcriptReduce)은 target이 필요하다
  publish({ ...ev, target: hub.target });
}

export function detach(child: ChildProcess) {
  if (hub.child !== child) return;
  hub.child = undefined;
  hub.target = undefined;
  hub.state = 'idle';
  publish({ type: 'state', state: 'idle' });
}

// 전화기 → 통화 프로세스(stdin 한 줄 JSON)
export function toWorker(msg: object): boolean {
  const c = hub.child;
  if (!c || c.exitCode !== null || !c.stdin || c.stdin.destroyed) return false;
  c.stdin.write(JSON.stringify(msg) + '\n');
  return true;
}
