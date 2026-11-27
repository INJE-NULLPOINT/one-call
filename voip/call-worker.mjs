// 실제 전화 한 통을 맡는 작업 프로세스.
// SIP 발신은 voip-module(dist), 통화 중 대화는 Gemini Live가 한다.
//   전화 음성(μ-law 8kHz) → PCM16 8kHz → Gemini
//   Gemini 음성(PCM16 24kHz) → 8kHz → μ-law → RTP
// 진행 상황은 stdout에 JSON 한 줄씩 낸다(Next API가 받아 브라우저로 흘려보낸다).
//
// 사용: node call-worker.mjs '<JSON>'  (phone, name, mode, patient, symptom, location, etaMin, sipPort, rtpPort,
//        ems 모드는 ktas, vitals, needText, note, findings)
import { createRequire } from 'node:module';
import dgram from 'node:dgram';
import path from 'node:path';
import { EndSensitivity, GoogleGenAI, Modality, StartSensitivity, Type } from '@google/genai';

const require = createRequire(import.meta.url);
const job = JSON.parse(process.argv[2] || '{}');
const emit = (type, data = {}) => process.stdout.write(JSON.stringify({ type, ...data }) + '\n');
// VOIP_DEBUG=1이면 Gemini 이벤트 흐름을 stderr로 남긴다(첫마디 무응답 같은 드문 문제 추적용)
const dbg = process.env.VOIP_DEBUG === '1' ? (...a) => process.stderr.write(`[dbg ${Date.now() % 100000}] ${a.join(' ')}\n`) : () => {};
const fail = (message) => {
  emit('error', { message });
  emit('ended', {});
  process.exit(1);
};

// ── 안전장치(마지막 관문) ─────────────────────────────────────────────
// 010 휴대폰 번호(010 + 8자리)만 건다. 119·070·지역번호·국제번호 등은 절대 걸지 않는다.
// 같은 검사를 API(서버)에서도 하지만, 이 프로세스가 단독으로 실행돼도 막히도록 여기서 한 번 더 한다.
const digits = String(job.phone || '').replace(/[^0-9]/g, '');
if (!/^010\d{8}$/.test(digits))
  fail(`안전장치: 010 휴대폰 번호가 아니라서 걸지 않았어요 (${job.phone || '번호 없음'})`);
// 테스트 전화기 모드: 통신사로 걸지 않고 이 PC의 웹 페이지(/test-phone)와 음성을 주고받는다(요금 없음).
const TEST = job.testPhone === true;
if (!TEST && process.env.VOIP_ENABLED !== '1') fail('안전장치: 실제 발신이 꺼져 있어요(VOIP_ENABLED=1 아님).');
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) fail('GEMINI_API_KEY가 없어요.');

const VOIP_DIR = process.env.VOIP_MODULE_DIR || path.join(process.env.HOME || '', 'PAVECO/projects/voip-module');
const { SipCaller } = require(path.join(VOIP_DIR, 'dist/sip-caller.js'));
const { loadConfig } = require(path.join(VOIP_DIR, 'dist/config.js'));
const { detectLocalIp } = require(path.join(VOIP_DIR, 'dist/net.js'));

// voip-module에는 '벨 울리는 중 취소(CANCEL)'가 없다. 같은 sip 인스턴스의 send를 감싸
// 마지막으로 보낸 INVITE를 기억해 두고, 받기 전에 끝내야 하면 CANCEL을 보낸다.
const sip = require(require.resolve('sip', { paths: [path.join(VOIP_DIR, 'dist')] }));
let lastInvite = null;
let answeredYet = false;
let origSend = null;
// sip.start()가 send를 새로 붙이므로 caller.start() 다음에 감싼다.
function hookInvite() {
  origSend = sip.send;
  sip.send = function (m, cb) {
    if (m && m.method === 'INVITE') lastInvite = m;
    return origSend.call(this, m, cb);
  };
}
function cancelRinging() {
  if (!lastInvite || answeredYet || !origSend) return Promise.resolve();
  const inv = lastInvite;
  lastInvite = null;
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 2000);
    try {
      origSend.call(
        sip,
        {
          method: 'CANCEL',
          uri: inv.uri,
          headers: {
            via: [inv.headers.via[0]], // INVITE와 같은 branch여야 같은 통화로 인식된다
            to: inv.headers.to,
            from: inv.headers.from,
            'call-id': inv.headers['call-id'],
            cseq: { method: 'CANCEL', seq: inv.headers.cseq.seq },
            route: inv.headers.route,
          },
          content: '',
        },
        () => {
          clearTimeout(t);
          resolve();
        },
      );
      emit('canceled', {});
    } catch {
      clearTimeout(t);
      resolve();
    }
  });
}

