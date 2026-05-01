import { randomBytes } from "node:crypto";

const SSE_TOKEN_TTL_MS = 60_000;

interface SseTokenEntry {
  expiresAt: number;
}

const store = new Map<string, SseTokenEntry>();

function evict(): void {
  const now = Date.now();
  for (const [token, entry] of store) {
    if (entry.expiresAt <= now) {
      store.delete(token);
    }
  }
}

export function issueSseToken(): string {
  evict();
  const token = randomBytes(32).toString("hex");
  store.set(token, { expiresAt: Date.now() + SSE_TOKEN_TTL_MS });
  return token;
}

export function consumeSseToken(token: string): boolean {
  evict();
  const entry = store.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    store.delete(token);
    return false;
  }
  store.delete(token);
  return true;
}
