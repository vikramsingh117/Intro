// Displays the supplied LeetCode profile snapshot either as a journey close-up or desktop app.
// Its saved metrics remain explicitly separate from the live-profile link and are not fetched at runtime.
import { LEETCODE_SNAPSHOT } from '../../lib/leetcodeData.mjs';
import styles from '../../styles/ProfileSnapshots.module.css';

export default function LeetCodeSnapshot({ onBack, backRef, desktop = false }) {
  const {
    username, displayName, profileUrl, solved, total, attempting, contestRating,
    globalRanking, globalTotal, attended, topPercent, profileRank, views,
    solutions, reputation, badges, pastYear, languages, difficulties,
  } = LEETCODE_SNAPSHOT;
  return <section className={`${styles.leetcodeView} ${desktop ? styles.desktopProfile : ''}`} aria-label="LeetCode profile snapshot">
    <header className={styles.closeupBar}>{!desktop && <button ref={backRef} data-analytics="semantic" onClick={onBack}>← Desk</button>}<span>LEETCODE / SAVED SNAPSHOT</span><a href={profileUrl} target="_blank" rel="noopener noreferrer">Live profile ↗</a></header>
    <div className={styles.leetcodeContent}>
      <aside className={styles.leetcodeProfile}>
        <div className={styles.leetcodeAvatar} aria-hidden="true">🥹</div><h3>{displayName}</h3><p>{username}</p>
        <small>PROFILE RANK</small><strong>{profileRank}</strong>
        <dl><dt>Views</dt><dd>{views}</dd><dt>Solutions</dt><dd>{solutions}</dd><dt>Reputation</dt><dd>{reputation}</dd></dl>
        <small>LANGUAGES / SOLVED</small><dl>{languages.map(lang => <span key={lang.name} style={{ display: 'contents' }}><dt>{lang.name}</dt><dd>{lang.solved}</dd></span>)}</dl>
      </aside>
      <div className={styles.leetcodeStats}>
        <section className={styles.leetcodeCard}><div className={styles.contestMetrics}>
          <div><small>CONTEST RATING</small><strong>{contestRating}</strong></div>
          <div><small>GLOBAL RANKING</small><strong>{globalRanking}</strong><small>of {globalTotal}</small></div>
          <div><small>ATTENDED</small><strong>{attended}</strong></div>
          <div><small>TOP</small><strong>{topPercent}</strong></div>
        </div></section>
        <section className={styles.leetcodeCard}>
          <div className={styles.solvedLayout}>
            <div className={styles.solvedRing}><div><strong>{solved}</strong><span> / {total.toLocaleString('en-US')}</span><small>✓ SOLVED</small><small>{attempting} attempting</small></div></div>
            <div className={styles.difficultyList}>{difficulties.map(item=><div key={item.label} style={{'--difficulty-color':item.color}}><div><span>{item.label}</span><b>{item.solved}<small> / {item.total}</small></b></div><div className={styles.difficultyTrack}><i style={{width:`${item.solved / solved * 100}%`}}/></div></div>)}</div>
          </div>
        </section>
        <div className={styles.leetcodeBottom}>
          <section className={styles.leetcodeCard}><small>BADGES</small><strong>{badges}</strong><div className={styles.pixelBadge} aria-hidden="true">365</div><p>365 Days Badge</p></section>
          <section className={styles.leetcodeCard}><small>PAST YEAR · IN SCREENSHOT</small><strong>{pastYear.submissions}</strong><p>submissions</p><dl><dt>Active days</dt><dd>{pastYear.activeDays}</dd><dt>Max streak</dt><dd>{pastYear.maxStreak}</dd></dl></section>
        </div>
      </div>
      <p className={styles.snapshotNote}>From your supplied screenshot. These figures are not live or a verified year-specific snapshot.</p>
    </div>
  </section>;
}
