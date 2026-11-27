import { PENDING } from '@/content/site';
import Screen from './Screen';
import styles from './Pending.module.css';

// 아직 만들지 않은 화면의 자리표시.
export default function Pending({ path }: { path: string }) {
  const { title, desc } = PENDING[path];
  return (
    <Screen title={title}>
      <p className={styles.box}>{desc}</p>
    </Screen>
  );
}
