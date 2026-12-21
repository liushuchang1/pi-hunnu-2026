import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { parseReviews, computeStats } from "../../src/data.ts";
import { mineInsights } from "../../src/insights.ts";
import { generateReport } from "../../src/report.ts";
import { analyzeSentiment } from "../../src/sentiment.ts";
import type { ImportResult, ReviewAnalysis } from "../../src/types.ts";
import manual from "../../test/fixtures/sentiment-manual.json" with { type: "json" };
import manualResults from "../../test/fixtures/sentiment-live.json" with { type: "json" };
import regression from "../../test/fixtures/sentiment-regression.json" with { type: "json" };
import regressionResults from "../../test/fixtures/sentiment-regression-live.json" with { type: "json" };

export class Invalid extends Error {}
type Data = Extract<ImportResult, { ok: true }>;
export type Source = "sample" | "demo" | "history" | "attached" | "local" | "none";
export interface Dataset {
  key: string;
  name: string;
  data: Data;
  rows: Map<string, ReviewAnalysis>;
  source: Source;
  localIds: Set<string>;
}
export function parseFile(text: string, name: string): Data {
  if (!/\.(json|csv)$/i.test(name)) throw new Invalid("请选择 CSV 或 JSON 文件。");
  const data = parseReviews(text, /\.json$/i.test(name) ? "json" : "csv");
  if (!data.ok) throw new Invalid((data.error.line ? `第 ${data.error.line} 行 · ` : "") + data.error.message);
  if (data.reviews.length > 3000) throw new Invalid("一次最多读取 3,000 条评论，请分批导入。");
  return data;
}

function dataset(data: Data, name: string, source: Source): Dataset {
  return { key: randomUUID(), name, data, source, rows: new Map(), localIds: new Set() };
}
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// Accept only the persisted ReviewAnalysis contract. Revalidate each successful row using #4.
export async function loadResults(set: Dataset, input: unknown) {
  if (!Array.isArray(input) || input.length === 0) throw new Invalid("分析结果应为非空的 ReviewAnalysis 数组。");
  const reviews = new Map(set.data.reviews.map((r) => [r.id, r]));
  const rows = new Map<string, ReviewAnalysis>();
  for (const [i, row] of input.entries()) {
    const msg = `分析结果第 ${i + 1} 条`;
    if (!isObj(row) || typeof row.reviewId !== "string") throw new Invalid(msg + "缺少 reviewId。");
    const review = reviews.get(row.reviewId);
    if (!review || rows.has(review.id)) throw new Invalid(msg + "对应的评论不存在或重复。");
    const id = review.id;
    if (row.status === "failed") {
      const code = row.code;
      if (
        (code !== "model-error" &&
          code !== "invalid-json" &&
          code !== "invalid-output" &&
          code !== "empty-content") ||
        typeof row.reason !== "string" ||
        !row.reason.trim()
      )
        throw new Invalid(msg + "缺少有效的失败代码或原因。");
      rows.set(id, { reviewId: id, status: "failed", code, reason: row.reason });
    } else {
      if (row.status !== "ok" || !Array.isArray(row.aspects)) throw new Invalid(msg + "状态或属性列表无效。");
      const aspects = row.aspects.map((item: unknown) => {
        if (!isObj(item) || item.reviewId !== id || typeof item.aspect !== "string")
          throw new Invalid(msg + "存在错误的证据归属或属性。");
        return { aspect: item.aspect, sentiment: item.sentiment, evidence: item.evidence };
      });
      const [validated] = await analyzeSentiment([review], async () => JSON.stringify({ reviewId: id, aspects }));
      if (validated.status !== "ok") throw new Invalid(msg + "的属性、情感或原文证据无效。");
      rows.set(id, validated);
    }
  }
  set.rows = rows;
}

