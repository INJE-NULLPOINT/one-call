'use client';

import { useCallback, useRef, useState } from 'react';
import { bytesToBase64 } from '@/lib/pcm';

// 마이크를 녹음해 WAV(base64)로 돌려준다. 상담 화면과 같은 워클릿(16비트 PCM)을 쓴다.
export function useRecorder(maxSec = 30) {
  const [recording, setRecording] = useState(false);
  const r = useRef<{
    ctx?: AudioContext;
    stream?: MediaStream;
    chunks: ArrayBuffer[];
    timer?: number;
    resolve?: (b64: string) => void;
  }>({
    chunks: [],
  });

  const stop = useCallback(() => {
    const s = r.current;
    if (!s.ctx) return;
    window.clearTimeout(s.timer);
    s.stream?.getTracks().forEach((t) => t.stop());
    const rate = s.ctx.sampleRate;
    s.ctx.close().catch(() => {});
    s.ctx = s.stream = undefined;
    setRecording(false);
    const len = s.chunks.reduce((n, c) => n + c.byteLength, 0);
    const wav = new Uint8Array(44 + len);
    const v = new DataView(wav.buffer);
    const str = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF');
    v.setUint32(4, 36 + len, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, len, true);
    let off = 44;
    for (const c of s.chunks) {
      wav.set(new Uint8Array(c), off);
      off += c.byteLength;
    }
    s.chunks = [];
    s.resolve?.(bytesToBase64(wav.buffer));
  }, []);

  // 녹음을 시작하고, stop()이 불리면(또는 maxSec 지나면) WAV base64로 끝나는 Promise를 준다.
  const start = useCallback(async (): Promise<string> => {
    const ctx = new AudioContext();
    await ctx.resume();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    await ctx.audioWorklet.addModule('/worklets/pcm-capture.js');
    const node = new AudioWorkletNode(ctx, 'pcm-capture');
    const mute = ctx.createGain();
    mute.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination);
    const s = r.current;
    s.ctx = ctx;
    s.stream = stream;
    s.chunks = [];
    node.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer }>) => s.chunks.push(ev.data.pcm);
    setRecording(true);
    s.timer = window.setTimeout(stop, maxSec * 1000);
    return new Promise((resolve) => (s.resolve = resolve));
  }, [maxSec, stop]);

  return { recording, start, stop };
}
