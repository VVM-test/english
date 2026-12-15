/**
 * Persistent offline queue for Discord webhook payloads.
 */

import { getLocal, setLocal } from '../core/storage-adapter.js';

const QUEUE_KEY = 'pending_discord_alerts';

export function getQueuedAlerts() {
  const list = getLocal(QUEUE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function enqueueAlert(webhookUrl, payload, type = 'alert') {
  const queue = getQueuedAlerts();
  const item = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    webhookUrl,
    payload,
    type,
    createdAt: new Date().toISOString(),
    attempts: 0
  };
  queue.push(item);
  setLocal(QUEUE_KEY, queue);
  return item;
}

export function removeQueuedAlert(id) {
  const queue = getQueuedAlerts().filter((item) => item.id !== id);
  setLocal(QUEUE_KEY, queue);
}

export function updateQueuedAlertAttempts(id, attempts) {
  const queue = getQueuedAlerts().map((item) =>
    item.id === id ? { ...item, attempts, lastAttemptAt: new Date().toISOString() } : item
  );
  setLocal(QUEUE_KEY, queue);
}
