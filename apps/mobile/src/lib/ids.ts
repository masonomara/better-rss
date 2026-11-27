import { uuidV4 } from '@better-rss/core/uuid.ts';

export const newId = (): string => uuidV4(crypto.getRandomValues(new Uint8Array(16)));
