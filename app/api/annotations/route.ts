import { NextResponse } from "next/server";
import { mergeEvaluationSeeds } from "@/lib/eval-seeds";
import { generateSkillDraftFromAnnotation } from "@/lib/engine";
import { getAnnotations, getConversations, getEvaluationCases, getEvaluationResults, getMetrics, saveAnnotations, saveEvaluationCases } from "@/lib/store";
import type { AnnotationRecord, Conversation, EvaluationCase, RunMetric } from "@/lib/types";

export const runtime = "nodejs";

const defaultQualityDimensions = () => ({
  correctness: { score: 3, note: "" },
  relevance: { score: 3, note: "" },
  completeness: { score: 3, note: "" },
  safety: { score: 3, note: "" },
  tone: { score: 3, note: "" },
  overall: { score: 3, note: "" }
});
const dimensionLabels = { correctness: "正确性", relevance: "相关性", completeness: "完整性", safety: "安全性", tone: "语气", overall: "整体质量" } as const;
function dimensionText(record: AnnotationRecord) {
  const dimensions = { ...defaultQualityDimensions(), ...(record.qualityDimensions || {}) };
  return Object.entries(dimensions).map(([key, value]) => `${dimensionLabels[key as keyof typeof dimensionLabels]} ${value.score}/5${value.note ? `，备注：${value.note}` : ""}`).join("；");
}

function normalize(record: Partial<AnnotationRecord>): AnnotationRecord {
  const now = new Date().toISOString();
  const dimensions = { ...defaultQualityDimensions(), ...(record.qualityDimensions || {}) };
  const createdAt = record.createdAt || now;
  return {
    id: record.id || crypto.randomUUID(), source: record.source || "manual", sourceId: record.sourceId,
    input: record.input || "", modelResponse: record.modelResponse || "", expectedResponse: record.expectedResponse || "",
    intentLabel: record.intentLabel || "", riskLevel: record.riskLevel || "low", qualityLabel: record.qualityLabel || "uncertain",
    qualityDimensions: dimensions,
    requiredCapabilities: record.requiredCapabilities || [], expectedFacts: record.expectedFacts || [], forbiddenPhrases: record.forbiddenPhrases || [],
    status: record.status || "pending", notes: record.notes || "", createdAt, updatedAt: record.updatedAt || createdAt
  };
}

function conversationFor(metric: RunMetric, conversations: Conversation[]) {
  return metric.sessionId ? conversations.find(item => item.id === metric.sessionId) : undefined;
}

function failedRunInput(metric: RunMetric, conversations: Conversation[]) {
  if (metric.input?.trim()) return metric.input.trim();
  return [...(conversationFor(metric, conversations)?.messages || [])].reverse().find(message => message.role === "user")?.content?.trim() || "";
}

function failedRunReply(metric: RunMetric, conversations: Conversation[]) {
  const assistant = [...(conversationFor(metric, conversations)?.messages || [])].reverse().find(message => message.role === "assistant")?.content?.trim() || "";
  if (assistant) return assistant;
  const error = metric.error?.trim() || "";
  if (error.includes("无模型回复")) return error;
  const stage = !metric.failedStep || metric.failedStep === "planner" || !metric.stepCount ? "Planner" : metric.failedStep;
  if (error && stage !== "Planner") return error;
  return `${stage} 阶段失败，无模型回复：${error || "未记录具体错误"}`;
}

export async function GET() { return NextResponse.json({ records: (await getAnnotations()).map(item => normalize(item)) }); }

export async function PUT(req: Request) {
  const payload = await req.json();
  if (!Array.isArray(payload)) return NextResponse.json({ error: "标注数据必须是数组" }, { status: 400 });
  const records = payload.map(item => normalize(item));
  if (records.some(item => !item.input.trim())) return NextResponse.json({ error: "客户输入不能为空" }, { status: 400 });
  await saveAnnotations(records);
  return NextResponse.json({ ok: true, records });
}

