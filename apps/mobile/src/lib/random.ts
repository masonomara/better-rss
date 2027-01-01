import 'react-native-get-random-values';

declare const crypto: { getRandomValues<T extends Uint8Array>(array: T): T };

// Hermes has no Web Crypto; the import above installs crypto.getRandomValues.
// If it is ever missing, this throws rather than falling back to weaker randomness.
export const randomBytes = (length: number): Uint8Array => crypto.getRandomValues(new Uint8Array(length));
