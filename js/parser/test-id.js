/**
 * Deterministic test ID generator (FNV-1a) and question stem cleaner.
 */

export function computeTestId(title, questionCount) {
  const normalized = `${String(title || 'test').trim().toLowerCase()}::${questionCount}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `test_${(hash >>> 0).toString(16)}`;
}

export function cleanQuestionStem(rawStem) {
  const stem = String(rawStem || '').trim();
  return stem.replace(/^\[(?:[^\[\]]|\[[^\]]*\])*\]\s*/g, '').trim();
}
