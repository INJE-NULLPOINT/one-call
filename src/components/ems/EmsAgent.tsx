'use client';

import { useEffect, useRef, useState } from 'react';
import { simulateEms, type EmsNeed } from '@/lib/demoCalls';
import { locate } from '@/lib/geo';
import { realCalls, type CallEvent } from '@/lib/realCalls';
import Icon from '../Icon';
import LineIcon, { type LineIconName } from '../LineIcon';
import LiveTranscript from '../result/LiveTranscript';
import { transcriptReduce, type TranscriptEntry } from '../result/board';
import { clock, EMS_STATUS, ProgressBoard, ResultTiers, type Outcome, type Progress } from './CallBoard';
import {
  EMPTY_FORM,
  findingsText,
  mergeParsed,
  needText,
  patientText,
  readbackText,
  showEcg,
  showLkw,
  symptomText,
  type Form,
  type Parsed,
} from './form';
import { AGE, AVPU, ECG, KTAS, LKW, NEEDS, SEX, SYMPTOMS } from './labels';
import { useRecorder } from './useRecorder';
import styles from './EmsAgent.module.css';

type Line = { id: number; text: string; tag: string; icon?: LineIconName };

const READBACK_KEY = 'oc-ems-readback';

const STEP: Record<string, string> = {
  dialing: '발신 중',
  ringing: '벨 울리는 중',
  answered: '전화 받음 · AI 통화 중',
  ai: 'AI 통화 중',
  callee: 'AI 통화 중',
  retry: '다시 거는 중',
  canceled: '발신 취소',
  ended: '통화 종료',
};

