/**
 * Discord Webhook HTTP transport with offline short-circuit, rate-limit backoff,
 * and Service Worker relay support.
 */

import { CONFIG } from '../core/config.js';
import {
  enqueueAlert,
  getQueuedAlerts,
  removeQueuedAlert,
  updateQueuedAlertAttempts
} from './alert-queue.js';

async function postWebhookOnce(webhookUrl, payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.DISCORD.REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
      keepalive: true
    });

    if (response.status === 429) {
      const retryData = await response.json().catch(() => ({}));
      const err = new Error('Rate limited (429)');
      err.retryAfterMs = Math.ceil((retryData.retry_after || 2) * 1000);
      throw err;
    }

    if (!response.ok) throw new Error(`Discord HTTP ${response.status}`);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

function notifyServiceWorkerQueue(webhookUrl, payload) {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
    try {
      navigator.serviceWorker.controller.postMessage({
        type: 'QUEUE_DISCORD_WEBHOOK',
        webhookUrl,
        payload
      });
    } catch {
      // Ignore SW messaging failures
    }
  }
}

export async function sendDiscordPayload(webhookUrl, payload, { queueOnFail = true, type = 'submission' } = {}) {
  const cleanUrl = String(webhookUrl || '').trim();
  if (!cleanUrl || !cleanUrl.startsWith('https://')) {
    return { ok: false, error: 'Invalid or missing Discord Webhook URL.' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (queueOnFail) {
      enqueueAlert(cleanUrl, payload, type);
      notifyServiceWorkerQueue(cleanUrl, payload);
    }
    return { ok: false, queued: true, error: 'Device is offline. Queued for automatic delivery.' };
  }

  let lastError = null;
  for (let attempt = 1; attempt <= CONFIG.DISCORD.MAX_RETRIES; attempt += 1) {
    try {
      await postWebhookOnce(cleanUrl, payload);
      return { ok: true };
    } catch (err) {
      lastError = err;
      if (attempt < CONFIG.DISCORD.MAX_RETRIES) {
        const delay = err.retryAfterMs || CONFIG.DISCORD.RETRY_BASE_DELAY_MS * attempt;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  if (queueOnFail) {
    enqueueAlert(cleanUrl, payload, type);
    notifyServiceWorkerQueue(cleanUrl, payload);
  }

  return { ok: false, queued: queueOnFail, error: lastError?.message || 'Failed to reach Discord.' };
}

export async function flushPendingDiscordQueue() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, remaining: getQueuedAlerts().length };
  }

  const queue = getQueuedAlerts();
  if (queue.length === 0) return { sent: 0, remaining: 0 };

  let sent = 0;
  for (const item of queue) {
    const res = await sendDiscordPayload(item.webhookUrl, item.payload, {
      queueOnFail: false,
      type: item.type
    });
    if (res.ok) {
      removeQueuedAlert(item.id);
      sent += 1;
    } else {
      updateQueuedAlertAttempts(item.id, (item.attempts || 0) + 1);
    }
  }
  return { sent, remaining: getQueuedAlerts().length };
}
