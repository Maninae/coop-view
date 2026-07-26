/** Encrypt the private site assets for the password-gated public demo.
 *
 * Reads assets-private/{site-config.json, ground.jpg}, encrypts each with a
 * passphrase, writes public/assets-encrypted/*.enc (safe to commit: without
 * the passphrase they reveal nothing).
 *
 * Blob format + KDF must mirror src/site/crypto.ts exactly:
 *   salt(16) | iv(12) | AES-256-GCM ciphertext, PBKDF2-SHA256 600k rounds.
 *
 * Usage: COOP_PASSPHRASE='...' node tools/encrypt-assets.mjs
 */
import { webcrypto } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PBKDF2_ITERATIONS = 600_000
const REPO_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PRIVATE_DIR = path.join(REPO_ROOT, 'assets-private')
const OUT_DIR = path.join(REPO_ROOT, 'public', 'assets-encrypted')

const passphrase = process.env.COOP_PASSPHRASE
if (!passphrase || passphrase.length < 12) {
  console.error('set COOP_PASSPHRASE (12+ chars); it is never stored in the repo')
  process.exit(1)
}

async function encryptFile(name) {
  const plaintext = await readFile(path.join(PRIVATE_DIR, name))
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))
  const passwordKey = await webcrypto.subtle.importKey(
    'raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  const aesKey = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    passwordKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const ciphertext = new Uint8Array(
    await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, plaintext))
  const blob = Buffer.concat([Buffer.from(salt), Buffer.from(iv), Buffer.from(ciphertext)])
  await writeFile(path.join(OUT_DIR, `${name}.enc`), blob)
  console.log(`encrypted ${name} -> ${name}.enc (${blob.length} bytes)`)
}

await mkdir(OUT_DIR, { recursive: true })
await encryptFile('site-config.json')
await encryptFile('ground.jpg')
console.log('done; commit public/assets-encrypted/, never the passphrase')
