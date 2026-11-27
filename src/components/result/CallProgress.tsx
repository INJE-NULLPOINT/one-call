import { progressText, type Board } from './board';
import CallDetails, { DemoBadge } from './CallDetails';
import LiveTranscript from './LiveTranscript';
import styles from './Result.module.css';

// 전화 확인 중에 보이는 큰 진행판. 세부 통화 줄은 접어 두고 지금 상태만 크게 보여 준다.
export default function CallProgress({ board }: { board: Board }) {
  const { head, detail, tally } = progressText(board);
  return (
    <section className={styles.card} data-tone="progress" aria-label="전화 확인 진행 상황">
      <div className={styles.cardTop}>
        <span className={styles.spinner} aria-hidden />
        <DemoBadge real={board.real} testPhone={board.testPhone} />
      </div>
      <div aria-live="polite">
        <h2 className={styles.title}>{head}</h2>
        {detail && <p className={styles.body}>{detail}</p>}
        {tally && <p className={styles.sub}>지금까지: {tally}</p>}
      </div>
      <LiveTranscript entries={board.transcript} live={!board.done} />
      <CallDetails board={board} />
    </section>
  );
}
