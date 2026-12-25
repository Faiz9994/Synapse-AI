type Bucket = { timestamps: number[]; lastSeen: number };

const buckets = new Map<string, Bucket>();
const CLEANUP_AFTER_MS = 10 * 60_000;

export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (buckets.size > 10_000) {
    for (const [bucketKey, bucket] of buckets) {
      if (now - bucket.lastSeen > CLEANUP_AFTER_MS) buckets.delete(bucketKey);
    }
    while (buckets.size > 10_000) buckets.delete(buckets.keys().next().value as string);
  }
  const bucket = buckets.get(key) ?? { timestamps: [], lastSeen: now };
  bucket.timestamps = bucket.timestamps.filter((timestamp) => now - timestamp < windowMs);
  bucket.lastSeen = now;
  if (bucket.timestamps.length >= limit) {
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - bucket.timestamps[0])) / 1000)) };
  }
  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function requestRateKey(request: Request, scope: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
  return `${scope}:${ip}`;
}

export function rateLimitResponse(retryAfterSeconds: number) {
  return Response.json({ error: "Too many requests. Please wait and try again." }, {
    status: 429,
    headers: { "retry-after": String(retryAfterSeconds) },
  });
}
