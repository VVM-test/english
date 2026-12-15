/**
 * Web Crypto PBKDF2 + AES-GCM encryption and decryption for data.csv payloads.
 */

import { CONFIG } from '../core/config.js';
import { base64ToBytes, bytesToBase64 } from './encoding.js';

async function deriveAesKey(rollNumber, password, salt, usages) {
  const secret = `${String(rollNumber).trim().toLowerCase()}:${String(password).trim()}`;
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: CONFIG.CRYPTO.PBKDF2_ITERATIONS,
      hash: CONFIG.CRYPTO.HASH_ALGO
    },
    keyMaterial,
    {
      name: CONFIG.CRYPTO.CIPHER_ALGO,
      length: CONFIG.CRYPTO.KEY_LENGTH_BITS
    },
    false,
    usages
  );
}

export async function encryptRunningCode(payloadObj, rollNumber, password) {
  const salt = crypto.getRandomValues(new Uint8Array(CONFIG.CRYPTO.SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(CONFIG.CRYPTO.IV_BYTES));
  const aesKey = await deriveAesKey(rollNumber, password, salt, ['encrypt']);

  const encodedPayload = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: CONFIG.CRYPTO.CIPHER_ALGO, iv },
    aesKey,
    encodedPayload
  );

  return `${bytesToBase64(salt)}:${bytesToBase64(iv)}:${bytesToBase64(cipherBuffer)}`;
}

export async function decryptRunningCode(encryptedToken, rollNumber, password) {
  const parts = String(encryptedToken || '').trim().split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted test payload in data.csv.');
  }
  const [saltB64, ivB64, cipherB64] = parts;
  const salt = base64ToBytes(saltB64);
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(cipherB64);

  const aesKey = await deriveAesKey(rollNumber, password, salt, ['decrypt']);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: CONFIG.CRYPTO.CIPHER_ALGO, iv },
    aesKey,
    ciphertext
  );

  return JSON.parse(new TextDecoder().decode(plainBuffer));
}
