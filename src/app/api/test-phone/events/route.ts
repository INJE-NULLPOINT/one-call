import { hub, snapshot, type PhoneEvent } from '@/server/testPhone';

// 테스트 전화기 화면이 구독하는 SSE. 벨 울림·받음·끊김·AI 음성(24kHz PCM base64)·실시간 자막이 온다.
export function GET(req: Request) {
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (ev: PhoneEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          cleanup();
        }
      };
      hub.listeners.add(send);
      send(snapshot());
      // 게이트웨이·브라우저가 조용한 연결을 끊지 않게 15초마다 주석 한 줄
      const ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(': ping\n\n'));
        } catch {
          cleanup();
        }
      }, 15000);
      cleanup = () => {
        clearInterval(ping);
        hub.listeners.delete(send);
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // nginx(dev 게이트웨이)가 모아서 늦게 보내지 않게
    },
  });
}
