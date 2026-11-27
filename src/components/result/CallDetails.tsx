import LineIcon from '../LineIcon';
import type { Board } from './board';
import styles from './Result.module.css';

// 실제 병원·119로 오해하지 않게 진행판·결과 카드 어디에서든 데모 표시를 남긴다
export function DemoBadge({ real, testPhone }: { real: boolean; testPhone?: boolean }) {
  const [label, title] = testPhone
    ? ['데모 · 테스트 전화기', '통신사로 걸지 않고 이 PC의 테스트 전화기로 겁니다']
    : real
      ? ['데모 · 실제 발신', '데모용 010 번호로 실제 전화를 겁니다']
      : ['데모 · 가상 번호', '가상 번호 시뮬레이션'];
  return (
    <span className={styles.badge} title={title}>
      {label}
    </span>
  );
}

export default function CallDetails({ board }: { board: Board }) {
  if (board.lines.length === 0) return null;
  return (
    <details className={styles.details}>
      <summary>통화 내용 자세히</summary>
      <ul className={styles.lines}>
        {board.lines.map((l, i) => (
          <li key={i}>
            {l.icon && <LineIcon name={l.icon} />}
            {l.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
