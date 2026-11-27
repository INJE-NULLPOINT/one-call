// 대화 흐름 자동 시험 공통: API 키 읽기, 상대 역할(환자·병원 직원) 연기.
// 실제 전화는 걸지 않는다. 상담 시험은 도구 결과를 흉내 내고, 통화 시험은 테스트 전화기 모드로 돈다.
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

export function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
  const m = env.match(/^GEMINI_API_KEY=(.+)$/m);
  if (!m) throw new Error('GEMINI_API_KEY 없음');
  return m[1].trim();
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const ROLE_MODEL = process.env.ROLE_MODEL || 'gemini-3.8-flash';

// 역할 연기: 지금까지의 대화를 보고 그 역할로서 다음 한마디를 만든다.
// 반환: { text, hangup, silent }  — [끊음]이면 hangup, [침묵]이면 아무 말도 안 함
export async function roleReply(persona, history, other) {
  const ai = new GoogleGenAI({ apiKey: apiKey() });
  const convo = history.map((h) => `${h.who === 'me' ? '나' : other}: ${h.text}`).join('\n');
  const prompt = `너는 아래 역할을 연기한다. 실제 사람처럼 자연스러운 한국어 구어체로, 한 번에 한두 문장만 말한다.
역할: ${persona}

규칙:
- 대사만 출력한다. 따옴표, 이름표, 설명, 괄호 지문을 쓰지 않는다.
- 상대(${other})의 마지막 말에 이 역할이라면 실제로 할 법한 대답을 한다. 역할에 적힌 행동 지시를 따른다.
- 전화를 끊거나 대화를 끝내려면 대사 끝에 [끊음]을 붙인다(대사 없이 [끊음]만 써도 된다).
- 아무 말도 하지 않고 기다리는 순간이면 [침묵]만 쓴다.

지금까지 대화:
${convo || '(아직 없음)'}

나의 다음 대사:`;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await ai.models.generateContent({ model: ROLE_MODEL, contents: prompt });
      let text = (res.text ?? '').trim();
      const hangup = text.includes('[끊음]');
      const silent = text.includes('[침묵]');
      text = text.replace(/\[끊음\]|\[침묵\]/g, '').replace(/^["“]|["”]$/g, '').trim();
      return { text, hangup, silent: silent && !text };
    } catch (e) {
      if (i === 2) throw e;
      await wait(1500);
    }
  }
}
