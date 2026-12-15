/**
 * Discord Embed builder for Exam Submissions.
 */

import { CONFIG } from '../core/config.js';
import { formatSneakOutLog, truncate } from './embed-utils.js';

export function buildSubmissionEmbed({
  testTitle,
  studentName,
  rollNumber,
  googleEmail,
  score,
  total,
  percentage,
  correctCount,
  incorrectCount,
  unansweredCount,
  timeTakenFormatted,
  categoryBreakdown,
  selectedOptionsSummary,
  sneakOutCount,
  sneakOutLog,
  terminatedBySneakOut,
  deviceInfo
}) {
  const categoryLines =
    Object.entries(categoryBreakdown || {})
      .map(([cat, stats]) => `• **${cat}**: ${stats.correct} / ${stats.total}`)
      .join('\n') || 'N/A';

  const statusNote = terminatedBySneakOut
    ? 'AUTO-SUBMITTED (Max Sneak-Outs Reached)'
    : 'Normal Submission';

  const color =
    terminatedBySneakOut || sneakOutCount > 0
      ? CONFIG.DISCORD.COLORS.SUBMISSION_WARN
      : CONFIG.DISCORD.COLORS.SUBMISSION_PASS;

  return {
    username: 'VVMG Exam Reporter',
    embeds: [
      {
        title: `Exam Submission: ${truncate(testTitle, 200)}`,
        color,
        timestamp: new Date().toISOString(),
        fields: [
          {
            name: 'Student',
            value: `**Name:** ${studentName}\n**Roll No:** ${rollNumber}\n**Email:** ${googleEmail ? truncate(googleEmail, 100) : 'Not shared'}\n**Status:** ${statusNote}`,
            inline: true
          },
          {
            name: 'Score Summary',
            value: `**Score:** ${score} / ${total} (${percentage}%)\n**Correct:** ${correctCount} | **Wrong:** ${incorrectCount} | **Skipped:** ${unansweredCount}\n**Time Taken:** ${timeTakenFormatted}`,
            inline: true
          },
          {
            name: 'Category Breakdown',
            value: truncate(categoryLines, 1000),
            inline: false
          },
          {
            name: 'Selected Options (Audit)',
            value: `\`${truncate(selectedOptionsSummary, 950)}\``,
            inline: false
          },
          {
            name: `Sneak-Out Log (${sneakOutCount}/${CONFIG.MAX_SNEAK_OUTS})`,
            value: `\`\`\`\n${formatSneakOutLog(sneakOutLog)}\n\`\`\``,
            inline: false
          },
          {
            name: 'Verified Environment',
            value: truncate(
              `OS/Platform: ${deviceInfo.uaDataPlatform !== 'N/A' ? deviceInfo.uaDataPlatform : deviceInfo.platform}\nScreen: ${deviceInfo.screenResolution} | Viewport: ${deviceInfo.viewportSize}\nTimezone: ${deviceInfo.timezone} | Conn: ${deviceInfo.connectionType}\nUA: ${deviceInfo.userAgent}`,
              1000
            ),
            inline: false
          }
        ],
        footer: {
          text: `${CONFIG.INSTITUTION_NAME} • ${CONFIG.DEVELOPED_BY}`
        }
      }
    ]
  };
}
