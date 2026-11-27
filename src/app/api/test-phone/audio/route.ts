import { toWorker } from '@/server/testPhone';

// 테스트 전화기 마이크 음성(PCM16 base64) → 통화 프로세스 → Gemini
export async function POST(req: Request) {
  const { data, rate } = (await req.json().catch(() => ({}))) as { data?: string; rate?: number };
  if (!data || data.length > 400_000) return Response.json({ ok: false }, { status: 400 });
  return Response.json({ ok: toWorker({ type: 'audio', data, rate: Number(rate) || 16000 }) });
}
