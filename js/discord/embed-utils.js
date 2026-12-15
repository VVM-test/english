/**
 * Shared Discord embed formatting utilities.
 */

export function truncate(str, maxLen = 1000) {
  const s = String(str || '');
  return s.length > maxLen ? `${s.slice(0, maxLen - 3)}...` : s;
}

export function formatSneakOutLog(sneakOutLog) {
  if (!Array.isArray(sneakOutLog) || sneakOutLog.length === 0) return 'None';
  const lines = sneakOutLog.map((entry, idx) => {
    const left = entry.leftLocal || entry.leftAt || '?';
    const returned = entry.returnedLocal || entry.returnedAt || 'Still away';
    const dur = entry.durationSeconds !== undefined ? `${entry.durationSeconds}s` : 'pending';
    return `#${idx + 1} Left ${left} -> Returned ${returned} (${dur})`;
  });
  return truncate(lines.join('\n'), 1000);
}