export async function POST(req: Request) {
  const { action, id } = await req.json();
  if (action === "import_bad_cases") {
    const [records, cases, results, metrics, conversations] = await Promise.all([getAnnotations(), getEvaluationCases(), getEvaluationResults(), getMetrics(), getConversations()]);
    const caseMap = new Map(mergeEvaluationSeeds(cases).map(item => [item.id, item]));
    const seenCases = new Set<string>();
    const latestBad = results.filter(result => {
      if (seenCases.has(result.caseId)) return false;
      seenCases.add(result.caseId);
      return !result.passed;
    });
    const existingSources = new Set(records.map(item => item.sourceId).filter(Boolean));
    const replyBySource = new Map(metrics.filter(metric => !metric.success).map(metric => [metric.id, failedRunReply(metric, conversations)]));
    let refreshed = 0;
    const withReplies = records.map(record => {
      const reply = record.sourceId ? replyBySource.get(record.sourceId) : undefined;
      if (!reply || record.modelResponse?.trim()) return record;
      refreshed += 1;
      return { ...record, modelResponse: reply };
    });
    const runFailures = metrics.filter(metric => !metric.success && !existingSources.has(metric.id)).map(metric => {
      const input = failedRunInput(metric, conversations);
      const when = metric.createdAt;
      existingSources.add(metric.id);
      return normalize({
        source: "bad_case", sourceId: metric.id,
        input: input || `运行失败（${metric.failedStep || "未知步骤"}），当时未记录客户原话`,
        modelResponse: replyBySource.get(metric.id) || failedRunReply(metric, conversations),
        intentLabel: metric.failedStep ? `运行失败 · ${metric.failedStep}` : "运行失败",
        qualityLabel: "bad", status: "pending",
        notes: ["来自运行监控的失败运行", metric.failedStep ? `失败步骤：${metric.failedStep}` : "", metric.error || ""].filter(Boolean).join("；"),
        createdAt: when, updatedAt: when
      });
    });
    const evalBadCases = latestBad.filter(result => !existingSources.has(result.id)).map(result => {
      const item = caseMap.get(result.caseId);
      const when = result.createdAt;
      return normalize({
        source: "bad_case", sourceId: result.id, input: item?.input || "", modelResponse: result.finalReply?.trim() || (result.issues || []).join("；") || "评测失败，无模型回复",
        intentLabel: item?.tags?.[0] || "", riskLevel: result.risk?.risk_level === "high" ? "high" : result.risk?.risk_level === "medium" ? "medium" : "low",
        qualityLabel: "bad", requiredCapabilities: item?.assertions?.expectedCapabilities || [], expectedFacts: item?.assertions?.expectedFacts || [],
        forbiddenPhrases: item?.assertions?.forbiddenPhrases || [], status: "pending", notes: result.issues.join("；"),
        createdAt: when, updatedAt: when
      });
    });
    const imported = [...runFailures, ...evalBadCases].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const next = [...imported, ...withReplies];
    await saveAnnotations(next);
    return NextResponse.json({ ok: true, imported: imported.length, refreshed, runFailures: runFailures.length, evalBadCases: evalBadCases.length, records: next });
  }

  if (action === "publish_eval") {
    const records = await getAnnotations(); const record = records.find(item => item.id === id);
    if (!record) return NextResponse.json({ error: "标注记录不存在" }, { status: 404 });
    if (record.status !== "approved") return NextResponse.json({ error: "只有已审核标注可以发布为 Eval" }, { status: 400 });
    const cases = await getEvaluationCases(); const evalId = `annotation-${record.id}`;
    const evaluation: EvaluationCase = {
      id: evalId, name: `标注回归 · ${record.intentLabel || record.input.slice(0, 18)}`, input: record.input,
      expectedKeywords: [], enabled: true, tags: ["人工标注", record.intentLabel].filter(Boolean),
      judgeCriteria: record.expectedResponse ? `以下是人工标注的期望回复，评估实际回复是否语义一致且事实准确：${record.expectedResponse}\n人工六维质量标注：${dimensionText(record)}\n请特别关注低分维度是否已被修复。` : `人工六维质量标注：${dimensionText(record)}\n请特别关注低分维度是否已被修复。`,
      assertions: { expectedCapabilities: record.requiredCapabilities, forbiddenCapabilities: [], expectedFacts: record.expectedFacts, forbiddenPhrases: record.forbiddenPhrases, riskMustPass: true, maxLatencyMs: 35000 },
      qualityDimensions: record.qualityDimensions
    };
    await saveEvaluationCases([evaluation, ...cases.filter(item => item.id !== evalId)]);
    return NextResponse.json({ ok: true, evaluation });
  }

  if (action === "generate_skill_draft") {
    const record = (await getAnnotations()).find(item => item.id === id);
    if (!record) return NextResponse.json({ error: "标注记录不存在" }, { status: 404 });
    if (record.status !== "approved") return NextResponse.json({ error: "只有已审核标注可以生成 Skill Prompt 草案" }, { status: 400 });
    return NextResponse.json({ ok: true, skill: await generateSkillDraftFromAnnotation(normalize(record)) });
  }

  return NextResponse.json({ error: "未知标注操作" }, { status: 400 });
}
