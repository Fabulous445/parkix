/**
 * Cryptographic Password Hashing & Verification
 * Standard: PBKDF2 with HMAC-SHA256, 100,000 iterations, 128-bit random salt
 * Uses native Web Crypto API (SubtleCrypto)
 */

function getCryptoSubtle(): SubtleCrypto {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle
  }
  throw new Error('Web Crypto API (crypto.subtle) is not supported in this environment.')
}

function getRandomValues(array: Uint8Array): Uint8Array {
  if (typeof window !== 'undefined' && window.crypto) {
    return window.crypto.getRandomValues(array)
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    return globalThis.crypto.getRandomValues(array)
  }
  for (let i = 0; i < array.length; i++) {
    array[i] = Math.floor(Math.random() * 256)
  }
  return array
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBytes(hex: string): Uint8Array {
  const cleanHex = hex.trim()
  const bytes = new Uint8Array(cleanHex.length / 2)
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16)
  }
  return bytes
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Derives a PBKDF2-HMAC-SHA256 hash from a plaintext password and salt
 */
async function derivePbkdf2Hash(password: string, salt: Uint8Array, iterations = 100_000): Promise<string> {
  const subtle = getCryptoSubtle()
  const enc = new TextEncoder()
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256 // 256 bits = 32 bytes
  )

  return bytesToHex(new Uint8Array(derivedBits))
}

/**
 * Hashes a plaintext password using a new 128-bit random salt (or existing salt during verification)
 * Returns format: pbkdf2$100000$<saltHex>$<hashHex>
 */
export async function hashPassword(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex ? hexToBytes(saltHex) : getRandomValues(new Uint8Array(16))
  const iterations = 100_000
  const hashHex = await derivePbkdf2Hash(password, salt, iterations)
  const finalSaltHex = bytesToHex(salt)
  return `pbkdf2$${iterations}$${finalSaltHex}$${hashHex}`
}

/**
 * Verifies a plaintext password against a stored hash string.
 * Supports transparent auto-upgrade for legacy unhashed passwords.
 */
export async function verifyPassword(password: string, storedHashOrPlain: string): Promise<boolean> {
  if (!storedHashOrPlain) return false

  // Legacy plain text password (for transparent backward compatibility migration)
  if (!storedHashOrPlain.startsWith('pbkdf2$')) {
    return password === storedHashOrPlain
  }

  const parts = storedHashOrPlain.split('$')
  if (parts.length !== 4) return false

  const iterations = parseInt(parts[1], 10) || 100_000
  const saltHex = parts[2]
  const expectedHashHex = parts[3]

  const salt = hexToBytes(saltHex)
  const computedHashHex = await derivePbkdf2Hash(password, salt, iterations)

  return timingSafeEqual(computedHashHex, expectedHashHex)
}
