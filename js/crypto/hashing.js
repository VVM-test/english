/**
 * SHA-256 password hashing helper.
 */

import { bufferToHex } from './encoding.js';

export async function computePasswordHash(rollNumber, password) {
  const input = `${String(rollNumber).trim().toLowerCase()}:${String(password).trim()}`;
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bufferToHex(digest);
}
