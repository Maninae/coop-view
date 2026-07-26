/** WebCrypto decryption for the password-gated public demo.
 *
 *  Blob format (produced by tools/encrypt-assets.mjs):
 *    bytes 0..15   PBKDF2 salt
 *    bytes 16..27  AES-GCM IV
 *    bytes 28..    ciphertext (+ GCM tag)
 *
 *  Key derivation: PBKDF2-SHA256, PBKDF2_ITERATIONS rounds, AES-256-GCM.
 *  A wrong password surfaces as a rejected decrypt (GCM auth failure). */

export const PBKDF2_ITERATIONS = 600_000

const SALT_BYTES = 16
const IV_BYTES = 12

export async function decryptBlob(blob: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const salt = blob.slice(0, SALT_BYTES)
  const iv = blob.slice(SALT_BYTES, SALT_BYTES + IV_BYTES)
  const ciphertext = blob.slice(SALT_BYTES + IV_BYTES)

  const passwordKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ciphertext)
}
