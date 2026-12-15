/**
 * Student authentication gate controller (auth.html).
 * Supports both hosted ./data.csv and local FileUp data.csv.
 * Test content is fetched live from the DB-en site (questions.txt + answers.txt).
 */

import { CONFIG } from '../core/config.js';
import { bindFileUpZone, formatBytes } from '../core/fileup.js';
import { enforceOsGateOrRedirect, detectOperatingSystem } from '../security/os-gate.js';
import { hasAttempted } from '../core/attempt-lock.js';
import { saveStudentSession } from '../core/session-store.js';
import { computePasswordHash } from '../crypto/hashing.js';
import { buildTestPayload } from '../parser/payload-builder.js';
import { parseCsv } from '../crypto/csv-parser.js';

function registerOfflineWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

async function fetchHostedText(fileName) {
  const url = `${CONFIG.TEST_BASE_URL}${fileName}?t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Unable to load ${fileName} (HTTP ${res.status}). Please try again.`);
  return res.text();
}

async function loadHostedTest() {
  let questionsText;
  let answersText;
  try {
    [questionsText, answersText] = await Promise.all([
      fetchHostedText(CONFIG.QUESTIONS_FILE),
      fetchHostedText(CONFIG.ANSWERS_FILE)
    ]);
  } catch (err) {
    throw new Error(
      err.message && err.message.startsWith('Unable to load')
        ? err.message
        : 'Could not load the test. Check your internet connection and try again.'
    );
  }
  return buildTestPayload(questionsText, answersText, CONFIG.DEFAULT_WEBHOOK_URL);
}

function initAuthPage() {
  if (!enforceOsGateOrRedirect()) return;
  registerOfflineWorker();

  const osStatus = detectOperatingSystem();
  const osBadge = document.getElementById('os-status-badge');
  if (osBadge) {
    osBadge.textContent = `Verified Device: ${osStatus.osName}`;
    osBadge.classList.add('badge-verified');
  }

  const form = document.getElementById('student-login-form');
  const rollInput = document.getElementById('roll-number');
  const passInput = document.getElementById('student-password');
  const errorBox = document.getElementById('auth-error');
  const submitBtn = document.getElementById('login-submit-btn');

  const csvDropzone = document.getElementById('auth-csv-dropzone');
  const csvFileInput = document.getElementById('auth-csv-file');
  const csvStatusBox = document.getElementById('auth-csv-status');
  const csvStatusText = document.getElementById('auth-csv-status-text');
  const csvClearBtn = document.getElementById('auth-csv-clear');

  let localCsvText = null;

  if (!form) return;

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  };

  const clearError = () => {
    errorBox.textContent = '';
    errorBox.hidden = true;
  };

  bindFileUpZone({
    zoneEl: csvDropzone,
    inputEl: csvFileInput,
    acceptExtensions: ['.csv'],
    onFileLoaded: (text, file) => {
      clearError();
      const parsed = parseCsv(text);
      if (parsed.length === 0) {
        showError('The uploaded CSV file has no student rows.');
        return;
      }
      localCsvText = text;
      if (csvStatusText) {
        csvStatusText.textContent = `Loaded ${file.name} (${formatBytes(file.size)}, ${parsed.length} student${parsed.length === 1 ? '' : 's'})`;
      }
      if (csvStatusBox) csvStatusBox.hidden = false;
    },
    onError: (msg) => showError(msg)
  });

  if (csvClearBtn) {
    csvClearBtn.addEventListener('click', () => {
      localCsvText = null;
      if (csvFileInput) csvFileInput.value = '';
      if (csvStatusBox) csvStatusBox.hidden = true;
      clearError();
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const rollNumber = rollInput.value.trim();
    const password = passInput.value.trim();

    if (!rollNumber || !password) {
      showError('Please enter both your Roll Number and Unique Password.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Verifying...';

    try {
      let csvText = localCsvText;
      if (!csvText) {
        const response = await fetch(CONFIG.DATA_CSV_PATH);
        if (!response.ok) {
          throw new Error(`Unable to load student roster (HTTP ${response.status}).`);
        }
        csvText = await response.text();
      }

      const records = parseCsv(csvText);

      const student = records.find(
        (r) => String(r.roll_number || '').trim().toLowerCase() === rollNumber.toLowerCase()
      );

      if (!student) {
        showError('Roll Number not found. Please check your credentials.');
        return;
      }

      const computedHash = await computePasswordHash(rollNumber, password);
      if (computedHash !== String(student.password_hash || '').trim().toLowerCase()) {
        showError('Invalid password for this Roll Number.');
        return;
      }

      const testPayload = await loadHostedTest();

      if (hasAttempted(testPayload.testId, rollNumber)) {
        showError(
          `You have already completed "${testPayload.title}" on this browser. Re-entry is locked.`
        );
        return;
      }

      saveStudentSession({
        rollNumber,
        studentName: student.student_name || `Student ${rollNumber}`,
        authenticatedAt: new Date().toISOString(),
        osName: osStatus.osName,
        test: testPayload
      });

      window.location.href = './index.html';
    } catch (err) {
      showError(err.message || 'Authentication failed. Please try again.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Unlock Exam';
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAuthPage);
} else {
  initAuthPage();
}
