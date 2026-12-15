/**
 * Main Exam Portal Controller (index.html).
 * Supports MCQ & Fill-Up questions, Font Scaling, Palette Filters,
 * Clear Answer, and in-memory per-question Scratchpad.
 */

import { CONFIG } from '../core/config.js';
import { sfx } from '../core/sound-fx.js';
import { getSavedFontScale, applyFontScale } from '../core/theme.js';
import { hasAttempted, markAttempted } from '../core/attempt-lock.js';
import { clearExamProgress, loadExamProgress, saveExamProgress } from '../core/progress-store.js';
import { clearStudentSession, loadStudentSession } from '../core/session-store.js';
import { enforceOsGateOrRedirect } from '../security/os-gate.js';
import { ExamSecurityMonitor } from '../security/exam-monitor.js';
import { collectDeviceDiagnostics } from '../security/device-telemetry.js';
import { signInWithGoogleEmail, describeGoogleAuthError } from '../core/google-auth.js';
import { saveStudentSession } from '../core/session-store.js';
import { buildSubmissionEmbed } from '../discord/submission-embed.js';
import { flushPendingDiscordQueue, sendDiscordPayload } from '../discord/transport.js';
import { QuestionPalette } from '../exam/palette.js';
import { ExamTimer, formatMMSS } from '../exam/timer.js';
import { gradeExam } from '../exam/grader.js';
import { renderResultsScreen } from '../exam/results-renderer.js';
import { initTeacherDashboard } from './teacher-page.js';

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch {
      // Optional on restricted contexts
    }
  }
}

function formatMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

