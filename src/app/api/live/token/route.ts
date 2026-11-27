import { GoogleGenAI } from '@google/genai';
import { LIVE_CONFIG, LIVE_MODEL } from '@/content/live';

// 브라우저가 Gemini Live에 직접 붙도록 1회용 임시 토큰을 발급한다. API 키는 서버 밖으로 나가지 않는다.
export async function POST() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: 'GEMINI_API_KEY가 설정되지 않았어요.' }, { status: 503 });
  }

  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });
    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        // 모델과 상담 지침을 토큰에 묶어, 토큰을 가로채도 다른 용도로 못 쓰게 한다.
        liveConnectConstraints: { model: LIVE_MODEL, config: LIVE_CONFIG },
      },
    });
    return Response.json({ token: token.name, model: LIVE_MODEL }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[live/token]', e);
    return Response.json({ error: '음성 상담 토큰을 받지 못했어요.' }, { status: 502 });
  }
}
