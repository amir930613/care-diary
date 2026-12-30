import { fromBase64, toBase64 } from './blobs';

export interface Encrypted { format: 'care-diary-encrypted'; version: 1; iterations: number; salt: string; iv: string; data: string }
const ITERATIONS = 600_000;

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) throw new Error('Шифрование недоступно: откройте приложение по адресу https.');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(text: string, password: string): Promise<Encrypted> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { format: 'care-diary-encrypted', version: 1, iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

export async function decryptText(e: Encrypted, password: string): Promise<string> {
  if (!Number.isInteger(e.iterations) || e.iterations < 100_000 || e.iterations > 5_000_000) throw new Error('Файл копии повреждён.');
  const key = await deriveKey(password, fromBase64(e.salt), e.iterations);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(e.iv) }, key, fromBase64(e.data)));
  } catch {
    throw new Error('Неверный пароль или файл повреждён.');
  }
}
