// 병원·응급실에 거는 AI 통화(voip/call-worker.mjs) 대화 흐름 시험. 테스트 전화기 모드로 띄워 통신사로는 걸지 않는다.
// 병원 직원 역할은 AI가 연기하고, 말은 음성 대신 글(say 명령)로 넣는다.
// 사용: node scripts/convo/call.mjs <시나리오.json>
// 시나리오: { id, persona, job: { mode:'hospital'|'ems'|'emergency', name, patient, symptom, ktas?, findings?, vitals?, needText?, note?, etaMin, location? } }
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { apiKey, roleReply, ROOT, wait } from './common.mjs';

const sc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const job = { ...sc.job, phone: '010-0000-0000', testPhone: true };
const child = spawn(process.execPath, [path.join(ROOT, 'voip/call-worker.mjs'), JSON.stringify(job)], {
  cwd: ROOT,
  env: { ...process.env, GEMINI_API_KEY: apiKey(), VOIP_ENABLED: '0' }, // 실제 발신 스위치는 끈다(테스트 모드는 통신사로 가지 않음)
});
const log = [];
let result = null;
let ended = null;
let replyTimer = null;
let busy = false;
let hungUp = false;

const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');

async function reply() {
  if (busy || hungUp || ended) return;
  busy = true;
  const history = log.filter((l) => l.who === 'ai' || l.who === 'callee').map((l) => ({ who: l.who === 'callee' ? 'me' : 'other', text: l.text }));
  const r = await roleReply(sc.persona, history, '전화 건 AI').catch((e) => ({ text: '', silent: true, err: e.message }));
  busy = false;
  if (ended) return;
  if (r.silent) {
    log.push({ who: 'note', text: '(상대 침묵)' });
    return;
  }
  if (r.text) send({ type: 'say', text: r.text });
  if (r.hangup) {
    hungUp = true;
    await wait(1500);
    send({ type: 'hangup' });
  }
}

let buf = '';
child.stdout.on('data', (d) => {
  buf += d.toString();
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl);
    buf = buf.slice(nl + 1);
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === 'ringing') send({ type: 'answer' });
    if (e.type === 'ai' && e.text) {
      log.push({ who: 'ai', text: e.text });
      // AI 말이 여러 조각으로 올 수 있어 1.5초 조용해지면 대답한다
      clearTimeout(replyTimer);
      replyTimer = setTimeout(reply, 1500);
    }
    if (e.type === 'callee' && e.text) log.push({ who: 'callee', text: e.text });
    if (e.type === 'result') {
      result = e;
      log.push({ who: 'note', text: `결과 보고: ${JSON.stringify({ status: e.status, waitMin: e.waitMin, note: e.note, quote: e.quote })}` });
    }
    if (e.type === 'error') log.push({ who: 'note', text: `오류: ${e.message}` });
    if (e.type === 'ended') ended = e.reason;
  }
});
child.stderr.on('data', (d) => log.push({ who: 'note', text: `stderr: ${d.toString().slice(0, 200)}` }));
await new Promise((r) => child.on('close', r));
process.stdout.write(JSON.stringify({ id: sc.id, kind: 'call', mode: job.mode, result, ended, log }, null, 1) + '\n');
