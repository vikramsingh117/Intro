// Renders the minimal Rewind app showing the 2021, 2025, and 2026 (/simple) portfolio webpages.
import { useState } from 'react';
import { trackInteraction } from '../../lib/visitor-analytics';
import { EARLY_PORTFOLIO_URL, LEGACY_PORTFOLIO_URL } from './portfolioHistory';
import styles from '../../styles/Rewind.module.css';

const VERSIONS = [
  { year: '2021', url: EARLY_PORTFOLIO_URL, title: 'Vikram’s portfolio · 2021' },
  { year: '2025', url: LEGACY_PORTFOLIO_URL, title: 'Vikram’s portfolio · 2025' },
  { year: '2026', url: '/simple', title: 'Vikram’s portfolio · 2026 simple view' },
];

export default function Rewind() {
  const [year, setYear] = useState('2026');
  const current = VERSIONS.find(version => version.year === year) || VERSIONS[2];

  const selectYear = nextYear => {
    if (nextYear === year) return;
    trackInteraction('rewind_year', nextYear);
    setYear(nextYear);
  };

  return (
    <section className={styles.rewind} aria-label="Portfolio rewind">
      <header className={styles.bar}>
        <nav className={styles.tabs} aria-label="Portfolio year">
          {VERSIONS.map(version => (
            <button
              key={version.year}
              type="button"
              data-analytics="semantic"
              aria-pressed={version.year === current.year}
              onClick={() => selectYear(version.year)}
            >
              {version.year}
            </button>
          ))}
        </nav>
        <a
          className={styles.openLink}
          data-analytics="semantic"
          href={current.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackInteraction('rewind_open', current.year)}
        >
          Open full page ↗
        </a>
      </header>
      <iframe
        key={current.url}
        className={styles.frame}
        src={current.url}
        title={current.title}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </section>
  );
}
