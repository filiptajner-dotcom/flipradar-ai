/**
 * Fixed-window rate limiting. Uses Redis (INCR + EXPIRE) when REDIS_URL is
 * set so limits hold across serverless instances; otherwise in-memory.
 */
type RedisLike = { incr(k: string): Promise<number>; expire(k: string, s: number): Promise<unknown> };

let redis: RedisLike | null | undefined;
async function getRedis(): Promise<RedisLike | null> {
  if (redis !== undefined) return redis;
  if (!process.env.REDIS_URL) return (redis = null);
  try {
    const mod = (await import("ioredis")) as unknown as { default: new (url: string, o: object) => RedisLike };
    redis = new mod.default(process.env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false });
  } catch {
    redis = null;
  }
  return redis;
}

const mem = new Map<string, { count: number; reset: number }>();

export const LIMITS = {
  default: { limit: 120, windowSec: 60 },
  ai: { limit: 20, windowSec: 60 },
  auth: { limit: 10, windowSec: 300 },
  upload: { limit: 30, windowSec: 300 },
} as const;

export async function rateLimit(key: string, bucket: keyof typeof LIMITS = "default"): Promise<{ ok: boolean; remaining: number; resetSec: number }> {
  const { limit, windowSec } = LIMITS[bucket];
  const window = Math.floor(Date.now() / 1000 / windowSec);
  const k = `rl:${bucket}:${key}:${window}`;
  const r = await getRedis();
  let count: number;
  if (r) {
    count = await r.incr(k);
    if (count === 1) await r.expire(k, windowSec + 1);
  } else {
    const e = mem.get(k);
    count = (e?.count ?? 0) + 1;
    mem.set(k, { count, reset: (window + 1) * windowSec });
    if (mem.size > 10_000) for (const [mk, v] of mem) if (v.reset * 1000 < Date.now()) mem.delete(mk);
  }
  return { ok: count <= limit, remaining: Math.max(0, limit - count), resetSec: (window + 1) * windowSec - Math.floor(Date.now() / 1000) };
}
