import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { EMERGENCY, pickCandidates, pickErs, type Category, type EmsNeed } from '@/lib/demoCalls';
import { safeMobile } from '@/lib/phoneSafety';
import { attach, detach, phoneOpen, relay } from '@/server/testPhone';

// 실제 전화 발신. 브라우저는 번호를 보내지 않는다 — 서버가 demo-contacts.json에서 대상을 고른다.
// 대상마다 voip/call-worker.mjs 프로세스를 띄우고, 진행 상황을 줄 단위 JSON(NDJSON)으로 흘려보낸다.

type Body =
  | { mode: 'hospital'; category?: Category; patient?: string; symptom?: string; location?: string }
  | { mode: 'emergency'; patient?: string; symptom?: string; location?: string }
  // 구급대원용: 응급실 수용 문의
  | {
      mode: 'ems';
      needs?: EmsNeed[];
      patient?: string;
      symptom?: string;
      ktas?: number;
      vitals?: string;
      needText?: string;
      note?: string;
      location?: string;
      etaMin?: number;
      findings?: string;
    };

const g = globalThis as unknown as { __oneCallBusy?: boolean };

// 실제 데모용 번호는 저장소에 두지 않는다. 서버만 .env.local의 DEMO_PHONE_*에서 읽는다.
// 값이 없으면 실제 발신은 거부되고(빈 번호 → 안전장치 2), 테스트 전화기 모드에서만 JSON의 예시 번호를 쓴다.
const PHONE_ENV: Record<string, string> = {
  emergency: 'DEMO_PHONE_119',
  a: 'DEMO_PHONE_A',
  'er-a': 'DEMO_PHONE_A',
  b: 'DEMO_PHONE_B',
  'er-b': 'DEMO_PHONE_B',
};
function dialPhone(id: string, example: string, test: boolean): string {
  const real = PHONE_ENV[id] ? process.env[PHONE_ENV[id]] : undefined;
  if (real) return real;
  return test ? example : '';
}

