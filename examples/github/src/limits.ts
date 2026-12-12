import { ApiError } from "./errors.ts";

const perMinute = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 60);
const windows = new Map<string, { start: number; count: number }>();

// Counts are kept in memory, so each server instance limits on its own. Use a shared store such as Redis when running several instances.
export function rateLimit(caller: string): void {
  const now = Date.now();
  const window = windows.get(caller);
  if (!window || now - window.start >= 60_000) {
    if (windows.size > 10_000) windows.clear();
    windows.set(caller, { start: now, count: 1 });
    return;
  }
  window.count += 1;
  if (window.count > perMinute) {
    const wait = Math.ceil((window.start + 60_000 - now) / 1000);
    throw new ApiError(429, `Rate limit of ${perMinute} calls per minute reached. Retry in ${wait} seconds.`);
  }
}
