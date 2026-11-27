'use client';

import { Bot, Hospital } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { TranscriptEntry } from './board';
import styles from './LiveTranscript.module.css';

// 병원과 AI가 통화하는 말을 실시간으로 보여 준다. 말하는 중인 칸은 커서가 깜빡인다.
export default function LiveTranscript({
  entries,
  live,
  max = 8,
  tone = 'light',
}: {
  entries: TranscriptEntry[];
  live: boolean; // 통화가 진행 중인지(제목 옆 'LIVE' 표시)
  max?: number;
  tone?: 'light' | 'dark';
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = entries.slice(-max);
  const last = shown[shown.length - 1];

  useEffect(() => {
    // 페이지 전체가 아니라 대화창 안에서만 맨 아래로 내린다
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [last?.text, shown.length]);

  if (entries.length === 0) return null;
  return (
    <section className={styles.wrap} data-tone={tone} aria-label="실시간 통화 내용">
      <header className={styles.head}>
        <span>실시간 통화</span>
        {live && <span className={styles.live}>LIVE</span>}
      </header>
      <div ref={box} className={styles.list} aria-live="polite">
        {shown.map((m, i) => (
          <div key={`${m.targetId}-${entries.length - shown.length + i}`} className={styles.msg} data-who={m.who}>
            <span className={styles.who}>
              {m.who === 'ai' ? <Bot size={14} aria-hidden /> : <Hospital size={14} aria-hidden />}
              {m.who === 'ai' ? '한번콜 AI' : m.targetName}
            </span>
            <p className={styles.text}>
              {m.text}
              {!m.final && <span className={styles.cursor} aria-hidden />}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
