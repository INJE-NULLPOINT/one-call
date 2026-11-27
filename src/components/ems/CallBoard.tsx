'use client';

import { useEffect, useState } from 'react';
import LineIcon, { STATUS_ICON } from '../LineIcon';
import styles from './EmsAgent.module.css';

export type Outcome = {
  id?: string;
  name: string;
  area?: string;
  phone?: string;
  etaMin: number;
  status: string;
  waitMin?: number;
  note?: string;
  quote?: string;
  at: number; // 문의한(결과를 들은) 시각
};

export type Progress = {
  startedAt: number;
  total?: number;
  index: number; // 지금 문의 중인 순번(1부터), 0이면 아직 시작 전
  current?: string;
  step: string;
};

export const EMS_STATUS: Record<string, string> = {
  ok: '수용',
  wait: '조건부',
  callback: '확인 후 회신',
  closed: '불가',
  unknown: '확인 못 함',
};

export const clock = (t: number) =>
  new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// 환자 모니터를 보면서도 한눈에 읽히게 진행 상황을 크게 보여 준다.
export function ProgressBoard({ p, outcomes }: { p: Progress; outcomes: Outcome[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const head = p.index
    ? `응급실 ${p.total ? `${p.total}곳 중 ` : ''}${p.index}번째 문의 중`
    : p.total
      ? `응급실 ${p.total}곳에 차례로 문의`
      : '문의할 응급실을 고르는 중';
  return (
    <section className={styles.board} aria-live="polite">
      <strong className={styles.boardHead}>{head}</strong>
      {p.current && (
        <span className={styles.boardStep}>
          <b>{p.current}</b> · {p.step}
        </span>
      )}
      <span className={styles.boardTime}>경과 {mmss(now - p.startedAt)}</span>
      {!!p.total && (
        <span className={styles.dots} aria-hidden>
          {Array.from({ length: p.total }, (_, i) => (
            <i
              key={i}
              data-status={outcomes[i]?.status ?? (i + 1 === p.index ? 'now' : 'todo')}
              className={styles.dot}
            />
          ))}
        </span>
      )}
    </section>
  );
}

function Card({ o, chosen, onChoose }: { o: Outcome; chosen?: boolean; onChoose?: () => void }) {
  return (
    <article className={styles.card} data-status={o.status} data-chosen={chosen || undefined}>
      <div className={styles.cardTop}>
        <span className={styles.cardStatus}>
          <LineIcon name={STATUS_ICON[o.status] ?? 'unknown'} size={18} />
          {EMS_STATUS[o.status] ?? o.status}
          {o.status === 'wait' && o.waitMin ? ` ${o.waitMin}분` : ''}
        </span>
        <time className={styles.cardTime}>{clock(o.at)} 문의</time>
      </div>
      <strong className={styles.cardName}>{o.name}</strong>
      <span className={styles.cardMeta}>
        {o.area ? `${o.area} · ` : ''}도착 약 {o.etaMin}분
      </span>
      {(o.note || o.quote) && (
        <span className={styles.cardNote}>
          {o.note}
          {o.quote && <q>{o.quote}</q>}
        </span>
      )}
      {onChoose && (
        <button type="button" className={styles.choose} aria-pressed={!!chosen} onClick={onChoose}>
          {chosen ? '이 병원으로 결정됨' : '이 병원으로 결정'}
        </button>
      )}
    </article>
  );
}

// 수용 / 조건부·회신(대안) / 불가 3단.
export function ResultTiers({
  outcomes,
  chosen,
  onChoose,
}: {
  outcomes: Outcome[];
  chosen?: string;
  onChoose: (name: string) => void;
}) {
  const ok = outcomes.filter((o) => o.status === 'ok');
  const alt = outcomes.filter((o) => o.status === 'wait' || o.status === 'callback');
  const no = outcomes.filter((o) => !['ok', 'wait', 'callback'].includes(o.status));
  return (
    <>
      {ok.length > 0 && (
        <section className={styles.tier}>
          <h2 className={styles.groupTitle}>수용</h2>
          {ok.map((o) => (
            <Card key={`${o.name}-${o.at}`} o={o} />
          ))}
        </section>
      )}
      {alt.length > 0 && (
        <section className={styles.tier}>
          <h2 className={styles.groupTitle}>조건부 · 회신 대기(대안)</h2>
          {alt.map((o) => (
            <Card key={`${o.name}-${o.at}`} o={o} chosen={chosen === o.name} onChoose={() => onChoose(o.name)} />
          ))}
        </section>
      )}
      {no.length > 0 && (
        <section className={styles.tier}>
          <h2 className={styles.groupTitle}>불가 · 확인 못 함</h2>
          {no.map((o) => (
            <Card key={`${o.name}-${o.at}`} o={o} />
          ))}
        </section>
      )}
    </>
  );
}
