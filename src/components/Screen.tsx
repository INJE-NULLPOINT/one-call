import type { ReactNode } from 'react';
import styles from './Screen.module.css';

type Props = {
  title?: string;
  desc?: string;
  // 제목 줄 왼쪽에 두는 뒤로가기 버튼 등
  leading?: ReactNode;
  // 제목 줄 오른쪽에 두는 버튼 등
  action?: ReactNode;
  children: ReactNode;
};

// 탭 화면 공통 틀: 스크롤하면 위에 붙는 큰 제목 + 본문.
export default function Screen({ title, desc, leading, action, children }: Props) {
  return (
    <main className={styles.screen}>
      {title && (
        <header className={styles.header}>
          <div className={styles.titleRow}>
            {leading}
            <h1 className={styles.title}>{title}</h1>
            {action}
          </div>
          {desc && <p className={styles.desc}>{desc}</p>}
        </header>
      )}
      <div className={styles.body}>{children}</div>
    </main>
  );
}