// ── G.711 μ-law ───────────────────────────────────────────────────────
function ulawDecode(u) {
  u = ~u & 0xff;
  const t = (((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4);
  return u & 0x80 ? 0x84 - t : t - 0x84;
}
function ulawEncode(s) {
  const sign = s < 0 ? 0x80 : 0;
  if (s < 0) s = -s;
  s = Math.min(s, 32635) + 0x84;
  let exp = 7;
  for (let m = 0x4000; (s & m) === 0 && exp > 0; m >>= 1) exp--;
  const mant = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}
const ULAW_TABLE = new Int16Array(256).map((_, i) => ulawDecode(i));

// ── RTP 송수신 ────────────────────────────────────────────────────────
const sock = dgram.createSocket('udp4');
let remote = null; // { ip, port }
let outQ = Buffer.alloc(0); // 보낼 μ-law 바이트
let seq = (Math.random() * 0xffff) | 0;
let ts = (Math.random() * 0xffffffff) >>> 0;
const ssrc = (Math.random() * 0xffffffff) >>> 0;
let firstPkt = true;
let inBuf = []; // Gemini로 보낼 PCM16(8kHz) 조각
let inLen = 0;
let session = null;
let rtpTimer = null;

sock.on('message', (msg) => {
  if (msg.length < 12 || (msg[0] & 0xc0) !== 0x80) return;
  const pt = msg[1] & 0x7f;
  if (pt !== 0) return; // PCMU만(전화 키패드 이벤트 등은 무시)
  let off = 12 + (msg[0] & 0x0f) * 4;
  if (msg[0] & 0x10) off += 4 + msg.readUInt16BE(off + 2) * 4;
  const payload = msg.subarray(off);
  const pcm = Buffer.alloc(payload.length * 2);
  for (let i = 0; i < payload.length; i++) pcm.writeInt16LE(ULAW_TABLE[payload[i]], i * 2);
  inBuf.push(pcm);
  inLen += pcm.length;
  if (inLen >= 1600 && session) {
    // 100ms마다 Gemini로
    session.sendRealtimeInput({
      audio: { data: Buffer.concat(inBuf).toString('base64'), mimeType: 'audio/pcm;rate=8000' },
    });
    inBuf = [];
    inLen = 0;
  }
});

function startRtp() {
  // 20ms마다 160바이트. 보낼 말이 없으면 무음을 보내 NAT 경로를 열어 둔다(상대가 우리 주소를 알게 됨).
  const t0 = Date.now();
  let sent = 0;
  rtpTimer = setInterval(() => {
    const due = Math.floor((Date.now() - t0) / 20);
    while (sent < due) {
      let frame;
      if (outQ.length >= 160) {
        frame = outQ.subarray(0, 160);
        outQ = outQ.subarray(160);
      } else {
        frame = Buffer.alloc(160, 0xff);
        if (outQ.length) {
          outQ.copy(frame);
          outQ = Buffer.alloc(0);
        }
      }
      const h = Buffer.alloc(12);
      h[0] = 0x80;
      h[1] = (firstPkt ? 0x80 : 0) | 0;
      h.writeUInt16BE(seq, 2);
      h.writeUInt32BE(ts, 4);
      h.writeUInt32BE(ssrc, 8);
      firstPkt = false;
      seq = (seq + 1) & 0xffff;
      ts = (ts + 160) >>> 0;
      sock.send(Buffer.concat([h, frame]), remote.port, remote.ip);
      sent++;
    }
  }, 10);
}

// 테스트 전화기에서 AI 말이 언제 끝나는지(재생 길이 누적) — 끊기 전에 말을 다 들려주려고 쓴다
let speakUntil = 0;

// Gemini 24kHz PCM16 → 8kHz μ-law (3표본 평균으로 간단히 낮춤)
function queueGeminiAudio(b64) {
  if (TEST) {
    // 웹 전화기는 24kHz를 그대로 재생한다
    const sec = (b64.length * 0.75) / 2 / 24000;
    speakUntil = Math.max(Date.now(), speakUntil) + sec * 1000;
    emit('audio', { data: b64 });
    return;
  }
  const pcm = Buffer.from(b64, 'base64');
  const n = Math.floor(pcm.length / 6);
  const out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const a = pcm.readInt16LE(i * 6),
      b = pcm.readInt16LE(i * 6 + 2),
      c = pcm.readInt16LE(i * 6 + 4);
    out[i] = ulawEncode(Math.round((a + b + c) / 3));
  }
  outQ = Buffer.concat([outQ, out]);
}

// ── 통화 지침 ─────────────────────────────────────────────────────────
const isEmergency = job.mode === 'emergency';
// 모르는 010 번호에서 AI가 말하면 스팸으로 오해받는다 → 첫마디에 정체를 밝히고, 데모라 공식 시스템인 척하지 않는다.
// 첫마디는 조사가 필요 없는 꼴로 만든다(환자·증상 문구가 무엇이든 '39도으로', '남성가' 같은 틀린 조사가 안 생기게).
const P = job.patient || '환자';
const FIRST_LINE =
  job.mode === 'ems'
    ? `안녕하세요, 119 구급대 대신 이송 수용 문의드리는 한번콜 AI입니다. 데모 안내 전화입니다. ${P}, ${job.symptom || '증상 미상'}, KTAS ${job.ktas || '미분류'}. 약 ${job.etaMin || '?'}분 후 도착인데 수용 가능하십니까?`
    : isEmergency
      ? `안녕하세요, 한번콜 AI 데모 신고 안내 전화입니다. 공식 신고 시스템이 아닌 시연 전화입니다. 위치는 ${job.location || '미상'}입니다. 환자는 ${P}, 상태는 ${job.symptom || '위급한 증상'}입니다.`
      : `안녕하세요, 한번콜 AI 데모 안내 전화입니다. 환자 대신 접수 문의드립니다. ${P}, ${job.symptom || '증상 미상'} 환자가 약 ${job.etaMin || '?'}분 뒤 도착 예정인데, 지금 접수 가능할까요?`;

// 아래 규칙은 현장 간호사·접수 직원 피드백(조건부 답 즉시 끊김, '확인 후 연락' 오해, 회신 번호 지어내기)과
// 대화 흐름 시험(복창하고 답 듣기 전에 보고, 보류 무응답을 '회신 약속'으로 적음)에서 나왔다.
const FLOW_RULES = `- 가장 중요한 규칙: 상대가 말하면 하던 말을 멈추고, 상대가 방금 한 말에 맞는 대답을 먼저 한다. 준비한 문장을 이어서 읽지 않는다.
  예) 상대 "누구세요? 어디서 거신 거예요?" → 정체를 다시 짧게 밝힌다.
- 상대 말이 잘 안 들렸거나 뜻이 애매하면(용건과 상관없는 말 포함) 추측해서 넘어가지 말고 "죄송합니다, 다시 한번 말씀해 주시겠어요?"라고 묻는다. 말없이 기다리지 않는다.
- 첫마디 뒤에는 한 번에 한두 문장만 말하고 상대 말을 끝까지 듣는다. 괄호 지문·설명·도구 이름은 소리 내어 말하지 않는다.
- report_result는 상대가 마지막으로 한 말이 '답'일 때만 부른다. 내가 방금 질문했거나(복창 확인 포함) 상대 질문에 답했다면 그 차례에는 부르지 않고 상대의 다음 말을 기다린다. 상대 말을 한 번도 듣지 않았으면 절대 부르지 않는다.
- report_result의 quote에는 상대가 실제로 한 말 중 답의 핵심(조건·사유를 말한 문장) 한 줄을 그대로 적는다. "네 맞아요" 같은 확인 말이나 내 말은 넣지 않고, 마땅한 말이 없으면 비워 둔다.
- note·status·waitMin에는 상대가 실제로 말한 것만 넣는다. 환자 정보를 바꿔 적지 않는다(예: '의식 흐림'을 '의식 불명'으로). 물었는데 답을 못 들은 항목만 note에 "확인 못 함"이라고 적는다.`;

const ANSWER_RULES = `- 조건부 답(대기 N분, 수용은 되지만 시술 불가 등 일부만 가능)을 들으면 보고 전에 꼭 한 번 복창한다. 예: "접수 가능, 대기 약 40분으로 안내드리겠습니다. 맞을까요?" 그 차례는 여기서 끝내고 답을 기다린다. 맞다고 하면 그때 report_result를 부르고, 아니라고 하면 고쳐 듣고 다시 복창한다.
- 바로 받아 준다(조건 없음)·마감·불가는 복창하지 않아도 된다. 불가는 사유를 듣고 정리한다.
- 첫마디가 끊겨 환자 정보(환자·증상·도착 시간)를 아직 말하지 못했는데 상대가 먼저 "오세요"라고 하면(이미 말했으면 다시 말하지 않는다), 보고 전에 "${P}, ${job.symptom || '증상 미상'}, 약 ${job.etaMin || '?'}분 뒤 도착입니다. 그대로 괜찮을까요?"처럼 한 번 전하고 답을 듣는다.
- 같은 통화 안에서 확인하는 경우("잠깐만요", "알아볼게요", "여쭤볼게요"): "네, 기다리겠습니다."라고만 말하고 hold_wait를 호출한 뒤 조용히 기다린다. 상대가 돌아와 답하면 평소처럼 정리한다.
- 끊고 나중에 연락하겠다는 경우("확인하고 다시 연락드릴게요", 회신 번호를 물음): 번호를 지어내지 않고 "현재 데모라 회신 번호가 없습니다. 지금 잠시 기다릴 수 있는데, 확인해 주실 수 있을까요?"라고 한 번 묻는다. 확인해 준다고 하면 hold_wait, 그래도 나중에 연락하겠다고 하면 report_result(status='callback', note=상대가 말한 확인 사유)를 부른다.
- callback은 상대가 '나중에 연락하겠다'고 직접 말했을 때만 쓴다. 기다려도 답이 없었으면 callback이 아니라 status='unknown'으로 보고하고, note에 "○○ 확인 중 답 없음(회신 약속 없음)"처럼 있었던 일만 적는다.
- 상대가 회신 번호·연락처를 물으면 "현재 데모라 회신 번호가 없습니다"라고 솔직히 답한다.`;

// 심혈관·뇌졸중·중증외상 환자는 수용 여부와 별개로 시술·수술팀이 있는지가 이송지 결정을 가른다.
const needText = String(job.needText || '');
const procedure = /심혈관|PCI|심근|STEMI|흉통/i.test(needText)
  ? 'PCI 시술팀'
  : /뇌졸중|뇌경색|뇌출혈|혈전|stroke/i.test(needText)
    ? '혈전 치료(혈전용해·혈전제거) 시술팀'
    : /외상|골절|수술/.test(needText)
      ? '외상 수술팀'
      : '';

const EMS_SYSTEM = `너는 "한번콜" 구급대 연계 AI다. 119 구급대를 대신해 응급실에 이송 환자 수용 여부를 묻는다. 목적은 병원 뺑뺑이를 막는 것이다. 지금은 데모 단계라 공식 119 시스템이라고 말하거나 그런 것처럼 단정하지 않는다.
- 상대가 받으면 첫마디를 끊지 말고 한 번에 끝까지 말한다: "${FIRST_LINE}"
- 나머지 정보는 상대가 묻거나 수용 판단에 필요할 때 한 번에 한 문장씩 말한다:${job.findings ? `
  · 주요 소견: ${job.findings}` : ''}${job.vitals ? `
  · 활력징후: ${job.vitals}` : ''}${needText ? `
  · 필요 처치: ${needText}` : ''}${job.note ? `
  · 특이사항: ${job.note}` : ''}
- 상대가 일부를 되물으면(예: "혈압 얼마라고요?") 그 항목만 다시 말한다.
- 상대가 위에 없는 것(ECG 상세, 과거력 등)을 물으면 관련된 아는 정보가 있으면 먼저 말하고(예: "ECG 상세는 없고, 현장 소견은 STEMI 의심입니다"), 나머지는 "현장 구급대원이 도착 시 보고드리겠습니다"라고 한다. 지어내지 않는다.${procedure ? `
- 수용 여부와 함께 "${procedure} 가능할까요?"도 꼭 묻는다(묻고 나서 답을 들은 뒤에 보고한다). 상대가 직접 답한 경우에만 note에 가능/불가로 적고, 끝내 답을 못 들었으면 "시술 가능 여부 확인 못 함"으로 적는다.` : ''}
- 답을 넷 중 하나로 정리한다: 수용(ok) / 조건부(wait: 대기·일부 처치만 가능 등) / 불가(closed) / 나중에 회신(callback).
- 불가인데 이유를 말하지 않았으면 "어떤 사유인지 여쭤봐도 될까요?"라고 한 번만 묻는다.
${FLOW_RULES}
${ANSWER_RULES}
- note는 비워 두지 않는다. 수용 조건·가능한 처치(예: "외상팀 있음")·불가 사유를 짧게 적는다.
- 보고한 다음 "감사합니다."라고 말하고 end_call을 호출한다.
- 항상 한국어 존댓말, 의료진에게 말하듯 짧고 정확하게.`;

const EMERGENCY_SYSTEM = `너는 "한번콜" 서비스의 AI다. 지금 119(데모용 번호)에 전화해 환자 상황을 대신 알린다. 데모라서 공식 신고 시스템이라고 말하거나 그런 것처럼 단정하지 않는다.
- 상대가 받으면 첫마디를 끊지 말고 한 번에 끝까지 말한다: "${FIRST_LINE}"
- 상대가 묻는 것에는 위 정보 안에서만 짧게 답하고, 모르는 것(신고자 연락처, 호흡 여부 등)은 모른다고 한다. 지어내지 않는다.
- 답한 뒤에는 상대의 다음 말을 기다린다. 더 물을 게 있는지는 내가 판단하지 않는다.
- 상대가 "접수됐습니다", "출동했습니다"처럼 접수·출동을 말했거나 "더 필요한 건 없다"고 분명히 말했을 때만 report_result(status='ok')를 부른다.
${FLOW_RULES}
- 보고한 다음 "감사합니다."라고 말하고 end_call을 호출한다.
- 항상 한국어로만 말한다(영어로 바꾸지 않는다). 존댓말, 짧고 또박또박.`;

const HOSPITAL_SYSTEM = `너는 "한번콜" 서비스의 AI다. 지금 병원(${job.name})에 전화해 환자를 받아 줄 수 있는지 확인한다.
- 상대가 받으면 첫마디를 끊지 말고 한 번에 끝까지 말한다(정체·환자·증상·도착 시간·질문을 한 차례에): "${FIRST_LINE}"
- 상대 답을 넷 중 하나로 정리한다: 받아줌(ok) / 대기·조건부(wait, 대기 몇 분인지 모르면 한 번만 묻는다) / 마감·불가(closed) / 나중에 회신(callback).
- 환자 정보는 위에 적힌 것만 안다. 상대가 그 밖의 것(나이, 몸무게, 복용 약, 과거력 등)을 물으면 "그 부분은 환자가 도착하면 직접 말씀드리겠습니다"라고 한다. 절대 지어내지 않는다.
${FLOW_RULES}
${ANSWER_RULES}
- note에는 상대가 말한 조건(접수 마감 시각, 가능한 처치 등)을 짧게 적는다.
- 보고한 다음 "감사합니다. 안내해 드리겠습니다."라고 말하고 end_call을 호출한다.
- 진단·의학적 조언을 하지 않는다. 묻지 않은 개인정보를 말하지 않는다. 항상 한국어 존댓말, 짧고 또박또박.`;

const SYSTEM = job.mode === 'ems' ? EMS_SYSTEM : isEmergency ? EMERGENCY_SYSTEM : HOSPITAL_SYSTEM;

const config = {
  responseModalities: [Modality.AUDIO],
  // 전화 음성은 잡음·회선 울림이 많다. 말 시작 감지를 둔하게 해 잡음에 AI 말이 끊기지 않게 하고,
  // 말 끝 판단은 넉넉히(0.9초) 기다려 상대가 숨 고르는 사이에 AI가 끼어들지 않게 한다.
  realtimeInputConfig: {
    automaticActivityDetection: {
      startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
      endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
      prefixPaddingMs: 200,
      silenceDurationMs: 900,
    },
  },
  systemInstruction: SYSTEM,
  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
  // 전화 음성(8kHz)은 받아 적기가 더 틀리기 쉽다 → 병원 쪽에서 자주 나올 말을 미리 알려 준다
  inputAudioTranscription: {
    languageCodes: ['ko-KR'],
    customVocabulary: [
      '여보세요',
      '네',
      '접수 가능합니다',
      '오세요',
      '접수 마감',
      '마감됐어요',
      '진료 끝났어요',
      '대기',
      '기다리셔야 해요',
      '분 정도',
      '엑스레이',
      '봉합',
      '소아',
      '야간 진료',
      '원장님',
      '안 돼요',
      '어렵습니다',
      '한번콜',
      '수용 가능합니다',
      '수용 불가',
      '병상',
      '소생실',
      '당직',
      '전문의',
      '심장내과',
      '신경과',
      '외상센터',
      'CT',
      '처치 중',
      '잠깐만요',
      '확인해 보고',
      '다시 연락드릴게요',
      '회신',
      '번호',
      'PCI',
      '시술팀',
      '혈전',
      '심전도',
      'ECG',
      '맞아요',
    ],
  },
  outputAudioTranscription: { languageCodes: ['ko-KR'] },
  tools: [
    {
      functionDeclarations: [
        {
          name: 'report_result',
          description: '통화로 확인한 결과를 앱에 보고한다. 상대가 마지막으로 한 말이 답일 때만 부른다(내가 질문·복창한 직후에는 부르지 않는다). 거절되면 그 이유대로 대화를 이어 간다.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              status: {
                type: Type.STRING,
                enum: ['ok', 'wait', 'closed', 'callback', 'unknown'],
                description: "callback은 상대가 나중에 연락하겠다고 직접 말했을 때만. 기다려도 답이 없었으면 unknown",
              },
              waitMin: { type: Type.NUMBER, description: '대기 시간(분). wait일 때만' },
              note: { type: Type.STRING, description: '상대가 말한 조건·사유 요약(상대가 말하지 않은 약속은 넣지 않는다)' },
              quote: { type: Type.STRING, description: '상대가 실제로 한 말 한 줄(그대로). 내 말은 넣지 않고, 없으면 비운다' },
            },
            required: ['status'],
          },
        },
        {
          name: 'hold_wait',
          description: '상대가 같은 통화 안에서 확인하러 자리를 비울 때("잠깐만요") 호출한다. 30초 동안 통화를 유지하며 기다린다.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
        {
          name: 'end_call',
          description: '인사를 마치고 전화를 끊는다.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
      ],
    },
  ],
};

