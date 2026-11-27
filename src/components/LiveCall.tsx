'use client';

import { GoogleGenAI, type FunctionCall, type LiveServerMessage, type Session } from '@google/genai';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  describeLocation,
  LIVE_CONFIG,
  liveKickoff,
  liveLocationNote,
  SITUATION,
  type Situation,
} from '@/content/live';
import { locate, type GeoResult } from '@/lib/geo';
import { simulateCalls, type Category } from '@/lib/demoCalls';
import { realCalls, type CallEvent } from '@/lib/realCalls';
import { base64PcmToFloat32, bytesToBase64 } from '@/lib/pcm';
import Icon from './Icon';
import LineIcon, { type LineIconName } from './LineIcon';
import { boardReduce, emptyBoard, type Board } from './result/board';
import CallProgress from './result/CallProgress';
import ResultCard from './result/ResultCard';
import styles from './LiveCall.module.css';

// idle: 권한 안내 화면. 사용자가 [상담 시작]을 눌러야 마이크·위치를 묻는다.
type Status = 'idle' | 'connecting' | 'live' | 'ended' | 'error';
// demo: 가상 번호 통화 시뮬레이션 줄. 실제 전화로 오해하지 않게 항상 '데모 · 가상 번호' 표시를 단다.
type Caption = {
  id: number;
  who: 'user' | 'ai' | 'system' | 'demo';
  icon?: LineIconName;
  tag?: string; // demo 줄 꼬리표. 기본 '데모 · 가상 번호', 실제 발신이면 '데모 · 실제 발신'
  text: string;
  done: boolean;
};

const OUTPUT_RATE = 24000; // Gemini Live 출력은 24kHz 16비트 PCM

const STATUS_TEXT: Record<Status, string> = {
  idle: '',
  connecting: '상담원에 연결하고 있어요',
  live: '듣고 있어요. 편하게 말씀해 주세요',
  ended: '상담이 끝났어요',
  error: '연결하지 못했어요',
};

// 병원 확인 결과를 돌려줄 때 함께 넣는 표시. AI가 '아직 확인 중'이라 여기지 않고 바로 결과를 안내하게 한다.
// scripts/convo/intake.mjs의 기본 응답도 같은 모양을 쓴다.
const CALLS_DONE = { done: true, instruction: '전화 확인이 모두 끝났다. 정해진 결과 안내 문장만 말하고 끝낸다.' };