function speak(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR';
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // http(비보안) 주소에선 clipboard API가 막혀 있어 예전 방식으로 복사한다
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

// 구급대원용: 환자 정보를 빠르게 입력(버튼·음성) → AI가 응급실에 차례로 수용 문의 → 수용 병원 안내.
export default function EmsAgent() {
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const formRef = useRef(form);
  const [place, setPlace] = useState('위치 확인 중…');
  const [voice, setVoice] = useState<{ state: 'idle' | 'rec' | 'parsing'; transcript?: string; error?: string }>({
    state: 'idle',
  });
  const [readback, setReadback] = useState(true);
  const [flash, setFlash] = useState<string[]>([]);
  const [phase, setPhase] = useState<'form' | 'calling' | 'done'>('form');
  const [lines, setLines] = useState<Line[]>([]);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [chosen, setChosen] = useState<string>();
  const [copied, setCopied] = useState(false);
  const run = useRef(0);
  const flashTimer = useRef<number>(undefined);
  const logEnd = useRef<HTMLDivElement>(null);
  const rec = useRecorder();

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    // 서버 렌더와 첫 화면을 맞추려고 저장된 설정은 마운트 뒤에 반영한다
    Promise.resolve().then(() => {
      try {
        if (localStorage.getItem(READBACK_KEY) === '0') setReadback(false);
      } catch {}
    });
    locate(() => {}).then((g) => setPlace(g.ok ? `${g.area}${g.road ? ` ${g.road}` : ''} 근처` : g.reason));
    return () => {
      // 의도적으로 '지금' 값을 올려 진행 중인 발신을 무효로 만든다(DOM ref 아님)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      run.current++; // 화면을 떠나면 진행 중인 발신을 멈춘다
      window.clearTimeout(flashTimer.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [lines]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = <K extends 'symptoms' | 'needs'>(k: K, v: Form[K][number]) =>
    setForm((f) => {
      const list = f[k] as string[];
      const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
      return { ...f, [k]: next };
    });

  // 증상을 고르면 필요한 처치를 자동으로 붙인다(구급대원이 다시 고칠 수 있다).
  const pickSymptom = (key: string) => {
    toggle('symptoms', key);
    const need = SYMPTOMS.find((s) => s.key === key)?.need;
    if (need && need !== 'general' && !form.needs.includes(need) && !form.symptoms.includes(key)) {
      setForm((f) => ({ ...f, needs: [...f.needs, need] }));
    }
  };

  const toggleReadback = () => {
    const next = !readback;
    setReadback(next);
    if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    try {
      localStorage.setItem(READBACK_KEY, next ? '1' : '0');
    } catch {}
  };

  const onVoice = async () => {
    if (rec.recording) return rec.stop();
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setVoice({ state: 'rec' });
      const audio = await rec.start();
      setVoice({ state: 'parsing' });
      const res = await fetch('/api/ems/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio }),
      });
      const p = await res.json();
      if (!res.ok) throw new Error(p.error);
      const merged = mergeParsed(formRef.current, p as Parsed);
      setForm(merged.form);
      setFlash(merged.changed);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash([]), 2500);
      setVoice({ state: 'idle', transcript: p.transcript });
      if (readback) speak(readbackText(merged.form));
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      setVoice({
        state: 'idle',
        error:
          name === 'NotAllowedError'
            ? '마이크 권한이 필요해요.'
            : name === 'NotFoundError'
              ? '마이크를 찾지 못했어요. 버튼으로 입력해 주세요.'
              : e instanceof Error
                ? e.message
                : '음성 입력 실패',
      });
    }
  };

  const ready = form.symptoms.length > 0 && form.ktas !== undefined;
  const patient = patientText(form);
  const symptom = symptomText(form);
  const findings = findingsText(form);

  const start = async () => {
    const id = ++run.current;
    const alive = () => id === run.current;
    let n = 0;
    const add = (text: string, tag?: string, icon?: LineIconName) =>
      alive() && setLines((l) => [...l, { id: ++n, text, tag: tag ?? '데모 · 가상 번호', icon }]);
    setLines([]);
    setTranscript([]);
    setOutcomes([]);
    setChosen(undefined);
    setCopied(false);
    setProgress({ startedAt: Date.now(), index: 0, step: '' });
    setPhase('calling');

    const needs: EmsNeed[] = form.needs.length ? form.needs : ['general'];
    const body = {
      mode: 'ems',
      needs,
      patient,
      symptom,
      ktas: form.ktas,
      vitals: form.vitals || undefined,
      needText: needText(form),
      location: place,
      note: form.memo.trim() || undefined,
      findings: findings || undefined,
    };

    // 이벤트로 받은 결과에는 문의 시각을 붙인다. 이벤트가 없으면(구버전) 반환값으로 대신한다.
    const got: Outcome[] = [];
    const seen = new Set<string>();
    const onEvent = (e: CallEvent) => {
      if (!alive()) return;
      const t = e.target;
      if (e.type === 'live' || e.type === 'ai' || e.type === 'callee') {
        setTranscript((list) => transcriptReduce(list, e));
        if (e.type === 'live') return;
      }
      if (e.type === 'plan') {
        const total = e.targets?.length;
        setProgress((p) => p && { ...p, total });
      } else if (e.type === 'result' && t) {
        got.push({
          ...t,
          status: e.status ?? 'unknown',
          waitMin: e.waitMin,
          note: e.note,
          quote: e.quote,
          at: Date.now(),
        });
        setOutcomes([...got]);
        setProgress((p) => p && { ...p, current: t.name, step: EMS_STATUS[e.status ?? 'unknown'] ?? '결과 확인' });
      } else if (t && STEP[e.type]) {
        if (e.type === 'dialing') seen.add(t.id);
        setProgress((p) => p && { ...p, index: Math.max(seen.size, p.index), current: t.name, step: STEP[e.type] });
      }
    };

    const summary = [`${patient}, ${symptom}, KTAS ${form.ktas}`, findings].filter(Boolean).join(', ');
    const real = await realCalls(body, add, alive, {
      status: EMS_STATUS,
      intro: '실제 응급실이 아니라, 데모용으로 등록한 010 휴대폰 번호로 진짜 전화를 겁니다.',
      onEvent,
    });
    const returned =
      real ??
      (await simulateEms({ needs, summary }, (t, icon) => add(t, undefined, icon), alive, onEvent)).map((r) => ({
        ...r,
        note: r.note ?? r.reply,
      }));
    if (!alive()) return;
    if (!got.length) setOutcomes(returned.map((r) => ({ ...r, at: Date.now() })));
    setPhase('done');
  };

  const reset = () => {
    run.current++;
    setPhase('form');
    setLines([]);
    setTranscript([]);
    setOutcomes([]);
    setProgress(null);
  };

  const accepted = outcomes.find((o) => o.status === 'ok');

  const handoff = () => {
    const head = [patient, symptom, form.ktas && `KTAS ${form.ktas}`, findings, form.vitals, form.memo.trim()]
      .filter(Boolean)
      .join(', ');
    const list = outcomes.map(
      (o, i) =>
        `${i + 1}. ${clock(o.at)} ${o.name} — ${EMS_STATUS[o.status] ?? o.status}${o.note ? ` (${o.note})` : ''}`,
    );
    return [`[환자] ${head}`, `[위치] ${place}`, `[문의한 응급실 ${outcomes.length}곳]`, ...list].join('\n');
  };

  const fl = (k: string) => flash.includes(k);

  return (
    <main className={styles.wrap}>
      <header className={styles.head}>
        <h1 className={styles.title}>구급대원용</h1>
        <p className={styles.desc}>수용 병원 찾기 · AI가 응급실에 차례로 확인해요</p>
        <p className={styles.place}>
          <Icon name="pin" size={16} />
          {place}
        </p>
      </header>

      {phase === 'form' && (
        <div className={styles.body}>
          <div className={styles.voiceRow}>
            <button
              type="button"
              className={styles.voice}
              data-state={voice.state}
              onClick={onVoice}
              disabled={voice.state === 'parsing'}
            >
              <span className={styles.voiceIcon}>
                <Icon name="phone" size={22} />
              </span>
              <span className={styles.voiceText}>
                <strong>
                  {voice.state === 'rec'
                    ? '듣는 중… 끝나면 다시 누르세요'
                    : voice.state === 'parsing'
                      ? '정리하는 중…'
                      : '말로 입력'}
                </strong>
                <span>예) 60대 남성, 흉통, KTAS 2, 의식 명료, STEMI 의심, 혈압 90에 60</span>
              </span>
            </button>
            <button
              type="button"
              className={styles.readback}
              aria-pressed={readback}
              onClick={toggleReadback}
              title="음성 입력 후 채운 내용을 소리로 읽어 줘요"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5 6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
                {readback ? (
                  <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" strokeLinecap="round" />
                ) : (
                  <path d="m16 9 6 6M22 9l-6 6" strokeLinecap="round" />
                )}
              </svg>
              <span>복창 {readback ? '켬' : '끔'}</span>
            </button>
          </div>
          {voice.transcript && <p className={styles.transcript}>“{voice.transcript}”</p>}
          {voice.error && <p className={styles.error}>{voice.error}</p>}

          <Group title="연령대 · 성별" flash={fl('who')}>
            {AGE.map((a) => (
              <Chip
                key={a.key}
                on={form.age === a.key}
                onClick={() => set({ age: form.age === a.key ? undefined : a.key })}
              >
                {a.label}
              </Chip>
            ))}
            <span className={styles.divider} />
            {SEX.map((a) => (
              <Chip
                key={a.key}
                on={form.sex === a.key}
                onClick={() => set({ sex: form.sex === a.key ? undefined : a.key })}
              >
                {a.label}
              </Chip>
            ))}
          </Group>

          <Group title="주증상" required flash={fl('symptoms')}>
            {SYMPTOMS.map((s) => (
              <Chip key={s.key} on={form.symptoms.includes(s.key)} onClick={() => pickSymptom(s.key)}>
                {s.label}
              </Chip>
            ))}
            {form.symptoms.includes('other') && (
              <input
                className={styles.input}
                value={form.otherSymptom}
                onChange={(e) => set({ otherSymptom: e.target.value })}
                placeholder="어떤 증상인지 입력 (예: 알레르기 반응, 약물 과다복용)"
                autoFocus
              />
            )}
          </Group>

          <Group title="KTAS" required flash={fl('ktas')}>
            <div className={styles.ktas}>
              {KTAS.map((k) => (
                <button
                  key={k.level}
                  type="button"
                  className={styles.ktasBtn}
                  data-level={k.level}
                  aria-pressed={form.ktas === k.level}
                  onClick={() => set({ ktas: k.level })}
                >
                  <strong>{k.level}</strong>
                  <span>{k.label}</span>
                </button>
              ))}
            </div>
          </Group>

          <Group title="의식 수준 (AVPU)" flash={fl('avpu')}>
            <div className={styles.avpu}>
              {AVPU.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  className={styles.avpuBtn}
                  aria-pressed={form.avpu === a.key}
                  onClick={() => set({ avpu: form.avpu === a.key ? undefined : a.key })}
                >
                  <strong>{a.key}</strong>
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </Group>

          {showEcg(form) && (
            <Group title="ECG 소견" flash={fl('ecg')}>
              {ECG.map((e) => (
                <Chip
                  key={e.key}
                  on={form.ecg === e.key}
                  onClick={() => set({ ecg: form.ecg === e.key ? undefined : e.key })}
                >
                  {e.label}
                </Chip>
              ))}
            </Group>
          )}

          {showLkw(form) && (
            <Group title="발병(마지막 정상) 시각" flash={fl('lkw')}>
              {LKW.map((v) => (
                <Chip key={v} on={form.lkw === v} onClick={() => set({ lkw: form.lkw === v ? undefined : v })}>
                  {v}
                </Chip>
              ))}
              {form.lkw && !(LKW as readonly string[]).includes(form.lkw) && (
                <Chip on onClick={() => set({ lkw: undefined })}>
                  {form.lkw}
                </Chip>
              )}
            </Group>
          )}

          <Group title="필요 처치" flash={fl('needs')}>
            {NEEDS.map((x) => (
              <Chip key={x.key} on={form.needs.includes(x.key)} onClick={() => toggle('needs', x.key)}>
                {x.label}
              </Chip>
            ))}
            <Chip on={form.needOtherOn} onClick={() => set({ needOtherOn: !form.needOtherOn })}>
              기타
            </Chip>
            {form.needOtherOn && (
              <input
                className={styles.input}
                value={form.needOther}
                onChange={(e) => set({ needOther: e.target.value })}
                placeholder="필요한 처치 입력 (예: 투석, 고압산소, 화상 치료)"
                autoFocus
              />
            )}
          </Group>

          <Group title="활력징후" flash={fl('vitals')}>
            <input
              className={styles.input}
              value={form.vitals}
              onChange={(e) => set({ vitals: e.target.value })}
              placeholder="BP 90/60, HR 120, SpO2 92%"
            />
          </Group>

          <Group title="혈당" flash={fl('glucose')}>
            <label className={styles.unitInput}>
              <input
                className={styles.input}
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.glucose}
                onChange={(e) => set({ glucose: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                placeholder="선택 입력"
                aria-label="혈당"
              />
              <span>mg/dL</span>
            </label>
          </Group>

          <Group title="특이사항" flash={fl('memo')}>
            <textarea
              className={styles.textarea}
              value={form.memo}
              onChange={(e) => set({ memo: e.target.value })}
              placeholder="병력·복용약·현장 상황 등 (예: 당뇨, 아스피린 복용)"
              rows={3}
            />
          </Group>

          {findings && <p className={styles.findings}>전달할 핵심 소견 · {findings}</p>}

          <div className={styles.cta}>
            <button type="button" className={styles.go} disabled={!ready} onClick={start}>
              {ready ? '수용 병원 찾기' : '주증상과 KTAS를 골라 주세요'}
            </button>
          </div>
        </div>
      )}

      {phase !== 'form' && (
        <div className={styles.body}>
          {phase === 'calling' && progress && <ProgressBoard p={progress} outcomes={outcomes} />}
          {phase === 'calling' && transcript.length > 0 && <LiveTranscript entries={transcript} live />}

          {phase === 'done' && (
            <section className={styles.result} data-ok={!!accepted}>
              {accepted ? (
                <>
                  <span className={styles.resultLabel}>수용 확정 · {clock(accepted.at)}</span>
                  <strong className={styles.resultName}>{accepted.name}</strong>
                  <span className={styles.resultMeta}>
                    {accepted.area ? `${accepted.area} · ` : ''}도착 약 {accepted.etaMin}분
                  </span>
                  {accepted.note && <span className={styles.resultNote}>{accepted.note}</span>}
                  {accepted.area && (
                    <a
                      className={styles.route}
                      href={`https://map.kakao.com/link/search/${encodeURIComponent(accepted.area)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      길안내 열기
                    </a>
                  )}
                </>
              ) : (
                <>
                  <span className={styles.resultLabel}>수용 병원 없음</span>
                  <strong className={styles.resultName}>문의한 응급실이 모두 수용하지 못했어요</strong>
                  <span className={styles.resultMeta}>구급상황관리센터에 병원 선정을 요청하세요.</span>
                  <a className={styles.call119} href="tel:119">
                    구급상황관리센터 연결
                  </a>
                  <span className={styles.resultNote}>데모에서도 누르면 실제 119로 전화가 연결돼요.</span>
                  <button
                    type="button"
                    className={styles.copy}
                    onClick={async () => setCopied(await copyText(handoff()))}
                  >
                    {copied ? '복사됨' : '환자 요약 · 거절 기록 복사'}
                  </button>
                </>
              )}
            </section>
          )}

          <ResultTiers
            outcomes={phase === 'done' && accepted ? outcomes.filter((o) => o !== accepted) : outcomes}
            chosen={chosen}
            onChoose={(name) => setChosen((c) => (c === name ? undefined : name))}
          />

          {/* 끝나면 결과 카드가 먼저 보이게 대화창은 아래로 내린다 */}
          {phase === 'done' && transcript.length > 0 && <LiveTranscript entries={transcript} live={false} />}

          <details className={styles.logBox} open={phase === 'calling'}>
            <summary>통화 기록</summary>
            <section className={styles.log}>
              {phase === 'calling' && lines.length === 0 && <p className={styles.hint}>응급실에 연결하고 있어요…</p>}
              {lines.map((l) => (
                <p key={l.id} className={styles.line}>
                  <span className={styles.tag}>{l.tag}</span>
                  {l.icon && <LineIcon name={l.icon} />}
                  {l.text}
                </p>
              ))}
              <div ref={logEnd} />
            </section>
          </details>

          <div className={styles.cta}>
            <button type="button" className={phase === 'calling' ? styles.stop : styles.go} onClick={reset}>
              {phase === 'calling' ? '발신 중단' : '새 환자 입력'}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Group({
  title,
  required,
  flash,
  children,
}: {
  title: string;
  required?: boolean;
  flash?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.group} data-flash={flash || undefined}>
      <h2 className={styles.groupTitle}>
        {title}
        {required && <span className={styles.req}>필수</span>}
      </h2>
      <div className={styles.chips}>{children}</div>
    </section>
  );
}

function Chip({ on, onClick, children }: { on?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={styles.chip} aria-pressed={!!on} onClick={onClick}>
      {children}
    </button>
  );
}
