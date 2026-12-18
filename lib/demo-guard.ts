import { NextResponse } from "next/server";

type Bucket = {
  windowStarts: number[];
  dayKey: string;
  dayCount: number;
};

const buckets = new Map<string, Bucket>();

function envFlag(name: string, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  return value === "1" || value.toLowerCase() === "true" || value === "yes";
}

function envInt(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function isDemoMode() {
  return envFlag("DEMO_MODE", false);
}

/** When DEMO_MODE is on, admin config writes are blocked unless explicitly disabled. */
export function isDemoReadOnly() {
  if (!isDemoMode()) return false;
  if (process.env.DEMO_READ_ONLY === undefined || process.env.DEMO_READ_ONLY === "") return true;
  return envFlag("DEMO_READ_ONLY", true);
}

export function getDemoStatus() {
  return {
    enabled: isDemoMode(),
    readOnly: isDemoReadOnly(),
    rateLimitPerMinute: envInt("DEMO_RATE_LIMIT_PER_MIN", isDemoMode() ? 8 : 30),
    dailyQuotaPerIp: envInt("DEMO_DAILY_QUOTA_PER_IP", isDemoMode() ? 40 : 200)
  };
}

export function getClientIp(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "unknown";
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getBucket(ip: string) {
  const existing = buckets.get(ip);
  if (existing) return existing;
  const created: Bucket = { windowStarts: [], dayKey: todayKey(), dayCount: 0 };
  buckets.set(ip, created);
  return created;
}

/** Rate-limit + daily quota for LLM / expensive demo endpoints. Always on; tighter when DEMO_MODE=true. */
export function enforceDemoQuota(req: Request, cost = 1): NextResponse | null {
  const ip = getClientIp(req);
  const perMinute = envInt("DEMO_RATE_LIMIT_PER_MIN", isDemoMode() ? 8 : 30);
  const daily = envInt("DEMO_DAILY_QUOTA_PER_IP", isDemoMode() ? 40 : 200);
  const now = Date.now();
  const bucket = getBucket(ip);
  const day = todayKey();
  if (bucket.dayKey !== day) {
    bucket.dayKey = day;
    bucket.dayCount = 0;
  }
  bucket.windowStarts = bucket.windowStarts.filter(ts => now - ts < 60_000);
  if (bucket.windowStarts.length >= perMinute) {
    return NextResponse.json(
      { error: `请求过于频繁，请稍后再试（每分钟最多 ${perMinute} 次）。` },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }
  if (bucket.dayCount + cost > daily) {
    return NextResponse.json(
      { error: `今日体验额度已用完（每 IP 每天 ${daily} 次模型调用）。明天再来，或自行部署并配置自己的 API Key。` },
      { status: 429 }
    );
  }
  bucket.windowStarts.push(now);
  bucket.dayCount += cost;
  return null;
}

export function enforceDemoReadOnly(req: Request): NextResponse | null {
  if (!isDemoReadOnly()) return null;
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  return NextResponse.json(
    { error: "公开演示为只读模式：配置、Skill/Tool/数据写操作已禁用。请使用 /demo 体验对话，或自行部署关闭 DEMO_READ_ONLY。" },
    { status: 403 }
  );
}