export async function POST(req: Request) {
  // 테스트 전화기 모드(VOIP_TEST_PHONE=1)가 켜져 있으면 통신사로 절대 걸지 않고 /test-phone 화면으로 건다(요금 없음).
  // 실제 발신 스위치보다 먼저 본다 — 둘 다 켜져 있어도 테스트 전화기가 이긴다.
  const TEST = process.env.VOIP_TEST_PHONE === '1';
  // 안전장치 1: 실제 발신 스위치. 꺼져 있으면 브라우저가 시뮬레이션으로 대신한다.
  if (!TEST && process.env.VOIP_ENABLED !== '1') {
    return Response.json({ error: '실제 발신이 꺼져 있어요.', simulate: true }, { status: 403 });
  }
  // 동시에 한 묶음만(포트·회선 충돌 방지)
  if (g.__oneCallBusy) return Response.json({ error: '이미 다른 발신이 진행 중이에요.' }, { status: 409 });

  const body = (await req.json().catch(() => ({}))) as Body;
  const targets =
    body.mode === 'emergency'
      ? [{ id: 'emergency', name: EMERGENCY.name, area: '', phone: dialPhone('emergency', EMERGENCY.phone, TEST), etaMin: 0 }]
      : body.mode === 'ems'
        ? pickErs(body.needs ?? []).map((e) => ({
            id: e.id,
            name: e.name,
            area: e.area,
            phone: dialPhone(e.id, e.phone, TEST),
            etaMin: e.etaMin,
          })) // 도착 시간은 병원마다 다르다
        : pickCandidates(body.category ?? 'general').map((h) => ({
            id: h.id,
            name: h.name,
            area: h.area,
            phone: dialPhone(h.id, h.phone, TEST),
            etaMin: h.etaMin,
          }));

  // 안전장치 2: 010 휴대폰 번호만. 아닌 대상은 걸지 않고 거부 사유를 알린다.
  const allowed = targets.filter((t) => safeMobile(t.phone));
  const blocked = targets.filter((t) => !safeMobile(t.phone));

  g.__oneCallBusy = true;
  const worker = path.join(process.cwd(), 'voip/call-worker.mjs');
  const enc = new TextEncoder();
  const children: ChildProcess[] = [];
  let closed = false;
  // 화면이 끊기면(탭 닫기·상담 종료·새로고침) 진행 중인 발신을 모두 끝낸다. 작업 프로세스는 SIGTERM에 CANCEL/BYE를 보낸다.
  const stopAll = () => {
    closed = true;
    for (const c of children) if (c.exitCode === null) c.kill('SIGTERM');
  };
  req.signal.addEventListener('abort', stopAll);

  const stream = new ReadableStream({
    cancel: stopAll,
    start(controller) {
      const send = (obj: object) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(JSON.stringify(obj) + '\n'));
        } catch {
          closed = true;
        }
      };
      // 화면이 통화 전에 순서·목록을 먼저 그릴 수 있게 실제로 걸 대상부터 알린다
      send({ type: 'plan', targets: allowed, testPhone: TEST });
      if (TEST && !phoneOpen()) {
        send({
          type: 'notice',
          message: '테스트 전화기 화면(/test-phone)이 열려 있지 않아요. 다른 탭에서 열어 두면 거기로 전화가 와요.',
        });
      }
      for (const t of blocked) {
        send({
          target: t,
          type: 'blocked',
          message: `안전장치: ${t.phone}은 010 휴대폰 번호가 아니라서 걸지 않았어요.`,
        });
      }
      if (allowed.length === 0) {
        g.__oneCallBusy = false;
        send({ type: 'done' });
        controller.close();
        return;
      }
      // 이 SIP 계정은 동시에 한 통만 걸 수 있다 → 한 곳씩 차례로 건다.
      // 받아주는 곳(ok)이 나오면 남은 곳은 걸지 않는다.
      const finishAll = () => {
        g.__oneCallBusy = false;
        send({ type: 'done' });
        if (!closed) controller.close();
        closed = true;
      };
      const callAt = (i: number) => {
        if (closed || i >= allowed.length) return finishAll();
        const t = allowed[i];
        const job = {
          phone: t.phone,
          name: t.name,
          mode: body.mode === 'emergency' || body.mode === 'ems' ? body.mode : 'hospital',
          ktas: 'ktas' in body ? body.ktas : undefined,
          vitals: 'vitals' in body ? body.vitals : undefined,
          needText: 'needText' in body ? body.needText : undefined,
          note: 'note' in body ? body.note : undefined,
          findings: 'findings' in body ? body.findings : undefined,
          patient: body.patient,
          symptom: body.symptom,
          location: body.location,
          etaMin: t.etaMin,
          sipPort: 5061,
          rtpPort: 40000,
          testPhone: TEST,
        };
        const child = spawn(process.execPath, [worker, JSON.stringify(job)], { env: process.env, cwd: process.cwd() });
        children.push(child);
        if (TEST) attach(child, t);
        let accepted = false;
        let buf = '';
        child.stdout.on('data', (d: Buffer) => {
          buf += d.toString();
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              const ev = JSON.parse(line);
              if (ev.type === 'result' && ev.status === 'ok') accepted = true;
              if (TEST) relay(child, ev);
              // 음성은 테스트 전화기에만 보낸다(상담 화면 스트림에는 필요 없고 양이 많다)
              if (ev.type === 'audio' || ev.type === 'audio_clear') continue;
              send({ target: t, ...ev });
            } catch {}
          }
        });
        child.stderr.on('data', (d: Buffer) => console.error(`[call ${t.name}]`, d.toString().trim()));
        child.on('close', () => {
          if (TEST) detach(child);
          const rest = allowed.slice(i + 1);
          if (accepted && rest.length) {
            send({
              type: 'skipped',
              message: `받아주는 곳을 찾아서 나머지(${rest.map((r) => r.name).join(', ')})는 걸지 않았어요.`,
            });
            return finishAll();
          }
          // 다음 발신 전 1초 쉬어 이전 통화 정리(BYE)가 끝나게 한다
          setTimeout(() => callAt(i + 1), 1000);
        });
      };
      callAt(0);
    },
  });

  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}