function initPortal() {
  let currentFontScale = applyFontScale(getSavedFontScale());

  registerServiceWorker();
  flushPendingDiscordQueue();
  window.addEventListener('online', () => flushPendingDiscordQueue());

  initTeacherDashboard();

  const viewEntry = document.getElementById('view-entry');
  const viewLobby = document.getElementById('view-lobby');
  const viewExam = document.getElementById('view-exam');
  const viewResults = document.getElementById('view-results');

  const showView = (target) => {
    [viewEntry, viewLobby, viewExam, viewResults].forEach((el) => {
      if (el) el.hidden = el !== target;
    });
  };

  const session = loadStudentSession();
  const isTeacherUrl = new URLSearchParams(window.location.search).get('teacher') === '1';
  const goToLogin = () => {
    if (isTeacherUrl) { showView(viewEntry); return; }
    window.location.replace('./auth.html');
  };

  if (!session || !session.test) {
    goToLogin();
    return;
  }

  if (!enforceOsGateOrRedirect()) return;

  const { test, rollNumber, studentName } = session;

  if (hasAttempted(test.testId, rollNumber)) {
    clearStudentSession();
    clearExamProgress(test.testId, rollNumber);
    goToLogin();
    return;
  }

  // Populate Lobby
  showView(viewLobby);
  document.getElementById('lobby-test-title').textContent = test.title;
  document.getElementById('lobby-student-meta').textContent = `${studentName} (Roll: ${rollNumber})`;
  document.getElementById('lobby-q-count').textContent = String(test.questions.length);
  document.getElementById('lobby-time-limit').textContent = formatMinutes(test.timeLimitMinutes);
  document.getElementById('lobby-max-sneak').textContent = String(CONFIG.MAX_SNEAK_OUTS);

  const strategyList = document.getElementById('lobby-strategy-list');
  strategyList.innerHTML = '';
  const tips =
    Array.isArray(test.strategy) && test.strategy.length > 0
      ? test.strategy
      : ['Read every question carefully and manage your time across all questions.'];
  tips.forEach((tip) => {
    const li = document.createElement('li');
    li.textContent = tip;
    strategyList.appendChild(li);
  });

  // Optional Google sign-in (email shared with the teacher only if the student chooses)
  const googleBtn = document.getElementById('google-signin-btn');
  const googleRemoveBtn = document.getElementById('google-remove-btn');
  const googleStatus = document.getElementById('google-optin-status');
  const renderGoogleState = () => {
    const email = session.googleEmail || '';
    if (googleStatus) {
      googleStatus.textContent = email
        ? `Teacher can contact you at ${email}`
        : 'Sign in with Google to share your email. You can skip this.';
    }
    if (googleBtn) googleBtn.hidden = Boolean(email);
    if (googleRemoveBtn) googleRemoveBtn.hidden = !email;
  };
  renderGoogleState();
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      googleBtn.disabled = true;
      googleBtn.textContent = 'Opening Google...';
      try {
        session.googleEmail = await signInWithGoogleEmail();
        saveStudentSession(session);
      } catch (err) {
        if (googleStatus) googleStatus.textContent = describeGoogleAuthError(err);
      } finally {
        googleBtn.disabled = false;
        googleBtn.textContent = 'Sign in with Google';
        if (session.googleEmail) renderGoogleState();
      }
    });
  }
  if (googleRemoveBtn) {
    googleRemoveBtn.addEventListener('click', () => {
      delete session.googleEmail;
      saveStudentSession(session);
      renderGoogleState();
    });
  }

  document.getElementById('lobby-logout-btn').addEventListener('click', () => {
    clearExamProgress(test.testId, rollNumber);
    clearStudentSession();
    window.location.href = './auth.html';
  });

  // Active Exam State
  let palette = null;
  let securityMonitor = null;
  let examTimer = null;
  let isSubmitted = false;
  const scratchpadNotes = new Map();

  const timerEl = document.getElementById('exam-timer');
  const sneakPillEl = document.getElementById('exam-sneak-pill');
  const sneakBannerEl = document.getElementById('exam-sneak-banner');
  const qCounterEl = document.getElementById('question-counter');
  const qTypePillEl = document.getElementById('question-type-pill');
  const qStemEl = document.getElementById('question-stem');
  const optionsContainerEl = document.getElementById('options-container');
  const prevBtn = document.getElementById('btn-prev');
  const nextBtn = document.getElementById('btn-next');
  const markBtn = document.getElementById('btn-mark-review');
  const clearAnswerBtn = document.getElementById('btn-clear-answer');
  const fontDecBtn = document.getElementById('btn-font-dec');
  const fontIncBtn = document.getElementById('btn-font-inc');
  const scratchpadWrap = document.getElementById('question-scratchpad-wrap');
  const scratchpadInput = document.getElementById('question-scratchpad');
  const submitBtn = document.getElementById('btn-submit-exam');
  const paletteToggleBtn = document.getElementById('btn-toggle-palette');
  const mobileDrawer = document.getElementById('mobile-palette-drawer');
  const mobileDrawerClose = document.getElementById('mobile-palette-close');
  const desktopSidebar = document.getElementById('desktop-palette-sidebar');
  const progressFillEl = document.getElementById('exam-progress-fill');
  const questionCardEl = document.querySelector('.question-card');

  const confirmModal = document.getElementById('submit-confirm-modal');
  const confirmSummaryEl = document.getElementById('submit-confirm-summary');
  const confirmCancelBtn = document.getElementById('submit-confirm-cancel');
  const confirmOkBtn = document.getElementById('submit-confirm-ok');

  if (fontDecBtn) {
    fontDecBtn.addEventListener('click', () => {
      currentFontScale = applyFontScale(currentFontScale - 0.1);
    });
  }
  if (fontIncBtn) {
    fontIncBtn.addEventListener('click', () => {
      currentFontScale = applyFontScale(currentFontScale + 0.1);
    });
  }

  const persistProgress = () => {
    if (!palette || isSubmitted) return;
    saveExamProgress(test.testId, rollNumber, {
      active: true,
      currentIndex: palette.currentIndex,
      answers: palette.getAllAnswersObject(),
      marked: Array.from(palette.markedForReview),
      examStartedAtMs: examTimer ? examTimer.startedAtMs : Date.now(),
      sneakOutCount: securityMonitor ? securityMonitor.sneakOutCount : 0,
      sneakOutLog: securityMonitor ? securityMonitor.getSneakOutLog() : []
    });
  };

  const updateProgressBar = () => {
    if (!progressFillEl || !palette) return;
    const { answered, total } = palette.getCounts();
    progressFillEl.style.width = `${total > 0 ? Math.round((answered / total) * 100) : 0}%`;
  };

  const syncClearBtnState = (qNumber) => {
    if (!clearAnswerBtn || !palette) return;
    clearAnswerBtn.disabled = !palette.getAnswer(qNumber);
  };

  const renderQuestion = (index) => {
    const q = test.questions[index];
    if (!q) return;

    if (questionCardEl) {
      questionCardEl.classList.remove('question-animate');
      void questionCardEl.offsetWidth;
      questionCardEl.classList.add('question-animate');
    }

    palette.setCurrentIndex(index);
    updateProgressBar();

    const isFillUp = q.type === 'fillup' || Object.keys(q.options || {}).length === 0;
    qCounterEl.textContent = `Question ${index + 1} of ${test.questions.length}`;
    if (qTypePillEl) qTypePillEl.textContent = isFillUp ? 'Fill-Up' : 'MCQ';
    qStemEl.textContent = q.stem;

    const currentAnswer = palette.getAnswer(q.number);
    syncClearBtnState(q.number);
    optionsContainerEl.innerHTML = '';

    if (isFillUp) {
      const box = document.createElement('div');
      box.className = 'fillup-box';

      const label = document.createElement('label');
      label.className = 'fillup-label';
      label.setAttribute('for', 'fillup-answer-input');
      label.textContent = 'Type your Fill-Up answer below:';

      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'fillup-answer-input';
      input.className = 'fillup-input';
      input.placeholder = 'Enter your answer...';
      input.autocomplete = 'off';
      input.value = currentAnswer || '';

      const hint = document.createElement('span');
      hint.className = 'fillup-hint';
      hint.textContent = 'Case-insensitive • Extra spaces are ignored automatically.';

      input.addEventListener('input', () => {
        if (isSubmitted) return;
        palette.setAnswer(q.number, input.value);
        if (input.value.trim()) rewardQuestionAnswer(q.number);
        updateProgressBar();
        syncClearBtnState(q.number);
        persistProgress();
      });

      box.appendChild(label);
      box.appendChild(input);
      box.appendChild(hint);
      optionsContainerEl.appendChild(box);
    } else {
      ['a', 'b', 'c', 'd'].forEach((letter) => {
        if (!q.options[letter]) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `option-card${currentAnswer === letter ? ' selected' : ''}`;
        btn.dataset.opt = letter;
        btn.setAttribute('aria-pressed', currentAnswer === letter ? 'true' : 'false');

        const badge = document.createElement('span');
        badge.className = 'option-badge';
        badge.textContent = letter.toUpperCase();

        const textSpan = document.createElement('span');
        textSpan.className = 'option-text';
        textSpan.textContent = q.options[letter];

        btn.appendChild(badge);
        btn.appendChild(textSpan);

        btn.addEventListener('click', () => {
          if (isSubmitted) return;
          sfx.playSelect();
          const currentSel = palette.getAnswer(q.number);
          const nextVal = currentSel === letter ? null : letter;
          palette.setAnswer(q.number, nextVal);
          persistProgress();
          renderQuestion(index);
        });

        optionsContainerEl.appendChild(btn);
      });
    }

    if (scratchpadInput && scratchpadWrap) {
      const note = scratchpadNotes.get(q.number) || '';
      scratchpadInput.value = note;
      scratchpadWrap.open = Boolean(note);
    }

    const isMarked = palette.isMarked(q.number);
    markBtn.textContent = isMarked ? 'Unmark Review' : 'Mark Review';
    markBtn.classList.toggle('active', isMarked);

    prevBtn.disabled = index === 0;
    const isLast = index === test.questions.length - 1;
    nextBtn.hidden = isLast;
    submitBtn.hidden = !isLast;
    persistProgress();
  };

  if (scratchpadInput) {
    scratchpadInput.addEventListener('input', () => {
      if (!palette || isSubmitted) return;
      const q = test.questions[palette.currentIndex];
      if (!q) return;
      if (scratchpadInput.value) scratchpadNotes.set(q.number, scratchpadInput.value);
      else scratchpadNotes.delete(q.number);
    });
  }

  if (clearAnswerBtn) {
    clearAnswerBtn.addEventListener('click', () => {
      if (!palette || isSubmitted) return;
      const q = test.questions[palette.currentIndex];
      if (!q) return;
      sfx.playTick();
      palette.setAnswer(q.number, null);
      persistProgress();
      renderQuestion(palette.currentIndex);
    });
  }

  const handleExamKeyNav = (e) => {
    if (isSubmitted || viewExam.hidden || !palette || !confirmModal.hidden) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const key = e.key;
    if (key === 'ArrowLeft' && palette.currentIndex > 0) {
      sfx.playTick();
      renderQuestion(palette.currentIndex - 1);
    } else if (key === 'ArrowRight' && palette.currentIndex < test.questions.length - 1) {
      sfx.playTick();
      renderQuestion(palette.currentIndex + 1);
    } else if (/^[a-dA-D1-4]$/.test(key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const map = { '1': 'a', '2': 'b', '3': 'c', '4': 'd' };
      const letter = map[key] || key.toLowerCase();
      const q = test.questions[palette.currentIndex];
      if (q && q.options && q.options[letter]) {
        sfx.playSelect();
        const currentSel = palette.getAnswer(q.number);
        palette.setAnswer(q.number, currentSel === letter ? null : letter);
        persistProgress();
        renderQuestion(palette.currentIndex);
      }
    }
  };

  const finalizeAndSubmit = async ({ terminatedBySneakOut = false, reasonNote = '' } = {}) => {
    if (isSubmitted) return;
    isSubmitted = true;

    scratchpadNotes.clear();
    document.removeEventListener('keydown', handleExamKeyNav);
    if (examTimer) examTimer.stop();

    const sneakOutLog = securityMonitor ? securityMonitor.getSneakOutLog() : [];
    const sneakOutCount = securityMonitor ? securityMonitor.sneakOutCount : 0;
    if (securityMonitor) securityMonitor.stop();
    if (confirmModal) confirmModal.hidden = true;

    const timeTakenFormatted = formatMMSS(examTimer ? examTimer.getElapsedSeconds() : 1);
    const grade = gradeExam(test.questions, test.answerKey, palette.getAllAnswersObject());

    markAttempted(test.testId, rollNumber, {
      score: grade.score,
      total: grade.total,
      sneakOutCount,
      terminatedBySneakOut
    });
    clearExamProgress(test.testId, rollNumber);
    clearStudentSession();

    showView(viewResults);
    renderResultsScreen({
      test,
      studentName,
      rollNumber,
      grade,
      timeTakenFormatted,
      sneakOutCount,
      reasonNote
    });

    const discordPill = document.getElementById('res-discord-status');
    const retryBtn = document.getElementById('res-discord-retry-btn');

    const embedPayload = buildSubmissionEmbed({
      testTitle: test.title,
      studentName,
      rollNumber,
      googleEmail: session.googleEmail || '',
      ...grade,
      timeTakenFormatted,
      sneakOutCount,
      sneakOutLog,
      terminatedBySneakOut,
      deviceInfo: collectDeviceDiagnostics()
    });

    const dispatchReport = async () => {
      if (!test.webhookUrl) {
        discordPill.textContent = 'No Webhook Configured';
        discordPill.className = 'status-pill pill-neutral';
        retryBtn.hidden = true;
        return;
      }

      discordPill.textContent = navigator.onLine === false ? 'Offline — Queued' : 'Sending...';
      discordPill.className = 'status-pill pill-pending';
      retryBtn.hidden = true;

      const res = await sendDiscordPayload(test.webhookUrl, embedPayload, {
        queueOnFail: true,
        type: 'submission'
      });

      if (res.ok) {
        discordPill.textContent = 'Submitted';
        discordPill.className = 'status-pill pill-success';
        retryBtn.hidden = true;
      } else if (res.queued) {
        discordPill.textContent = 'Queued Offline — Will Auto-Send';
        discordPill.className = 'status-pill pill-pending';
        retryBtn.hidden = false;
      } else {
        discordPill.textContent = 'Failed — Tap to Retry';
        discordPill.className = 'status-pill pill-danger';
        retryBtn.hidden = false;
      }
    };

    retryBtn.onclick = dispatchReport;
    await dispatchReport();

    if (terminatedBySneakOut) {
      const params = new URLSearchParams({ reason: 'max_sneak_outs', count: String(sneakOutCount) });
      window.location.replace(`./warning.html?${params.toString()}`);
    }
  };

  const startExamSession = (savedProgress = null) => {
    showView(viewExam);
    document.getElementById('exam-header-title').textContent = test.title;
    document.getElementById('exam-roll-badge').textContent = `Roll ${rollNumber}`;

    const soundToggleBtn = document.getElementById('btn-sound-toggle');
    if (soundToggleBtn) {
      soundToggleBtn.textContent = sfx.muted ? 'SFX: OFF' : 'SFX: ON';
      soundToggleBtn.onclick = () => {
        soundToggleBtn.textContent = sfx.toggleMute() ? 'SFX: OFF' : 'SFX: ON';
      };
    }

    const initialSneakCount = savedProgress?.sneakOutCount || 0;
    const initialSneakLog = savedProgress?.sneakOutLog || [];
    sneakPillEl.textContent = `Sneak-Outs: ${initialSneakCount}/${CONFIG.MAX_SNEAK_OUTS}`;

    palette = new QuestionPalette(test.questions, (idx) => {
      sfx.playTick();
      renderQuestion(idx);
      if (mobileDrawer) mobileDrawer.hidden = true;
    });

    if (savedProgress) {
      if (savedProgress.answers) {
        Object.entries(savedProgress.answers).forEach(([qNum, opt]) => {
          if (opt) palette.answers.set(Number(qNum), opt);
        });
      }
      if (Array.isArray(savedProgress.marked)) {
        savedProgress.marked.forEach((qNum) => palette.markedForReview.add(Number(qNum)));
      }
    }

    palette.attachContainers([mobileDrawer, desktopSidebar]);

    examTimer = new ExamTimer({
      totalMinutes: test.timeLimitMinutes,
      startedAtMs: savedProgress?.examStartedAtMs || Date.now(),
      timerEl,
      onExpire: () => finalizeAndSubmit({ reasonNote: 'Time Expired' })
    });

    securityMonitor = new ExamSecurityMonitor({
      session,
      initialSneakOutCount: initialSneakCount,
      initialSneakOutLog: initialSneakLog,
      onSneakOutUpdate: ({ count, max, justLeft, lastEntry }) => {
        sneakPillEl.textContent = `Sneak-Outs: ${count}/${max}`;
        sneakPillEl.classList.add('pill-warning-flash');
        persistProgress();
        if (!justLeft && lastEntry) {
          sfx.playWarning();
          sneakBannerEl.textContent = `Warning: Tab/app switch recorded (${count}/${max}, away ${lastEntry.durationSeconds}s). Staying away will auto-submit your test.`;
          sneakBannerEl.hidden = false;
        }
      },
      onMaxSneakOuts: () => {
        finalizeAndSubmit({
          terminatedBySneakOut: true,
          reasonNote: 'Auto-Submitted (Max Sneak-Outs)'
        });
      },
      onDevToolsTriggered: () => {
        if (examTimer) examTimer.stop();
      }
    });

    securityMonitor.start();
    examTimer.start();

    sfx.playStart();
    document.addEventListener('keydown', handleExamKeyNav);
    renderQuestion(savedProgress?.currentIndex || 0);
  };

  const existingProgress = loadExamProgress(test.testId, rollNumber);
  if (existingProgress && existingProgress.active) {
    startExamSession(existingProgress);
  } else {
    document.getElementById('lobby-start-btn').addEventListener('click', () => startExamSession(null));
  }

  prevBtn.addEventListener('click', () => {
    if (palette && palette.currentIndex > 0) {
      sfx.playTick();
      renderQuestion(palette.currentIndex - 1);
    }
  });

  nextBtn.addEventListener('click', () => {
    if (palette && palette.currentIndex < test.questions.length - 1) {
      sfx.playTick();
      renderQuestion(palette.currentIndex + 1);
    }
  });

  markBtn.addEventListener('click', () => {
    if (!palette) return;
    sfx.playMark();
    const q = test.questions[palette.currentIndex];
    palette.toggleMarkForReview(q.number);
    persistProgress();
    renderQuestion(palette.currentIndex);
  });

  if (paletteToggleBtn && mobileDrawer) {
    paletteToggleBtn.addEventListener('click', () => {
      sfx.playTick();
      mobileDrawer.hidden = !mobileDrawer.hidden;
    });
  }
  if (mobileDrawerClose && mobileDrawer) {
    mobileDrawerClose.addEventListener('click', () => {
      mobileDrawer.hidden = true;
    });
  }

  const openSubmitConfirm = () => {
    if (!palette || isSubmitted) return;
    const counts = palette.getCounts();
    confirmSummaryEl.textContent = `You have answered ${counts.answered} of ${counts.total} questions (${counts.unanswered} unanswered, ${counts.marked} marked for review). Once submitted, you cannot re-enter.`;
    confirmModal.hidden = false;
  };

  submitBtn.addEventListener('click', openSubmitConfirm);
  document.getElementById('header-submit-btn')?.addEventListener('click', openSubmitConfirm);
  confirmCancelBtn.addEventListener('click', () => {
    confirmModal.hidden = true;
  });
  confirmOkBtn.addEventListener('click', () => finalizeAndSubmit());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPortal);
} else {
  initPortal();
}
