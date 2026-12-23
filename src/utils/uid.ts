/**
 * Unique IDs for entities created at runtime (pins, wires, labels, parts).
 *
 * `crypto.randomUUID()` is only exposed in secure contexts (HTTPS or
 * localhost), so deploying the app over plain HTTP on a LAN host makes it
 * undefined. `crypto.getRandomValues()` has no such restriction, so when
 * `randomUUID` is missing we build a version-4 UUID from random bytes —
 * same shape, same collision characteristics, works everywhere.
 */
export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  // Per RFC 4122 §4.4: set the version (4) and variant (10xx) bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return (
    hex.slice(0, 8) + '-' +
    hex.slice(8, 12) + '-' +
    hex.slice(12, 16) + '-' +
    hex.slice(16, 20) + '-' +
    hex.slice(20)
  )
}