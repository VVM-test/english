/**
 * Discord Embed builder for High-Priority Security / DevTools Alerts.
 */

import { CONFIG } from '../core/config.js';
import { formatSneakOutLog, truncate } from './embed-utils.js';

export function buildSecurityAlertEmbed({
  testTitle,
  studentName,
  rollNumber,
  violationReason,
  sneakOutCount,
  sneakOutLog,
  investigationData
}) {
  const dev = investigationData?.device || {};
  const net = investigationData?.network || {};

  return {
    username: 'VVMG Security Sentinel',
    embeds: [
      {
        title: `SECURITY / DEVTOOLS INVESTIGATION ALERT`,
        description: `Immediate security trigger detected during active exam session.`,
        color: CONFIG.DISCORD.COLORS.SECURITY_ALERT,
        timestamp: new Date().toISOString(),
        fields: [
          {
            name: 'Student & Exam',
            value: `**Name:** ${studentName || 'Unknown'}\n**Roll No:** ${rollNumber || 'Unknown'}\n**Test:** ${truncate(testTitle || 'Active Exam', 150)}`,
            inline: true
          },
          {
            name: 'Violation Trigger',
            value: `**Trigger:** ${violationReason}\n**Time:** ${dev.localTime || new Date().toLocaleString()}\n**Sneak-Outs:** ${sneakOutCount ?? 0}`,
            inline: true
          },
          {
            name: 'Network & IP Telemetry',
            value: truncate(
              `**IP:** ${net.ip} (${net.provider})\n**Location:** ${net.location} (${net.zip})\n**ISP/Org:** ${net.isp} / ${net.org}\n**AS:** ${net.as}\n**Flags:** Mobile=${net.mobile} | Proxy=${net.proxy} | Hosting=${net.hosting}`,
              1000
            ),
            inline: false
          },
          {
            name: 'Device & Browser Diagnostics',
            value: truncate(
              `**Platform:** ${dev.platform} (UA-CH: ${dev.uaDataPlatform}, Mobile: ${dev.uaDataMobile})\n**Brands:** ${dev.uaDataBrands}\n**Hardware:** ${dev.hardwareConcurrency} cores | ${dev.deviceMemory} GB RAM | Touch: ${dev.maxTouchPoints}\n**Display:** Screen ${dev.screenResolution} @${dev.devicePixelRatio}x | Viewport ${dev.viewportSize}\n**WebGL:** ${dev.webglVendor} — ${dev.webglRenderer}\n**Timezone/Lang:** ${dev.timezone} / ${dev.language}\n**Connection:** ${dev.connectionType} (${dev.connectionDownlink}, RTT ${dev.connectionRtt})`,
              1000
            ),
            inline: false
          },
          {
            name: 'Sneak-Out Log So Far',
            value: `\`\`\`\n${formatSneakOutLog(sneakOutLog)}\n\`\`\``,
            inline: false
          },
          {
            name: 'Full User-Agent',
            value: `\`${truncate(dev.userAgent, 950)}\``,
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
