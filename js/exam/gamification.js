/**
 * Gamification Engine: XP, Levels, Momentum Streaks, Milestones & Floating Toasts.
 */

export class ExamGamification {
  constructor() {
    this.xp = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.rewardedQuestions = new Set();
    this.milestonesHit = new Set();
  }

  getLevelInfo(xp = this.xp) {
    if (xp >= 500) return { level: 4, title: 'Grandmaster', nextXp: 1000 };
    if (xp >= 250) return { level: 3, title: 'Ace', nextXp: 500 };
    if (xp >= 100) return { level: 2, title: 'Scholar', nextXp: 250 };
    return { level: 1, title: 'Apprentice', nextXp: 100 };
  }

  recordAnswer(qNumber, answeredCount, totalQuestions) {
    let xpGained = 0;
    let milestoneMsg = '';

    if (!this.rewardedQuestions.has(qNumber)) {
      this.rewardedQuestions.add(qNumber);
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      xpGained += 25;
      if (this.streak >= 3) {
        xpGained += 10;
      }

      const pct = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
      if (pct >= 50 && pct < 100 && !this.milestonesHit.has('half')) {
        this.milestonesHit.add('half');
        xpGained += 50;
        milestoneMsg = 'Halfway Milestone! +50 Bonus XP';
      } else if (answeredCount === totalQuestions && totalQuestions > 0 && !this.milestonesHit.has('complete')) {
        this.milestonesHit.add('complete');
        xpGained += 100;
        milestoneMsg = 'Mission Ready! All Questions Answered +100 XP';
      }

      this.xp += xpGained;
    }

    return {
      xpGained,
      totalXp: this.xp,
      streak: this.streak,
      bestStreak: this.bestStreak,
      milestoneMsg,
      ...this.getLevelInfo(this.xp)
    };
  }

  resetStreak() {
    this.streak = 0;
  }
}

export function showGameToast(toastContainer, message, variant = 'xp') {
  if (!toastContainer || !message) return;
  const el = document.createElement('div');
  el.className = `game-toast game-toast-${variant}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 1900);
}
