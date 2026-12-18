import { NextResponse } from "next/server";
import { getDemoStatus } from "@/lib/demo-guard";
import { getAiStatus } from "@/lib/engine";
import { getPlanner, getSkills, getTools } from "@/lib/store";
export async function GET() {
  const [skills, tools, planner] = await Promise.all([getSkills(), getTools(), getPlanner()]);
  const ai = getAiStatus();
  // Never expose API keys. Only report whether a server-side key is configured.
  return NextResponse.json({
    ai: { configured: ai.configured, mode: ai.mode, model: ai.model, baseUrl: ai.baseUrl },
    demo: getDemoStatus(),
    planner: { name: planner.name, enabled: planner.enabled },
    skills: skills.filter(s => s.enabled),
    tools: tools.filter(t => t.enabled)
  });
}
