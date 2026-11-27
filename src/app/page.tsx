import Link from 'next/link';
import Icon from '@/components/Icon';
import { APP, HOME } from '@/content/site';
import styles from './page.module.css';

export default function Home() {
  const { start, why, ems } = HOME;

  return (
    <main className={styles.main}>
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <span className={styles.wordmark}>{APP.name}</span>
          <span className={styles.region}>{APP.region} 야간·휴일</span>
        </div>
        <div className={styles.heroText}>
          <h1 className={styles.headline}>{HOME.headline}</h1>
          <p className={styles.sub}>{HOME.sub}</p>
        </div>
        <Link href={start.href} className={styles.start}>
          <span className={styles.startIcon}>
            <Icon name="mic" size={30} />
          </span>
          <span className={styles.startText}>
            <strong>{start.label}</strong>
            <span>{start.hint}</span>
          </span>
          <Icon name="chevron" size={24} />
        </Link>
      </header>

      <section className={styles.section} aria-labelledby="why-title">
        <h2 id="why-title" className={styles.sectionTitle}>
          {why.title}
        </h2>
        <p className={styles.lead}>{why.lead}</p>
        <ul className={styles.stats}>
          {why.stats.map((st) => (
            <li key={st.label} className={styles.stat}>
              <strong className={styles.statValue}>{st.value}</strong>
              <span className={styles.statLabel}>{st.label}</span>
              <span className={styles.statNote}>{st.note}</span>
            </li>
          ))}
        </ul>
        <p className={styles.source}>{why.source}</p>
      </section>

      <section className={styles.section} aria-labelledby="step-title">
        <h2 id="step-title" className={styles.sectionTitle}>
          한번콜은 이렇게 일해요
        </h2>
        <ol className={styles.steps}>
          {HOME.steps.map((s, i) => (
            <li key={s.title} className={styles.step}>
              <span className={styles.stepNum}>{i + 1}</span>
              <span className={styles.stepText}>
                <strong>{s.title}</strong>
                <span>{s.desc}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section}>
        <Link href={ems.href} className={styles.ems}>
          <span className={styles.emsIcon}>
            <Icon name="ambulance" size={24} />
          </span>
          <span className={styles.emsText}>
            <strong>{ems.title}</strong>
            <span>{ems.desc}</span>
          </span>
          <Icon name="chevron" size={20} />
        </Link>
      </section>

      <p className={styles.disclaimer}>{HOME.disclaimer}</p>
    </main>
  );
}
