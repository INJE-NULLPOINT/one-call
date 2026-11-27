import { toWorker } from '@/server/testPhone';

// 테스트 전화기의 받기·거절·끊기
export async function POST(req: Request) {
  const { type } = (await req.json().catch(() => ({}))) as { type?: string };
  if (type !== 'answer' && type !== 'reject' && type !== 'hangup') {
    return Response.json({ error: '알 수 없는 동작' }, { status: 400 });
  }
  return Response.json({ ok: toWorker({ type }) });
}
