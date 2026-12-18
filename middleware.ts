import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function flag(name: string, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  return value === "1" || value.toLowerCase() === "true" || value === "yes";
}

function isDemoReadOnly() {
  if (!flag("DEMO_MODE")) return false;
  if (process.env.DEMO_READ_ONLY === undefined || process.env.DEMO_READ_ONLY === "") return true;
  return flag("DEMO_READ_ONLY", true);
}

const allowedMutations = new Set(["/api/run", "/api/run/retry", "/api/ratings", "/api/handoff"]);

/** Public demo: block admin config writes; chat/ratings stay available. */
export function middleware(req: NextRequest) {
  if (!isDemoReadOnly()) return NextResponse.next();
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (allowedMutations.has(path)) return NextResponse.next();
  if (!path.startsWith("/api/")) return NextResponse.next();
  return NextResponse.json(
    { error: "公开演示为只读模式：配置与管理写操作已禁用。请使用 /demo 体验对话，或自行部署并关闭 DEMO_READ_ONLY。" },
    { status: 403 }
  );
}

export const config = { matcher: "/api/:path*" };
