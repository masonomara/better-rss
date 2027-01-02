import 'react-native-get-random-values';

declare const crypto: { getRandomValues<T extends Uint8Array>(array: T): T };

// Hermes has no Web Crypto; the import above installs crypto.getRandomValues.
// If it is ever missing, this throws rather than falling back to weaker randomness.
export const randomBytes = (length: number): Uint8Array => crypto.getRandomValues(new Uint8Array(length));

/** A random (version 4) UUID, so rows created offline already have their final ID. */
export function newId(): string {
  const b = randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