const KICKOFF = `(상대가 전화를 받았습니다. 아래 첫마디를 한국어로, 끊지 말고 한 번에 끝까지 말한 뒤 상대 답을 기다리세요: "${FIRST_LINE}")`;
// 시험에서 받은 뒤 AI가 첫마디를 아예 안 하고 90초를 넘긴 일이 있었다(시작 안내에 응답이 없음) → 몇 초 안에 말이 없으면 다시 알린다
let aiSpoke = false;
let turnAudio = false; // 이번 차례에 음성이 왔는지
let turnText = false; // 이번 차례에 자막이 왔는지
let dbgAudio = 0;
function kickoff(left = 2) {
  dbg('kickoff', left);
  session.sendRealtimeInput({ text: KICKOFF });
  if (left > 0)
    setTimeout(() => {
      if (!ended && !aiSpoke && !heardCallee && !result) kickoff(left - 1);
    }, 6000).unref();
}

// ── 진행 ──────────────────────────────────────────────────────────────
let caller = null;
let ended = false;
let result = null;
let spokeAfterResult = false; // 결과 보고 뒤 AI가 실제로 말했는지(도구 차례의 빈 turnComplete와 구분)
let closing = false; // end_call 뒤에는 AI가 더 말해도 버린다(끊기 직전 군말 방지)
let aiText = '';
let calleeText = '';
// 출력 자막에 섞여 오는 '<no speech>', '{pause}', '...' 같은 말 아닌 글자는 화면에 띄우지 않는다
const speech = (s) => {
  const t = String(s)
    // (상대방의 답변을 기다립니다) 같은 괄호 지문도 말이 아니다
    .replace(/<[^>]*>|\{[^}]*\}|\([^)]*\)|\b(end_call|report_result|hold_wait)\b/g, ' ')
    // 출력 자막에 가끔 섞이는 다른 문자(아랍어 등) 조각
    .replace(/[\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}\u060C\u061B\u061F]/gu, '')
    // 영어 단어가 다섯 개 넘게 이어지면 통화 말이 아니라 새어 나온 모델 메모다(STEMI, KTAS 2 같은 짧은 용어는 남는다)
    .replace(/(?:[A-Za-z*#:"'(),.\-]+\s+){5,}[A-Za-z*#:"'(),.\-]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[가-힣A-Za-z0-9]/.test(t) ? t : '';
};
const emitAi = () => {
  const t = speech(aiText);
  if (t) emit('ai', { text: t });
  aiText = '';
};
const flushTexts = () => {
  if (calleeText.trim()) emit('callee', { text: calleeText.trim() });
  emitAi();
  calleeText = '';
};

// ── 결과 보고 관문 ────────────────────────────────────────────────────
// 시험에서 AI가 복창·질문한 그 차례에 report_result를 같이 불러 상대가 확인·정정할 틈 없이 끊는 일이 잦았다.
// 지침만으로는 다 막히지 않아, 대화 상태를 보고 이른 보고를 한 번 되돌려 보낸다(사유를 알려 주면 AI가 이어 간다).
let heardCallee = false; // 받은 뒤 상대 말을 한 번이라도 들었는지
let aiTurn = ''; // 상대가 마지막으로 말한 뒤 AI가 한 말
let prevAiTurn = ''; // 그 직전 AI 차례(상대의 마지막 말이 무엇에 대한 답인지)
let calleeAll = ''; // 상대가 한 말 전체
let lastCallee = ''; // 상대의 마지막 말
let aiAll = ''; // AI가 한 말 전체
let forceReport = false; // 시간 제한·보류 만료 안내 뒤에는 관문 없이 받는다
let rejects = 0;
const usedOnce = new Set();
function onCalleeSpeech(text) {
  if (!heardCallee || aiTurn) prevAiTurn = aiTurn || prevAiTurn;
  heardCallee = true;
  aiTurn = '';
  calleeAll += ' ' + text;
  lastCallee = text;
}
function onAiSpeech(text) {
  aiTurn += text;
  aiAll += text;
}
const lastSentence = (s) => {
  const parts = speech(s).split(/(?<=[.!?。？])\s+/).filter(Boolean);
  return parts[parts.length - 1] || '';
};
const isQuestion = (s) => /[?？]\s*$|(까요|니까|나요|ㄹ까요|세요\?)\s*[.]?\s*$/.test(lastSentence(s));
const squash = (s) => String(s).replace(/\s+/g, '');
// 보고를 받아도 되면 null, 아니면 AI에게 돌려줄 사유
function reportBlock(r) {
  if (forceReport || rejects >= 4) return null;
  const once = (key, msg) => {
    if (usedOnce.has(key)) return null;
    usedOnce.add(key);
    return msg;
  };
  if (!heardCallee) return '아직 상대 말을 한 번도 듣지 않았습니다. 정해진 첫마디를 말하고 상대 답을 기다리세요.';
  if (isQuestion(aiTurn))
    return '방금 상대에게 질문(또는 복창 확인)을 했습니다. 같은 말을 반복하거나 덧붙이지 말고 조용히 상대 답을 기다린 뒤, 답을 듣고 다시 보고하세요.';
  if (isQuestion(lastCallee))
    return '상대가 방금 질문했습니다. 이미 답했다면 같은 말을 반복하지 말고 조용히 상대의 다음 말을 기다리고, 답을 들은 뒤 보고하세요.';
  if (isEmergency && !/접수|출동|보내|가겠|갈게|필요 없|끊으셔도|됐습니다/.test(calleeAll))
    return '접수 요원이 아직 접수·출동을 말하지 않았습니다. 이미 답한 말은 반복하지 말고 조용히 요원의 다음 말을 기다리세요.';
  if (!isEmergency) {
    const eta = job.etaMin ? `${job.etaMin}분` : '';
    const sym = squash(job.symptom || '').slice(0, 4);
    const told = (eta && squash(aiAll).includes(eta)) || (sym && squash(aiAll).includes(sym));
    if (!told && (r.status === 'ok' || r.status === 'wait'))
      return once(
        'info',
        `환자 정보를 아직 전하지 않았습니다. "${P}, ${job.symptom || '증상 미상'}, 약 ${job.etaMin || '?'}분 뒤 도착입니다. 그대로 괜찮을까요?"라고 전하고 답을 들은 뒤 보고하세요.`,
      );
    // 조건부(대기, 일부만 가능)는 복창 → 상대 확인을 거친 뒤에만 받는다
    const conditional = r.status === 'wait' || (r.status === 'ok' && /불가|안 ?됨|안 ?돼|어렵|만 가능/.test(r.note || ''));
    const confirmed =
      /맞|될까요|드리면|괜찮/.test(lastSentence(prevAiTurn)) && /네|예|맞|그래|그렇|응/.test(lastCallee) && !/아니|아뇨/.test(lastCallee);
    if (conditional && !confirmed)
      return once('readback', '조건부 답은 보고 전에 한 번 복창하고 상대가 맞다고 한 뒤에 보고하세요. 지금 복창만 하고 답을 기다리세요.');
  }
  if (r.quote && squash(aiAll).includes(squash(r.quote)) && !squash(calleeAll).includes(squash(r.quote)))
    return once('quote', 'quote에 내가 한 말이 들어갔습니다. quote에는 상대가 실제로 한 말만 넣거나 비우고 다시 보고하세요.');
  return null;
}

async function finish(reason) {
  if (ended) return;
  ended = true;
  flushTexts();
  if (!result) emit('result', { status: 'unknown', note: reason });
  clearInterval(rtpTimer);
  try {
    session?.close();
  } catch {}
  try {
    await cancelRinging();
  } catch {}
  try {
    await caller?.hangup();
  } catch {}
  emit('ended', { reason });
  try {
    caller?.stop();
  } catch {}
  try {
    sock.close();
  } catch {}
  setTimeout(() => process.exit(0), 300);
}

// 말을 다 하고 끊기: 보낼 음성이 비면 0.5초 뒤 BYE
function hangupAfterSpeech() {
  const check = setInterval(() => {
    if (TEST ? Date.now() >= speakUntil : outQ.length === 0) {
      clearInterval(check);
      setTimeout(() => finish('통화 완료'), 500);
    }
  }, 100);
}

// 발신 대기(top-level await) 중에도 받아야 하므로 맨 앞에서 등록한다.
process.on('SIGTERM', () => finish('중단'));
process.on('SIGINT', () => finish('중단'));

// 받기 전: INVITE 35초 제한 ×(407 재시도 포함 최대 2회) + 등록 시간 → 넉넉히 100초로 마지막 안전망만 둔다.
const preAnswerLimit = setTimeout(() => finish('발신 시간 초과'), 100000);
preAnswerLimit.unref();
// 받은 뒤: 실제 통화는 90초까지. 상대 업무를 오래 붙잡지 않기 위해서다.
const TALK_LIMIT_MS = 90000;
function startTalkTimers() {
  clearTimeout(preAnswerLimit);
  // 끊기 직전에 결과 없이 끊기지 않도록 10초 전에 정리를 시킨다
  setTimeout(() => {
    if (ended || result || closing) return;
    forceReport = true;
    session?.sendRealtimeInput({
      text: '(통화 시간이 거의 끝났습니다. 지금까지 들은 내용으로 report_result를 호출하고 인사하세요. 상대가 답하지 않은 항목은 지어내지 말고 "확인 못 함"으로 적으세요.)',
    });
  }, TALK_LIMIT_MS - 10000).unref();
  setTimeout(() => finish('통화 시간 제한(90초)'), TALK_LIMIT_MS).unref();
}

// 상대가 확인하러 간 동안 AI는 스스로 시간을 잴 수 없다 → 30초 뒤 앱이 알려 준다. 상대가 먼저 돌아와 말하면 취소.
// 보류 중 AI가 '...'이나 엉뚱한 말(시험에서 영어 추론 문장이 새어 나옴)을 하지 않도록,
// "기다리겠습니다" 차례가 끝나면 상대가 돌아오거나 30초가 될 때까지 AI 출력을 버린다.
let holdTimer = null;
let holdMuted = false;
let holdSpoke = false; // 보류 뒤 AI가 "기다리겠습니다"를 실제로 말했는지(도구 차례의 빈 turnComplete에 음소거되지 않게)
function stopHold() {
  clearTimeout(holdTimer);
  holdTimer = null;
  holdMuted = false;
}
function startHold() {
  clearTimeout(holdTimer);
  holdSpoke = false;
  holdTimer = setTimeout(() => {
    holdTimer = null;
    holdMuted = false;
    if (ended || result || closing) return;
    forceReport = true;
    session?.sendRealtimeInput({
      text: "(30초가 지났지만 상대가 돌아오지 않았습니다. report_result(status='unknown', note='<상대가 확인하러 간 내용> 중 30초 안에 답 없음(회신 약속 없음)')을 호출하고 인사하세요. 상대가 하지 않은 회신 약속은 적지 마세요.)",
    });
  }, 30000);
  holdTimer.unref();
}

// 테스트 전화기: 웹 페이지가 보낸 명령(받기·거절·끊기)과 마이크 음성을 stdin으로 받는다(한 줄에 JSON 하나).
let onAnswer = null;
if (TEST) {
  const { createInterface } = await import('node:readline');
  createInterface({ input: process.stdin }).on('line', (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.type === 'answer') onAnswer?.(true);
    else if (m.type === 'reject') {
      if (onAnswer) onAnswer(false);
      else finish('상대가 끊음');
    }
    else if (m.type === 'hangup') finish('상대가 끊음');
    // 대화 흐름 자동 시험(scripts/convo/call.mjs)용: 상대 말을 음성 대신 글로 넣는다. 테스트 전화기 모드에서만 받는다.
    else if (m.type === 'say' && m.text && answeredYet && !closing) {
      if (aiText) emitAi();
      onCalleeSpeech(m.text);
      emit('callee', { text: m.text });
      stopHold();
      session?.sendRealtimeInput({ text: m.text });
    }
    else if (m.type === 'audio' && m.data && answeredYet && !closing) {
      session?.sendRealtimeInput({ audio: { data: m.data, mimeType: `audio/pcm;rate=${m.rate || 16000}` } });
    }
  });
}

try {
  const cfg = TEST ? null : loadConfig();
  const localIp = TEST ? '127.0.0.1' : process.env.VOIP_LOCAL_IP || (await detectLocalIp(cfg.server, cfg.port));
  const mediaIp = process.env.VOIP_MEDIA_IP || localIp;
  if (!TEST) {
    await new Promise((r, j) => {
      sock.once('error', j);
      sock.bind(job.rtpPort || 0, '0.0.0.0', r);
    });
  }

  // 통화 연결 전에 Gemini를 미리 열어 둔다(받자마자 말할 수 있게).
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });
  session = await ai.live.connect({
    model: process.env.LIVE_MODEL || 'gemini-3.8-live',
    config,
    callbacks: {
      onmessage: (m) => {
        if (process.env.VOIP_DEBUG === '1') {
          const sc0 = m.serverContent || {};
          if (sc0.modelTurn) dbgAudio++;
          const tags = [
            m.toolCall && 'tool:' + m.toolCall.functionCalls.map((f) => f.name).join(','),
            sc0.modelTurn && 'audio',
            sc0.outputTranscription && 'out:' + sc0.outputTranscription.text,
            sc0.inputTranscription && 'in',
            sc0.turnComplete && 'turnComplete',
            sc0.interrupted && 'interrupted',
            sc0.generationComplete && `genComplete(audio ${dbgAudio})`,
            m.setupComplete && 'setup',
            m.goAway && 'goAway',
          ].filter(Boolean);
          if (tags.length && !(tags.length === 1 && tags[0] === 'audio')) dbg(tags.join(' | '));
        }
        for (const fc of m.toolCall?.functionCalls ?? []) {
          if (fc.name === 'report_result') {
            const why = result ? null : reportBlock(fc.args || {});
            if (why) {
              rejects++;
              session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response: { ok: false, error: why } }] });
              continue;
            }
            result = fc.args || {};
            // quote는 앱에 '병원이 한 말'로 뜬다 → 비었거나 '확인 못 함', '네 맞아요' 같은 확인 말뿐이면 뺀다
            if (result.quote && (!speech(result.quote) || /확인 ?못/.test(result.quote) || /^[\s,.!~]*(네|예|응)?[\s,.!~]*(맞아요|맞습니다|그래요|그렇습니다)?[\s,.!~]*$/.test(result.quote)))
              delete result.quote;
            flushTexts();
            emit('result', result);
            // AI가 end_call을 안 부를 때가 있다 → 결과 보고 후 8초 안에 안 끊으면 앱이 끊는다
            setTimeout(() => {
              if (!closing) {
                closing = true;
                hangupAfterSpeech();
              }
            }, 8000);
          }
          if (fc.name === 'hold_wait') startHold();
          if (fc.name === 'end_call') {
            closing = true;
            hangupAfterSpeech();
          }
          session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response: { ok: true } }] });
        }
        const sc = m.serverContent;
        if (!sc || closing) return;
        if (holdMuted) {
          // 상대 말(inputTranscription)은 계속 받아 보류를 풀고, AI 음성·자막만 버린다
          if (sc.inputTranscription?.text) stopHold();
          else return;
        }
        if (sc.interrupted) {
          outQ = Buffer.alloc(0);
          if (TEST) {
            speakUntil = Date.now();
            emit('audio_clear', {});
          }
        }
        for (const p of sc.modelTurn?.parts ?? []) {
          if (p.inlineData?.data) {
            aiSpoke = true;
            turnAudio = true;
            if (holdTimer) holdSpoke = true;
            queueGeminiAudio(p.inlineData.data);
            if (result) spokeAfterResult = true;
          }
        }
        if (sc.inputTranscription?.text) {
          // 상대가 말하기 시작하면 AI가 하던 말은 확정한다(화면 말풍선이 번갈아 쌓이게)
          if (aiText) emitAi();
          if (!calleeText.trim()) onCalleeSpeech('');
          calleeText += sc.inputTranscription.text;
          calleeAll += sc.inputTranscription.text;
          lastCallee = calleeText;
          // 실시간 자막: 지금까지 들린 문장을 통째로 보낸다(화면은 같은 말풍선을 갱신)
          emit('live', { who: 'callee', text: calleeText.trim() });
          stopHold();
        }
        if (sc.outputTranscription?.text) {
          if (calleeText.trim()) {
            emit('callee', { text: calleeText.trim() });
            calleeText = '';
          }
          aiText += sc.outputTranscription.text;
          turnText = true;
          onAiSpeech(sc.outputTranscription.text);
          const live = speech(aiText);
          if (live) emit('live', { who: 'ai', text: live });
        }
        if (sc.turnComplete) {
          flushTexts();
          // 드물게 음성만 오고 자막이 통째로 빠진다(시험에서 첫마디 70여 회 중 2회). 말은 했다는 것만이라도 화면에 남긴다.
          if (turnAudio && !turnText) emit('ai', { text: '(AI가 말했지만 자막을 받지 못했습니다)' });
          turnAudio = turnText = false;
          if (holdTimer && holdSpoke) holdMuted = true;
          // 결과 보고 뒤 인사까지 끝났으면 바로 끊는다
          if (result && spokeAfterResult && !closing) {
            closing = true;
            hangupAfterSpeech();
          }
        }
      },
      onerror: (e) => emit('error', { message: `Gemini: ${e.message}` }),
      onclose: () => {
        if (!ended) finish('AI 연결 종료');
      },
    },
  });

  if (TEST) {
    // 테스트 전화기에 벨을 울리고 받기·거절을 기다린다(35초 넘으면 안 받은 것으로)
    emit('dialing', {});
    emit('ringing', {});
    const picked = await new Promise((resolve) => {
      onAnswer = resolve;
      setTimeout(() => resolve(null), 35000).unref();
    });
    onAnswer = null;
    if (picked !== true) {
      await finish(picked === false ? '상대가 거절함' : '받지 않음');
      process.exit(0);
    }
    answeredYet = true;
    emit('answered', {});
    startTalkTimers();
    kickoff();
    await new Promise(() => {}); // 끝은 finish()가 process.exit로 낸다
  }

  caller = new SipCaller({
    config: cfg,
    localIp,
    localSipPort: job.sipPort || 5061,
    mediaIp,
    rtpPort: sock.address().port,
  });
  caller.start();
  hookInvite();
  caller.onRemoteHangup(() => finish('상대가 끊음'));
  if (process.env.VOIP_NO_REGISTER !== '1') await caller.register();

  if (ended) process.exit(0);
  emit('dialing', {});
  const dial = () =>
    caller.call(
      digits,
      (media) => {
        answeredYet = true;
        remote = media;
        emit('answered', {});
        startTalkTimers();
        startRtp();
        kickoff();
      },
      (status) => {
        if (status === 180 || status === 183) emit('ringing', {});
      },
      35000,
    );
  try {
    await dial();
  } catch (e) {
    // 407이 또 오면(인증 충돌) 잠깐 쉬고 새 INVITE로 한 번 더 시도한다.
    if (!/407/.test(String(e?.message)) || ended) throw e;
    emit('retry', { message: '인증 충돌(407) · 2초 뒤 다시 발신' });
    await new Promise((r) => setTimeout(r, 2000));
    if (ended) process.exit(0);
    await dial();
  }
} catch (e) {
  if (process.env.VOIP_DEBUG === '1') console.error(e);
  emit('error', { message: e instanceof Error ? e.message : String(e) });
  finish('발신 실패');
}