// "받아주는 곳 찾기" 음성 상담. 안내 화면에서 [상담 시작]을 누르면 Gemini Live에 연결한다.
export default function LiveCall({ situation }: { situation?: Situation }) {
  const [status, setStatus] = useState<Status>('idle');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);

  const run = useRef(0); // 연결 시도 번호. 중간에 끊으면 진행 중이던 시도를 버린다.
  const mutedRef = useRef(false);
  const res = useRef<{
    ctx?: AudioContext;
    stream?: MediaStream;
    session?: Session;
    // 마이크 노드는 여기 붙잡아 둔다. 지역 변수로만 두면 브라우저가 수거해 소리 전송이 멈춘다.
    mic?: {
      source: MediaStreamAudioSourceNode;
      node: AudioWorkletNode;
      gain: GainNode;
    };
    sources: Set<AudioBufferSourceNode>;
    nextTime: number;
    captionId: number;
  }>({ sources: new Set(), nextTime: 0, captionId: 0 });
  const captionsEnd = useRef<HTMLDivElement>(null);

  const stopPlayback = useCallback(() => {
    const r = res.current;
    r.sources.forEach((s) => {
      try {
        s.stop();
      } catch {}
    });
    r.sources.clear();
    r.nextTime = 0;
    setAiSpeaking(false);
  }, []);

  const teardown = useCallback(() => {
    const r = res.current;
    run.current++;
    r.session?.close();
    if (r.mic) {
      r.mic.node.port.onmessage = null;
      r.mic.source.disconnect();
      r.mic.node.disconnect();
    }
    r.stream?.getTracks().forEach((t) => t.stop());
    stopPlayback();
    r.ctx?.close().catch(() => {});
    r.session = r.stream = r.ctx = r.mic = undefined;
  }, [stopPlayback]);

  const addCaption = useCallback((who: Caption['who'], raw: string) => {
    // Gemini가 가끔 '<no speech>', '{pause}' 같은 말이 아닌 표식을 자막에 섞는다 → 말풍선에 띄우지 않는다
    // (자막은 조각으로 오므로 띄어쓰기·마침표만 든 조각은 그대로 둔다 — 표식만 지운다)
    const text = raw.replace(/<[^>]*>|\{[^}]*\}/g, '');
    if (!text) return;
    setCaptions((list) => {
      const last = list[list.length - 1];
      if (last && last.who === who && !last.done) {
        return [...list.slice(0, -1), { ...last, text: last.text + text }];
      }
      return [
        ...list,
        {
          id: ++res.current.captionId,
          who,
          text: text.trimStart(),
          done: false,
        },
      ];
    });
  }, []);

  // GPS 진행 상황 같은 앱 안내. 대화 말풍선과 달리 가운데 작은 줄로 보인다.
  const addSystem = useCallback((text: string, icon?: LineIconName) => {
    setCaptions((list) => [...list, { id: ++res.current.captionId, who: 'system', text, done: true, icon }]);
  }, []);

  const addDemo = useCallback((text: string, tag?: string, icon?: LineIconName) => {
    setCaptions((list) => [...list, { id: ++res.current.captionId, who: 'demo', text, done: true, tag, icon }]);
  }, []);

  // AI가 앱 기능(병원 전화·119)을 부르면 데모 번호로 시뮬레이션하고 결과를 돌려준다.
  const handleToolCalls = useCallback(
    async (calls: FunctionCall[]) => {
      const id = run.current;
      const alive = () => id === run.current;
      for (const fc of calls) {
        let response: Record<string, unknown>;
        // 병원 확인은 진행판·결과 카드로 보여 주고, 세부 줄은 카드 안 '통화 내용 자세히'로 보낸다.
        // 카드는 첫 줄이 올 때 만든다 — 그래야 실제 발신인지(403이면 시뮬레이션) 알고 데모 표시를 맞게 단다.
        const boardLine = (real: boolean) => (text: string, _tag?: string, icon?: LineIconName) => {
          if (alive())
            setBoard((b) => ({
              ...(b ?? emptyBoard(real)),
              lines: [...(b ?? emptyBoard(real)).lines, { text, icon }],
            }));
        };
        const simLine = (text: string, icon?: LineIconName) => boardLine(false)(text, undefined, icon);
        const boardEvent = (real: boolean) => (e: CallEvent) => {
          if (alive()) setBoard((b) => boardReduce(b ?? emptyBoard(real), e, Date.now()));
        };
        if (fc.name === 'call_hospitals') setBoard(null);
        const a = (fc.args ?? {}) as {
          category?: Category;
          patient?: string;
          symptom?: string;
          location?: string;
          reason?: string;
        };
        // 실제 발신(서버 VOIP_ENABLED=1)이 되면 진짜 전화, 꺼져 있으면 시뮬레이션
        const real =
          fc.name === 'call_hospitals'
            ? await realCalls({ mode: 'hospital', ...a }, boardLine(true), alive, { onEvent: boardEvent(true) })
            : fc.name === 'connect_119'
              ? await realCalls({ mode: 'emergency', ...a, symptom: a.reason }, addDemo, alive)
              : null;
        if (real) {
          // 서버가 done 없이 끊겨도 진행판이 '확인 중'에 멈추지 않게 닫는다
          if (fc.name === 'call_hospitals' && alive()) setBoard((b) => ({ ...(b ?? emptyBoard(true)), done: true }));
          response = { demo: true, realCall: true, ...(fc.name === 'call_hospitals' ? CALLS_DONE : {}), results: real };
        } else if (fc.name === 'call_hospitals') {
          const results = await simulateCalls(
            { category: a.category ?? 'general', patient: a.patient ?? '환자', symptom: a.symptom ?? '증상' },
            simLine,
            alive,
            boardEvent(false),
          );
          if (alive()) setBoard((b) => ({ ...(b ?? emptyBoard(false)), done: true }));
          response = { demo: true, ...CALLS_DONE, results };
        } else if (fc.name === 'connect_119') {
          addDemo(
            '위험할 수 있는 증상이에요. 화면 위쪽 빨간 119 버튼을 눌러 지금 바로 전화하세요. (자동으로 연결되지 않아요)',
            undefined,
            'siren',
          );
          response = {
            demo: true,
            connected: false,
            userAction: '화면 위쪽 빨간 119 버튼을 직접 눌러 전화해야 함',
          };
        } else {
          response = { error: 'unknown tool' };
        }
        if (!alive()) return;
        res.current.session?.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response }] });
      }
    },
    [addDemo],
  );

  const finishCaptions = useCallback(() => {
    setCaptions((list) => list.map((c) => (c.done ? c : { ...c, done: true })));
  }, []);

  const play = useCallback((b64: string) => {
    const r = res.current;
    const ctx = r.ctx;
    if (!ctx) return;
    const samples = base64PcmToFloat32(b64);
    const buf = ctx.createBuffer(1, samples.length, OUTPUT_RATE);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, r.nextTime);
    src.start(at);
    r.nextTime = at + buf.duration;
    r.sources.add(src);
    setAiSpeaking(true);
    src.onended = () => {
      r.sources.delete(src);
      if (r.sources.size === 0) setAiSpeaking(false);
    };
  }, []);

  const onMessage = useCallback(
    (msg: LiveServerMessage) => {
      if (msg.toolCall?.functionCalls?.length) handleToolCalls(msg.toolCall.functionCalls);
      const sc = msg.serverContent;
      if (!sc) return;
      if (sc.interrupted) stopPlayback(); // 사용자가 말을 끊으면 AI 음성을 바로 멈춘다
      for (const part of sc.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) play(part.inlineData.data);
      }
      if (sc.inputTranscription?.text) addCaption('user', sc.inputTranscription.text);
      if (sc.outputTranscription?.text) addCaption('ai', sc.outputTranscription.text);
      if (sc.turnComplete) finishCaptions();
    },
    [addCaption, finishCaptions, handleToolCalls, play, stopPlayback],
  );

  const start = useCallback(async () => {
    teardown();
    const id = run.current;
    const alive = () => id === run.current;
    setStatus('connecting');
    setError('');
    setCaptions([]);
    setBoard(null);

    // 위치는 연결과 동시에 찾는다. 진행 상황은 채팅에 한 줄씩 뜬다.
    const geo = locate((step) => alive() && addSystem(step)).then((g) => {
      if (alive()) {
        addSystem(
          g.ok ? `위치를 찾았어요: ${g.area}${g.road ? ` ${g.road}` : ''} 근처` : `${g.reason} 위치는 말로 여쭤볼게요.`,
          g.ok ? 'pin' : 'error',
        );
      }
      return g;
    });

    try {
      const ctx = new AudioContext();
      res.current.ctx = ctx;
      await ctx.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!alive()) return stream.getTracks().forEach((t) => t.stop());
      res.current.stream = stream;

      await ctx.audioWorklet.addModule('/worklets/pcm-capture.js');

      const tokenRes = await fetch('/api/live/token', { method: 'POST' });
      const body = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !body.token) throw new Error(body.error || '음성 상담 토큰을 받지 못했어요.');
      if (!alive()) return;

      const ai = new GoogleGenAI({
        apiKey: body.token,
        httpOptions: { apiVersion: 'v1beta' },
      });
      const session = await ai.live.connect({
        model: body.model,
        config: LIVE_CONFIG,
        callbacks: {
          onmessage: onMessage,
          onerror: (e) => {
            if (!alive()) return;
            console.error('[live]', e);
            setError('음성 연결 중 문제가 생겼어요.');
            setStatus('error');
          },
          onclose: (e) => {
            if (!alive()) return;
            stopPlayback();
            setStatus((s) => (s === 'error' ? s : 'ended'));
            if (e.code !== 1000 && e.reason) setError(e.reason);
          },
        },
      });
      if (!alive()) return session.close();
      res.current.session = session;

      // 마이크 → 16비트 PCM → Gemini
      const node = new AudioWorkletNode(ctx, 'pcm-capture');
      const mute = ctx.createGain();
      mute.gain.value = 0; // 워클릿을 그래프에 걸어 두되 내 목소리는 스피커로 안 나가게
      const source = ctx.createMediaStreamSource(stream);
      source.connect(node).connect(mute).connect(ctx.destination);
      res.current.mic = { source, node, gain: mute };
      const mimeType = `audio/pcm;rate=${ctx.sampleRate}`;
      node.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
        if (!alive()) return;
        setLevel(mutedRef.current ? 0 : ev.data.level);
        if (mutedRef.current) return;
        session.sendRealtimeInput({
          audio: { data: bytesToBase64(ev.data.pcm), mimeType },
        });
      };

      setStatus('live');
      // GPS를 잠깐(최대 6초) 기다렸다가 결과와 함께 첫마디를 시킨다. 더 늦으면 먼저 시작하고 나중에 알려 준다.
      const early = await Promise.race([geo, new Promise<null>((r) => setTimeout(() => r(null), 6000))]);
      if (!alive()) return;
      if (early) {
        session.sendRealtimeInput({
          text: liveKickoff(describeLocation(early), situation),
        });
      } else {
        session.sendRealtimeInput({
          text: liveKickoff('GPS 위치는 아직 확인 중입니다.', situation),
        });
        geo.then((g: GeoResult) => {
          if (alive())
            session.sendRealtimeInput({
              text: liveLocationNote(describeLocation(g)),
            });
        });
      }
    } catch (e) {
      if (!alive()) return;
      teardown();
      const name = e instanceof DOMException ? e.name : '';
      setError(
        name === 'NotAllowedError'
          ? '마이크 권한이 필요해요. 브라우저 주소창에서 마이크를 허용해 주세요.'
          : name === 'NotFoundError'
            ? '마이크를 찾지 못했어요.'
            : e instanceof Error
              ? e.message
              : '연결하지 못했어요.',
      );
      setStatus('error');
    }
  }, [addSystem, onMessage, situation, stopPlayback, teardown]);

  // 떠날 때 마이크·Gemini 연결을 끊는다. 시작은 사용자가 버튼을 눌러야 한다(권한 요청을 사용자 제스처 안에서).
  useEffect(() => teardown, [teardown]);

  useEffect(() => {
    captionsEnd.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [captions]);

  const toggleMute = () => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    if (mutedRef.current) res.current.session?.sendRealtimeInput({ audioStreamEnd: true });
  };

  const hangUp = () => {
    teardown();
    setStatus('ended');
    setBoard((b) => (b && !b.done ? { ...b, done: true, stopped: true } : b));
  };

  const label =
    status === 'live' && aiSpeaking
      ? '상담원이 말하고 있어요'
      : status === 'live' && muted
        ? '마이크가 꺼져 있어요'
        : STATUS_TEXT[status];

  return (
    <main className={styles.wrap}>
      <header className={styles.top}>
        <h1 className={styles.title}>받아주는 곳 찾기</h1>
        <a href="tel:119" className={styles.sos}>
          119
        </a>
      </header>

      {status === 'idle' ? (
        <section className={styles.intro}>
          <p className={styles.introText}>
            말로 상담하려면 <strong>마이크</strong>,<br />
            가까운 곳을 찾으려면 <strong>위치</strong>가 필요해요
          </p>
          <p className={styles.introSub}>버튼을 누르면 브라우저가 허용할지 물어봐요. ‘허용’을 눌러 주세요.</p>
          <div className={styles.introBottom}>
            {situation && <p className={styles.situation}>{SITUATION[situation].label}</p>}
            <button type="button" className={styles.startBtn} onClick={start}>
              상담 시작
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.stage} data-compact={board ? '' : undefined} aria-live="polite">
            <div
              className={styles.orb}
              data-state={status === 'live' ? (aiSpeaking ? 'ai' : 'user') : status}
              style={{ '--level': Math.min(1, level * 6) } as CSSProperties}
            >
              <span className={styles.orbCore}>
                <Icon name="phone" size={board ? 24 : 34} />
              </span>
            </div>
            <p className={styles.status}>{label}</p>
            {error && <p className={styles.error}>{error}</p>}
          </section>

          {board && (board.done ? <ResultCard board={board} /> : <CallProgress board={board} />)}

          <section className={styles.captions} aria-label="대화 자막">
            {captions.length === 0 ? (
              <p className={styles.hint}>대화 내용이 여기에 자막으로 보여요.</p>
            ) : (
              captions.map((c) =>
                c.who === 'demo' ? (
                  <p key={c.id} className={styles.demo}>
                    <span className={styles.demoTag}>{c.tag ?? '데모 · 가상 번호'}</span>
                    {c.icon && <LineIcon name={c.icon} />}
                    {c.text}
                  </p>
                ) : c.who === 'system' ? (
                  <p key={c.id} className={styles.system}>
                    {c.icon && <LineIcon name={c.icon} />}
                    {c.text}
                  </p>
                ) : (
                  <p key={c.id} className={styles.caption} data-who={c.who}>
                    <span className={styles.who}>{c.who === 'ai' ? '한번콜' : '나'}</span>
                    {c.text}
                  </p>
                ),
              )
            )}
            <div ref={captionsEnd} />
          </section>

          <footer className={styles.controls}>
            {status === 'live' || status === 'connecting' ? (
              <>
                <button
                  type="button"
                  className={styles.mute}
                  onClick={toggleMute}
                  aria-pressed={muted}
                  disabled={status !== 'live'}
                >
                  {muted ? '마이크 켜기' : '마이크 끄기'}
                </button>
                <button type="button" className={styles.hangup} onClick={hangUp}>
                  상담 끝내기
                </button>
              </>
            ) : (
              <button type="button" className={styles.retry} onClick={start}>
                {status === 'error' ? '다시 연결하기' : '새 상담 시작하기'}
              </button>
            )}
          </footer>
        </>
      )}
    </main>
  );
}
