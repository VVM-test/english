/**
 * Passcode-gated Teacher Setup Dashboard controller.
 * Supports FileUp drag-and-drop for questions.txt, answers.txt, and bulk roster .csv/.txt.
 */

import { CONFIG } from '../core/config.js';
import { bindFileUpZone, formatBytes } from '../core/fileup.js';
import { getTeacherWebhook, saveTeacherWebhook } from '../core/session-store.js';
import { buildTestPayload } from '../parser/payload-builder.js';
import { computePasswordHash } from '../crypto/hashing.js';
import { encryptRunningCode } from '../crypto/cipher.js';
import { escapeCsvField } from '../crypto/encoding.js';
import { sendDiscordPayload } from '../discord/transport.js';

export function initTeacherDashboard() {
  const modal = document.getElementById('teacher-modal');
  const openBtns = document.querySelectorAll('[data-open-teacher]');
  const closeBtn = document.getElementById('teacher-close-btn');

  const gateSection = document.getElementById('teacher-passcode-gate');
  const workspaceSection = document.getElementById('teacher-workspace');
  const passcodeInput = document.getElementById('teacher-passcode-input');
  const unlockBtn = document.getElementById('teacher-unlock-btn');
  const passcodeError = document.getElementById('teacher-passcode-error');

  const qDropZone = document.getElementById('drop-questions');
  const aDropZone = document.getElementById('drop-answers');
  const qDropMeta = document.getElementById('drop-questions-meta');
  const aDropMeta = document.getElementById('drop-answers-meta');
  const qFileInput = document.getElementById('teacher-questions-file');
  const aFileInput = document.getElementById('teacher-answers-file');
  const qTextarea = document.getElementById('teacher-questions-text');
  const aTextarea = document.getElementById('teacher-answers-text');
  const loadSampleBtn = document.getElementById('teacher-load-sample-btn');
  const previewBtn = document.getElementById('teacher-preview-btn');
  const previewBox = document.getElementById('teacher-preview-box');

  const webhookInput = document.getElementById('teacher-webhook-url');
  const testWebhookBtn = document.getElementById('teacher-test-webhook-btn');
  const webhookStatus = document.getElementById('teacher-webhook-status');

  const singleRoll = document.getElementById('teacher-student-roll');
  const singleName = document.getElementById('teacher-student-name');
  const singlePass = document.getElementById('teacher-student-pass');
  const addStudentBtn = document.getElementById('teacher-add-student-btn');
  const rosterDropZone = document.getElementById('drop-roster');
  const rosterFileInput = document.getElementById('teacher-roster-file');
  const rosterDropMeta = document.getElementById('drop-roster-meta');
  const bulkInput = document.getElementById('teacher-bulk-students');
  const importBulkBtn = document.getElementById('teacher-import-bulk-btn');
  const rosterListEl = document.getElementById('teacher-roster-list');

  const generateCsvBtn = document.getElementById('teacher-generate-csv-btn');
  const csvOutputEl = document.getElementById('teacher-csv-output');
  const copyCsvBtn = document.getElementById('teacher-copy-csv-btn');
  const downloadCsvBtn = document.getElementById('teacher-download-csv-btn');
  const teacherAlert = document.getElementById('teacher-alert');

  if (!modal) return;

  const roster = [];

  const savedWebhook = getTeacherWebhook() || CONFIG.DEFAULT_WEBHOOK_URL || '';
  if (webhookInput && savedWebhook) webhookInput.value = savedWebhook;

  const showTeacherAlert = (msg, isError = false) => {
    if (!teacherAlert) return;
    teacherAlert.textContent = msg;
    teacherAlert.className = `alert-banner ${isError ? 'alert-danger' : 'alert-success'}`;
    teacherAlert.hidden = false;
  };

  const renderRoster = () => {
    if (!rosterListEl) return;
    rosterListEl.innerHTML = '';
    if (roster.length === 0) {
      rosterListEl.innerHTML = '<li class="muted-text">No students added yet.</li>';
      return;
    }
    roster.forEach((student, idx) => {
      const li = document.createElement('li');
      li.className = 'roster-item';
      li.innerHTML = `
        <span><strong>${student.rollNumber}</strong> — ${student.studentName} <code>(${student.password})</code></span>
        <button type="button" class="btn-icon-remove" aria-label="Remove student">&times;</button>
      `;
      li.querySelector('button').addEventListener('click', () => {
        roster.splice(idx, 1);
        renderRoster();
      });
      rosterListEl.appendChild(li);
    });
  };

  const importRosterText = (rawText) => {
    const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    for (const line of lines) {
      let rollNumber = '';
      let studentName = '';
      let password = '';
      const pipeMatch = line.match(/^(\S+)\s*-\s*(.+?)\s*\|\s*(\S+)$/);
      if (pipeMatch) {
        [, rollNumber, studentName, password] = pipeMatch;
      } else {
        const parts = line.split(',').map((p) => p.trim());
        if (parts.length < 3 || parts[0].toLowerCase() === 'roll_number') continue;
        [rollNumber, studentName, password] = parts;
      }
      if (!rollNumber || !studentName || !password) continue;
      const existingIdx = roster.findIndex((s) => s.rollNumber.toLowerCase() === rollNumber.toLowerCase());
      if (existingIdx >= 0) roster[existingIdx] = { rollNumber, studentName, password };
      else roster.push({ rollNumber, studentName, password });
      added += 1;
    }
    renderRoster();
    return added;
  };

  renderRoster();

  const openModal = () => {
    modal.hidden = false;
    document.body.classList.add('modal-open');
    if (passcodeInput && !gateSection.hidden) passcodeInput.focus();
  };

  const closeModal = () => {
    modal.hidden = true;
    document.body.classList.remove('modal-open');
  };

  openBtns.forEach((btn) => btn.addEventListener('click', openModal));
  if (closeBtn) closeBtn.addEventListener('click', closeModal);

  const attemptUnlock = () => {
    const val = (passcodeInput?.value || '').trim();
    if (val === CONFIG.DEFAULT_TEACHER_PASSCODE) {
      gateSection.hidden = true;
      workspaceSection.hidden = false;
      passcodeError.hidden = true;
    } else {
      passcodeError.textContent = 'Incorrect passcode. Default is 1234.';
      passcodeError.hidden = false;
    }
  };

  if (unlockBtn) unlockBtn.addEventListener('click', attemptUnlock);
  if (passcodeInput) {
    passcodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        attemptUnlock();
      }
    });
  }

  bindFileUpZone({
    zoneEl: qDropZone,
    inputEl: qFileInput,
    acceptExtensions: ['.txt'],
    onFileLoaded: (text, file) => {
      if (qTextarea) qTextarea.value = text;
      if (qDropMeta) qDropMeta.textContent = `Loaded ${file.name} (${formatBytes(file.size)})`;
    },
    onError: (msg) => showTeacherAlert(msg, true)
  });

  bindFileUpZone({
    zoneEl: aDropZone,
    inputEl: aFileInput,
    acceptExtensions: ['.txt'],
    onFileLoaded: (text, file) => {
      if (aTextarea) aTextarea.value = text;
      if (aDropMeta) aDropMeta.textContent = `Loaded ${file.name} (${formatBytes(file.size)})`;
    },
    onError: (msg) => showTeacherAlert(msg, true)
  });

  bindFileUpZone({
    zoneEl: rosterDropZone,
    inputEl: rosterFileInput,
    acceptExtensions: ['.csv', '.txt'],
    onFileLoaded: (text, file) => {
      if (bulkInput) bulkInput.value = text;
      const added = importRosterText(text);
      if (rosterDropMeta) {
        rosterDropMeta.textContent = `Imported ${added} student(s) from ${file.name} (${formatBytes(file.size)})`;
      }
      showTeacherAlert(`Imported ${added} student record(s) from ${file.name}.`);
    },
    onError: (msg) => showTeacherAlert(msg, true)
  });

  if (loadSampleBtn) {
    loadSampleBtn.addEventListener('click', async () => {
      try {
        const [qRes, aRes] = await Promise.all([
          fetch('./questions.txt'),
          fetch('./answers.txt')
        ]);
        if (!qRes.ok || !aRes.ok) throw new Error('Could not fetch sample questions.txt / answers.txt.');
        qTextarea.value = await qRes.text();
        aTextarea.value = await aRes.text();
        showTeacherAlert('Loaded sample questions.txt and answers.txt.');
      } catch (err) {
        showTeacherAlert(err.message, true);
      }
    });
  }

  if (previewBtn) {
    previewBtn.addEventListener('click', () => {
      try {
        const payload = buildTestPayload(qTextarea.value, aTextarea.value, webhookInput?.value || '');
        const categories = [...new Set(payload.questions.map((q) => q.category))];
        const fillUpCount = payload.questions.filter((q) => q.type === 'fillup').length;
        const mcqCount = payload.questions.length - fillUpCount;
        previewBox.innerHTML = `
          <div><strong>Title:</strong> ${payload.title}</div>
          <div><strong>Test ID:</strong> <code>${payload.testId}</code></div>
          <div><strong>Questions:</strong> ${payload.questions.length} (${mcqCount} MCQ, ${fillUpCount} Fill-Up) | <strong>Time Limit:</strong> ${payload.timeLimitMinutes} mins</div>
          <div><strong>Categories:</strong> ${categories.join(', ')}</div>
          <div><strong>Strategy Tips:</strong> ${payload.strategy.length} loaded</div>
        `;
        previewBox.hidden = false;
        showTeacherAlert('Parsed successfully! All "How to answer" and "Source" hints were stripped.');
      } catch (err) {
        previewBox.hidden = true;
        showTeacherAlert(err.message, true);
      }
    });
  }

  if (webhookInput) {
    webhookInput.addEventListener('change', () => saveTeacherWebhook(webhookInput.value));
  }

  if (testWebhookBtn) {
    testWebhookBtn.addEventListener('click', async () => {
      const url = (webhookInput?.value || '').trim();
      saveTeacherWebhook(url);
      if (!url) {
        webhookStatus.textContent = 'Enter a Discord Webhook URL first.';
        return;
      }
      webhookStatus.textContent = 'Sending test embed...';
      const res = await sendDiscordPayload(
        url,
        {
          username: 'VVMG Setup',
          embeds: [
            {
              title: 'Discord Webhook Connected',
              description: `Test message from ${CONFIG.INSTITUTION_NAME} (${CONFIG.DEVELOPED_BY}).`,
              color: CONFIG.DISCORD.COLORS.SUBMISSION_PASS,
              timestamp: new Date().toISOString()
            }
          ]
        },
        { queueOnFail: false, type: 'test' }
      );
      webhookStatus.textContent = res.ok ? 'Success! Check your Discord channel.' : `Failed: ${res.error}`;
    });
  }

  if (addStudentBtn) {
    addStudentBtn.addEventListener('click', () => {
      const roll = (singleRoll.value || '').trim();
      const name = (singleName.value || '').trim();
      const pass = (singlePass.value || '').trim();
      if (!roll || !name || !pass) {
        showTeacherAlert('Enter Roll Number, Student Name, and Password.', true);
        return;
      }
      const existingIdx = roster.findIndex((s) => s.rollNumber.toLowerCase() === roll.toLowerCase());
      if (existingIdx >= 0) roster[existingIdx] = { rollNumber: roll, studentName: name, password: pass };
      else roster.push({ rollNumber: roll, studentName: name, password: pass });
      singleRoll.value = '';
      singleName.value = '';
      singlePass.value = '';
      renderRoster();
    });
  }

  if (importBulkBtn) {
    importBulkBtn.addEventListener('click', () => {
      const added = importRosterText(bulkInput.value);
      showTeacherAlert(`Imported ${added} student record(s).`);
    });
  }

  if (generateCsvBtn) {
    generateCsvBtn.addEventListener('click', async () => {
      try {
        if (roster.length === 0) throw new Error('Add at least one student to the roster.');
        const webhookUrl = (webhookInput?.value || '').trim();
        saveTeacherWebhook(webhookUrl);
        const testPayload = buildTestPayload(qTextarea.value, aTextarea.value, webhookUrl);

        generateCsvBtn.disabled = true;
        generateCsvBtn.textContent = 'Encrypting...';

        const csvLines = ['roll_number,student_name,password_hash,encrypted_running_code'];
        for (const student of roster) {
          const passwordHash = await computePasswordHash(student.rollNumber, student.password);
          const encrypted = await encryptRunningCode(testPayload, student.rollNumber, student.password);
          csvLines.push(
            [
              escapeCsvField(student.rollNumber),
              escapeCsvField(student.studentName),
              escapeCsvField(passwordHash),
              escapeCsvField(encrypted)
            ].join(',')
          );
        }

        csvOutputEl.value = csvLines.join('\n');
        showTeacherAlert(`Generated encrypted data.csv for ${roster.length} student(s).`);
      } catch (err) {
        showTeacherAlert(err.message || 'Failed to generate CSV.', true);
      } finally {
        generateCsvBtn.disabled = false;
        generateCsvBtn.textContent = 'Generate Encrypted data.csv';
      }
    });
  }

  if (copyCsvBtn) {
    copyCsvBtn.addEventListener('click', async () => {
      if (!csvOutputEl.value) return;
      try {
        await navigator.clipboard.writeText(csvOutputEl.value);
      } catch {
        csvOutputEl.select();
        document.execCommand('copy');
      }
      showTeacherAlert('Copied data.csv to clipboard.');
    });
  }

  if (downloadCsvBtn) {
    downloadCsvBtn.addEventListener('click', () => {
      if (!csvOutputEl.value) return;
      const blob = new Blob([csvOutputEl.value], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'data.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  if (new URLSearchParams(window.location.search).get('teacher') === '1') {
    openModal();
  }
}
