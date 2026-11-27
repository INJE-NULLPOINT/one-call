'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties } from 'react';
import { TABS } from '@/content/site';
import Icon from './Icon';
import styles from './TabBar.module.css';

// '/'는 모든 경로의 접두사라 마지막에 따로 맞춘다. 탭이 아닌 경로는 홈을 켠다.
function activeIndex(pathname: string): number {
  const index = TABS.findIndex((tab) => tab.href !== '/' && pathname.startsWith(tab.href));
  return index === -1 ? 0 : index;
}

export default function TabBar() {
  const pathname = usePathname();
  const current = activeIndex(pathname);

  return (
    <nav
      className={styles.bar}
      aria-label="주요 메뉴"
      style={{ '--tab-count': TABS.length, '--tab-index': current } as CSSProperties}
    >
      <span className={styles.indicator} aria-hidden="true" />
      {TABS.map((tab, index) => {
        const active = index === current;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={styles.tab}
            data-active={active}
            aria-current={active ? 'page' : undefined}
          >
            <Icon name={tab.icon} filled={active} />
            <span className={styles.label}>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
