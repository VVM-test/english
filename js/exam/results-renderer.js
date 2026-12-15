/**
 * Results-only summary renderer (Strict No-Answers Policy)
 * with SVG score ring, animated score roll-up, rank tier, achievement badges,
 * confetti burst, category bars, and offline receipt download.
 */

import { CONFIG } from '../core/config.js';
import { sfx } from '../core/sound-fx.js';

function getRankTier(pct) {
  if (pct >= 90) return '🏆 Rank: Grandmaster';
  if (pct >= 75) return '💎 Rank: Diamond Scholar';
  if (pct >= 50) return '⚡ Rank: Rising Star';
  return '🛡️ Rank: Challenger';
}

function getAchievements({ grade, sneakOutCount, bestStreak }) {
  const badges = [];
  if (grade.unansweredCount === 0 && grade.total > 0) {
    badges.push('🎯 100% Completionist');
  }
  if (sneakOutCount === 0) {
    badges.push('🛡️ Zero Sneak-Outs');
  }
  if (bestStreak >= 3) {
    badges.push(`🔥 ${bestStreak}x Focus Streak`);
  }
  if (parseFloat(grade.percentage) >= 80) {
    badges.push('⭐ High Accuracy');
  }
  return badges;
}

export function renderResultsScreen({
  test,
  studentName,
  rollNumber,
  grade,
  timeTakenFormatted,
  sneakOutCount,
  reasonNote,
  totalXp = 0,
  bestStreak = 0
}) {
  sfx.playSubmit();

  const pctNum = parseFloat(grade.percentage) || 0;

  document.getElementById('res-test-title').textContent = test.title;
  document.getElementById('res-student-meta').textContent = `${studentName} (Roll: ${rollNumber})`;
  document.getElementById('res-timestamp').textContent = `Submitted at ${new Date().toLocaleString()}${reasonNote ? ` • ${reasonNote}` : ''}`;

  const rankEl = document.getElementById('res-rank-banner');
  if (rankEl) {
    rankEl.textContent = `${getRankTier(pctNum)} • ${totalXp} XP Earned`;
  }

  const achRowEl = document.getElementById('res-achievements-row');
  if (achRowEl) {
    achRowEl.innerHTML = '';
    const badges = getAchievements({ grade, sneakOutCount, bestStreak });
    badges.forEach((b, idx) => {
      const chip = document.createElement('span');
      chip.className = 'achievement-chip';
      chip.style.animationDelay = `${idx * 0.08}s`;
      chip.textContent = b;
      achRowEl.appendChild(chip);
    });
  }

  // Animated score roll-up
  const scoreEl = document.getElementById('res-score');
  const pctEl = document.getElementById('res-percentage');
  const durationMs = 700;
  const startTime = performance.now();

  const animateNumbers = (now) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    const curScore = Math.round(grade.score * eased);
    const curPct = (pctNum * eased).toFixed(progress < 1 ? 0 : 1);
    if (scoreEl) scoreEl.textContent = `${curScore} / ${grade.total}`;
    if (pctEl) pctEl.textContent = `${curPct}%`;
    if (progress < 1) requestAnimationFrame(animateNumbers);
  };
  requestAnimationFrame(animateNumbers);

  document.getElementById('res-correct').textContent = String(grade.correctCount);
  document.getElementById('res-incorrect').textContent = String(grade.incorrectCount);
  document.getElementById('res-unanswered').textContent = String(grade.unansweredCount);
  document.getElementById('res-time-taken').textContent = timeTakenFormatted;
  document.getElementById('res-sneak-count').textContent = `${sneakOutCount} / ${CONFIG.MAX_SNEAK_OUTS}`;

  const scoreRingEl = document.getElementById('res-score-ring');
  if (scoreRingEl) {
    const circumference = 283;
    const offset = circumference - (pctNum / 100) * circumference;
    requestAnimationFrame(() => {
      scoreRingEl.style.strokeDashoffset = String(offset);
    });
  }

  const confettiEl = document.getElementById('results-confetti');
  if (confettiEl && pctNum >= 50) {
    confettiEl.innerHTML = '';
    const colors = ['#2563eb', '#7c3aed', '#db2777', '#059669', '#f59e0b', '#06b6d4'];
    for (let i = 0; i < 36; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.7}s`;
      confettiEl.appendChild(piece);
    }
  }

  const catListEl = document.getElementById('res-category-list');
  catListEl.innerHTML = '';
  Object.entries(grade.categoryBreakdown).forEach(([cat, stats]) => {
    const catPct = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
    const li = document.createElement('li');
    li.className = 'category-row';
    li.innerHTML = `
      <div class="category-row-top">
        <span>${cat}</span>
        <strong>${stats.correct} / ${stats.total}</strong>
      </div>
      <div class="category-bar-track"><div class="category-bar-fill" style="width: ${catPct}%"></div></div>
    `;
    catListEl.appendChild(li);
  });

  const receiptBtn = document.getElementById('res-offline-receipt-btn');
  if (receiptBtn) {
    receiptBtn.onclick = () => {
      const catLines = Object.entries(grade.categoryBreakdown)
        .map(([cat, s]) => `  - ${cat}: ${s.correct} / ${s.total}`)
        .join('\n');
      const receiptText = [
        `${CONFIG.INSTITUTION_NAME.toUpperCase()} — EXAM SUBMISSION RECEIPT`,
        `Engineered by ${CONFIG.DEVELOPED_BY}`,
        `==================================================================`,
        `Test: ${test.title}`,
        `Student: ${studentName} (Roll: ${rollNumber})`,
        `Submitted: ${new Date().toISOString()}`,
        `Score: ${grade.score} / ${grade.total} (${grade.percentage}%)`,
        `XP Earned: ${totalXp} XP | Best Streak: ${bestStreak}x`,
        `Correct: ${grade.correctCount} | Incorrect: ${grade.incorrectCount} | Unanswered: ${grade.unansweredCount}`,
        `Time Taken: ${timeTakenFormatted}`,
        `Sneak-Outs: ${sneakOutCount} / ${CONFIG.MAX_SNEAK_OUTS}`,
        `Category Summary:`,
        catLines
      ].join('\n');
      const blob = new Blob([receiptText], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `receipt_${rollNumber}_${test.testId}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };
  }
}
