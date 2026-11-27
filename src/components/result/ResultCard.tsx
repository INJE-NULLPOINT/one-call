'use client';

import { useState } from 'react';
import { answerPhrase, pickBest, STATUS_LABEL, type Board, type BoardResult } from './board';
import CallDetails, { DemoBadge } from './CallDetails';
import styles from './Result.module.css';

const mapUrl = (area: string) => `https://map.kakao.com/link/search/${encodeURIComponent(area)}`;

function PhoneIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path
        strokeLinejoin="round"
        d="M5 4.5h3.2l1.6 4-2 1.3a10 10 0 0 0 6.4 6.4l1.3-2 4 1.6V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 6 1.5 1.5 0 0 1 5 4.5z"
      />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path strokeLinejoin="round" d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"
      />
    </svg>
  );
}

function headline(best: BoardResult): string {
  if (best.status === 'ok') return '받아주는 곳을 찾았어요';
  if (best.status === 'wait') return '기다리면 받아주는 곳이 있어요';
  return '확인 후 연락 준다는 곳이 있어요';
}

// 통화가 끝나면 상담 화면 위쪽에 고정되는 결과 카드. 가장 나은 한 곳을 크게, 나머지는 접어 둔다.
export default function ResultCard({ board }: { board: Board }) {
  const [copied, setCopied] = useState(false);
  const best = pickBest(board.results);
  const others = board.results.filter((r) => r !== best);

  const share = async () => {
    if (!best) return;
    const text = `${best.name} (${best.area}) · 도착 약 ${best.etaMin}분 · ${STATUS_LABEL[best.status]} — 한번콜에서 확인했어요`;
    if (navigator.share) {
      try {
        await navigator.share({ title: '한번콜', text });
        return;
      } catch (e) {
        // 사용자가 공유 창을 닫은 경우는 그대로 끝내고, 그 밖의 실패만 복사로 대신한다
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  return (
    <section className={styles.card} data-tone={best?.status ?? 'none'} aria-label="전화 확인 결과" aria-live="polite">
      <div className={styles.cardTop}>
        <span className={styles.pill} data-status={best?.status ?? 'closed'}>
          {best ? STATUS_LABEL[best.status] : board.stopped ? '확인 멈춤' : '찾지 못함'}
        </span>
        <DemoBadge real={board.real} testPhone={board.testPhone} />
      </div>

      {best ? (
        <>
          <p className={styles.sub}>{headline(best)}</p>
          <h2 className={styles.name}>{best.name}</h2>
          <p className={styles.body}>
            {best.area && <>{best.area} · </>}
            <strong>도착 약 {best.etaMin}분</strong>
            {best.status === 'wait' && best.waitMin ? <> · 대기 약 {best.waitMin}분</> : null}
          </p>
          <p className={styles.when}>{answerPhrase(best)}</p>
          {(best.quote || best.note) && <blockquote className={styles.quote}>“{best.quote ?? best.note}”</blockquote>}

          <div className={styles.actions}>
            <a className={styles.primary} href={`tel:${best.phone}`}>
              <PhoneIcon />
              <span>
                전화하기
                <small className={styles.small}>데모 번호</small>
              </span>
            </a>
            <div className={styles.row}>
              {best.area && (
                <a className={styles.secondary} href={mapUrl(best.area)} target="_blank" rel="noreferrer">
                  <MapIcon />
                  길찾기
                </a>
              )}
              <button type="button" className={styles.secondary} onClick={share}>
                <ShareIcon />
                {copied ? '복사했어요' : '공유'}
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <h2 className={styles.name}>{board.stopped ? '확인을 멈췄어요' : '받아주는 곳을 찾지 못했어요'}</h2>
          <p className={styles.body}>급하거나 걱정되면 119에 전화해 상담을 받아 보세요.</p>
          <div className={styles.actions}>
            <a className={styles.danger} href="tel:119">
              <PhoneIcon />
              119 전화
            </a>
          </div>
        </>
      )}

      {others.length > 0 && (
        <details className={styles.details}>
          <summary>다른 곳 {others.length}곳 결과 보기</summary>
          <ul className={styles.others}>
            {others.map((r) => (
              <li key={r.id}>
                <span className={styles.pill} data-status={r.status}>
                  {STATUS_LABEL[r.status]}
                  {r.status === 'wait' && r.waitMin ? ` ${r.waitMin}분` : ''}
                </span>
                <span className={styles.otherName}>{r.name}</span>
                {(r.note || r.quote) && <span className={styles.reason}>{r.note ?? r.quote}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <CallDetails board={board} />
    </section>
  );
}
