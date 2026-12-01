/** Password check against a stored PBKDF2 hash. The plaintext password is never stored. */

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const fromHex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)))

export async function derive(user, password, saltHex, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${user.trim().toLowerCase()}\n${password}`), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256)
  return hex(bits)
}

export async function verifyLogin({ user, password, expectedUser, salt, hash, iterations }) {
  const actual = await derive(user, password, salt, iterations)
  let diff = actual.length ^ hash.length
  for (let i = 0; i < Math.min(actual.length, hash.length); i++) diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0 && user.trim().toLowerCase() === expectedUser.toLowerCase()
}

/** Seconds a client must wait after `failures` wrong attempts (1, 2, 4 … capped at 30). */
export const lockoutSeconds = (failures) => (failures <= 0 ? 0 : Math.min(30, 2 ** (failures - 1)))
