import { NextResponse } from "next/server";
import { enforceDemoQuota } from "@/lib/demo-guard";
import { testSkill } from "@/lib/engine";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const limited = enforceDemoQuota(req, 1);
  if (limited) return limited;
  try {
    const { skill, input } = await req.json();
    return NextResponse.json(await testSkill(skill, input));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
