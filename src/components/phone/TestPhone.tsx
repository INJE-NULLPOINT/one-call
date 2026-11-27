'use client';

import { Mic, MicOff, Phone, PhoneIncoming, PhoneOff, Power } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { base64PcmToFloat32, bytesToBase64 } from '@/lib/pcm';
import LiveTranscript from '../result/LiveTranscript';
import { STATUS_LABEL, transcriptReduce, type TranscriptEntry } from '../result/board';
import type { CallEvent } from '@/lib/realCalls';
import { startRingtone } from './ringtone';
import styles from './TestPhone.module.css';

type Target = { id: string; name: string; area: string };
type PhoneState = 'off' | 'idle' | 'ringing' | 'talking' | 'ended';

const OUTPUT_RATE = 24000; // 통화 프로세스가 보내는 AI 음성(Gemini 출력 그대로)

// 이 PC를 '병원 전화기'로 쓰는 화면. AI가 병원에 거는 전화가 통신사 대신 여기로 와서 요금 없이 시험할 수 있다.
export default function TestPhone() {
  const [state, setState] = useState<PhoneState>('off');
  const [target, setTarget] = useState<Target>();
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [result, setResult] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [since, setSince] = useState(0);
  const [now, setNow] = useState(0);

  const r = useRef<{
    ctx?: AudioContext;
    stream?: MediaStream;
    stopRing?: () => void;
    talking: boolean;
    muted: boolean;
    nextTime: number;
    sources: Set<AudioBufferSourceNode>;
    es?: EventSource;
  }>({ talking: false, muted: false, nextTime: 0, sources: new Set() });

  const stopPlayback = useCallback(() => {
    r.current.sources.forEach((s) => {
      try {
        s.stop();
      } catch {}
    });
    r.current.sources.clear();
    r.current.nextTime = 0;
  }, []);

  const play = useCallback((b64: string) => {
    const ctx = r.current.ctx;
    if (!ctx) return;
    const samples = base64PcmToFloat32(b64);
    const buf = ctx.createBuffer(1, samples.length, OUTPUT_RATE);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.03, r.current.nextTime);
    src.start(at);
    r.current.nextTime = at + buf.duration;
    r.current.sources.add(src);
    src.onended = () => r.current.sources.delete(src);
  }, []);

  const stopRing = () => {
    r.current.stopRing?.();
    r.current.stopRing = undefined;
  };

  const onEvent = useCallback(
    (e: CallEvent & { state?: string; data?: string }) => {
      switch (e.type) {
        case 'state':
          if (e.state === 'idle') {
            stopRing();
            r.current.talking = false;
            setState((s) => (s === 'talking' || s === 'ringing' ? 'ended' : s === 'off' ? s : 'idle'));
          } else if (e.state === 'ringing' && e.target) {
            setTarget(e.target);
            setState('ringing');
          } else if (e.state === 'talking') {
            setState('talking');
          }
          break;
        case 'ringing':
          if (e.target) setTarget(e.target);
          setTranscript([]);
          setResult(undefined);
          setState('ringing');
          if (r.current.ctx && !r.current.stopRing) r.current.stopRing = startRingtone(r.current.ctx);
          break;
        case 'answered':
          stopRing();
          r.current.talking = true;
          setSince(Date.now());
          setState('talking');
          break;
        case 'audio':
          if (e.data) play(e.data);
          break;
        case 'audio_clear':
          stopPlayback();
          break;
        case 'live':
        case 'ai':
        case 'callee':
          setTranscript((list) => transcriptReduce(list, e));
          break;
        case 'result':
          setResult(STATUS_LABEL[(e.status ?? 'unknown') as keyof typeof STATUS_LABEL] ?? e.status);
          break;
        case 'ended':
          stopRing();
          r.current.talking = false;
          setState('ended');
          break;
      }
    },
    [play, stopPlayback],
  );

  // 전화기 켜기: 소리(벨·AI 목소리)는 사용자가 한 번 눌러야 재생할 수 있고, 마이크 권한도 미리 받아 둔다
  const powerOn = async () => {
    setError('');
    try {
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
      node.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer }>) => {
        if (!r.current.talking || r.current.muted) return;
        fetch('/api/test-phone/audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: bytesToBase64(ev.data.pcm), rate: ctx.sampleRate }),
        }).catch(() => {});
      };
      r.current.ctx = ctx;
      r.current.stream = stream;

      const es = new EventSource('/api/test-phone/events');
      es.onmessage = (m) => onEvent(JSON.parse(m.data));
      r.current.es = es;
      setState('idle');
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      setError(
        name === 'NotAllowedError'
          ? '마이크 권한이 필요해요.'
          : name === 'NotFoundError'
            ? '마이크를 찾지 못했어요.'
            : '전화기를 켜지 못했어요.',
      );
    }
  };

  useEffect(() => {
    const cur = r.current;
    return () => {
      cur.es?.close();
      cur.stopRing?.();
      cur.stream?.getTracks().forEach((t) => t.stop());
      cur.ctx?.close().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (state !== 'talking') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [state]);

  const act = (type: 'answer' | 'reject' | 'hangup') => {
    if (type !== 'answer') {
      stopRing();
      stopPlayback();
      r.current.talking = false;
    }
    fetch('/api/test-phone/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type }),
    }).catch(() => {});
  };

  const toggleMute = () => {
    r.current.muted = !r.current.muted;
    setMuted(r.current.muted);
  };

  const sec = Math.max(0, Math.floor(((now || since) - since) / 1000));
  const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <main className={styles.wrap} data-state={state}>
      <header className={styles.head}>
        <h1 className={styles.title}>테스트 전화기</h1>
        <p className={styles.desc}>
          통신사 대신 이 화면으로 전화가 와요. 요금이 나가지 않아요. 병원 직원 역할로 받아 보세요.
        </p>
      </header>

      {state === 'off' && (
        <section className={styles.center}>
          <button type="button" className={styles.power} onClick={powerOn}>
            <Power size={28} aria-hidden />
            전화기 켜기
          </button>
          <p className={styles.hint}>벨소리와 AI 목소리를 들으려면 먼저 켜 주세요. 마이크 권한도 이때 물어봐요.</p>
          <p className={styles.hint}>AI 목소리가 마이크로 다시 들어가지 않게 이어폰을 쓰면 더 정확해요.</p>
          {error && <p className={styles.error}>{error}</p>}
        </section>
      )}

      {state === 'idle' && (
        <section className={styles.center}>
          <span className={styles.waitIcon}>
            <Phone size={36} aria-hidden />
          </span>
          <strong className={styles.big}>전화 기다리는 중</strong>
          <p className={styles.hint}>
            다른 탭이나 휴대폰에서 상담을 진행하면 AI가 병원에 거는 전화가 여기로 와요. 이 화면을 켜 두세요.
          </p>
        </section>
      )}

      {state === 'ringing' && (
        <section className={styles.center}>
          <span className={styles.ringIcon}>
            <PhoneIncoming size={40} aria-hidden />
          </span>
          <span className={styles.label}>전화가 왔어요 · 내 역할</span>
          <strong className={styles.big}>{target?.name ?? '병원'}</strong>
          <span className={styles.sub}>{target?.area}</span>
          <div className={styles.answerRow}>
            <button type="button" className={styles.reject} onClick={() => act('reject')}>
              <PhoneOff size={26} aria-hidden />
              거절
            </button>
            <button type="button" className={styles.answer} onClick={() => act('answer')}>
              <Phone size={26} aria-hidden />
              받기
            </button>
          </div>
        </section>
      )}

      {(state === 'talking' || state === 'ended') && (
        <section className={styles.call}>
          <div className={styles.callHead}>
            <span className={styles.label}>{state === 'talking' ? '통화 중 · 내 역할' : '통화가 끝났어요'}</span>
            <strong className={styles.callName}>{target?.name ?? '병원'}</strong>
            {state === 'talking' && <span className={styles.clock}>{clock}</span>}
            {result && <span className={styles.result}>AI가 정리한 결과: {result}</span>}
          </div>
          <LiveTranscript entries={transcript} live={state === 'talking'} max={20} />
          {state === 'talking' ? (
            <div className={styles.callRow}>
              <button type="button" className={styles.muteBtn} aria-pressed={muted} onClick={toggleMute}>
                {muted ? <MicOff size={22} aria-hidden /> : <Mic size={22} aria-hidden />}
                {muted ? '마이크 켜기' : '마이크 끄기'}
              </button>
              <button type="button" className={styles.reject} onClick={() => act('hangup')}>
                <PhoneOff size={22} aria-hidden />
                끊기
              </button>
            </div>
          ) : (
            <button type="button" className={styles.again} onClick={() => setState('idle')}>
              다음 전화 기다리기
            </button>
          )}
        </section>
      )}
    </main>
  );
}