export async function getDemo(archive?: string) {
  if (!archive) {
    // Show the checked-in model outputs, never the expected labels.
    const input = [...manual, ...regression].map(({ review }) => review);
    const set = dataset(parseFile(JSON.stringify(input), "samples.json"), "合成样例", "sample");
    await loadResults(set, [...manualResults, ...regressionResults]);
    return set;
  }
  const csv = process.env.CI_DEMO_CSV || resolve(import.meta.dirname, "../../../../datasets/demo/beauty_demo.csv");
  const data = parseFile(await readFile(csv, "utf8"), "beauty_demo.csv");
  const set = dataset(data, "beauty_demo.csv", "demo");
  const fileText = (file: string) => readFile(resolve(archive, file), "utf8");
  const [raw, original, audit] = await Promise.all(
    ["deepseek-demo-after-5.json", "deepseek-demo-input.json", "最终审计摘要.json"].map(fileText),
  );
  const meta = JSON.parse(audit);
  if (
    !isObj(meta) || meta.model !== "deepseek-v4-pro" ||
    createHash("sha256").update(raw).digest("hex") !== meta.finalFileSHA256
  ) throw new Invalid("归档模型或结果文件摘要不匹配。");
  const input = parseFile(original, "deepseek-demo-input.json");
  const originals = new Map(input.reviews.map((r) => [r.id, r]));
  if (
    originals.size !== data.reviews.length ||
    data.reviews.some(
      (r) => originals.get(r.id)?.content !== r.content || originals.get(r.id)?.productId !== r.productId,
    )
  ) throw new Invalid("归档评论与演示集不匹配。");
  await loadResults(set, JSON.parse(raw));
  if (set.rows.size !== data.reviews.length) throw new Invalid("归档缺少评论结果。");
  return set;
}
export async function fromUpload(body: Record<string, unknown>, demo: Dataset) {
  if (typeof body.name !== "string" || typeof body.text !== "string") throw new Invalid("请选择评论文件。");
  const name = body.name.split(/[\\/]/).pop()!.slice(-150);
  const set = dataset(parseFile(body.text, name), name, "none");
  if (body.results !== undefined) {
    await loadResults(set, body.results);
    set.source = "attached";
  } else {
    const known = new Map(demo.data.reviews.map((r) => [r.id, r]));
    for (const r of set.data.reviews) {
      const original = known.get(r.id),
        row = demo.rows.get(r.id);
      if (row && original?.content === r.content && original.productId === r.productId) set.rows.set(r.id, row);
    }
    if (set.rows.size) set.source = demo.source === "sample" ? "sample" : "history";
  }
  return set;
}

export async function summarize(set: Dataset, product = "", rating = 0) {
  const reviews = set.data.reviews.filter(
    (r) => (!product || r.productId === product) && (!rating || rating === r.rating),
  );
  const rows = reviews.flatMap((r) => set.rows.get(r.id) ?? []);
  const stats = computeStats(reviews);
  const data: Data = { reviews, stats, warnings: set.data.warnings, ok: true };
  const result = await mineInsights(reviews, rows);
  const localCount = rows.filter((r) => set.localIds.has(r.reviewId)).length;
  const source = localCount && localCount === rows.length ? "local" : set.source;
  const label = {
    none: "仅基础统计",
    local: "本地 Qwen3-4B",
    attached: "导入的分析结果",
    sample: "合成样例 · 历史模型结果",
    demo: "DeepSeek V4 Pro 历史回放",
    history: "DeepSeek V4 Pro 历史回放",
  }[source];
  const origin = localCount && localCount < rows.length ? label + " + 本地 Qwen3-4B" : label;
  const scope = [product && reviews[0]?.productName, rating && rating + " 星"].filter(Boolean).join(" · ");
  const title = [set.name, scope, origin].filter(Boolean).join(" · ");
  let report = "",
    notice = "";
  if (result.analyzedReviews) {
    try {
      report = generateReport(data, result, title);
      if (scope) report += "\n> 导入警告按原始文件统计，其他数据按当前筛选范围统计。\n";
    } catch (e) {
      notice = e instanceof Error ? e.message : "生成报告失败";
    }
  }
  const productList = new Map<string, { id: string; name: string; count: number }>();
  for (const r of set.data.reviews) {
    const p = productList.get(r.productId) ?? { id: r.productId, name: r.productName, count: 0 };
    p.count++;
    productList.set(p.id, p);
  }
  return {
    key: set.key,
    name: set.name,
    source,
    origin,
    total: set.data.stats.total,
    products: [...productList.values()],
    reviews,
    rows,
    stats,
    warnings: data.warnings,
    result,
    report,
    notice,
  };
}
export type Summary = Awaited<ReturnType<typeof summarize>>;
