// ConsumerInsight #6：从清洗结果和已校验的洞察生成中文 Markdown。
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, extname } from "node:path";
import { computeStats, type ImportResult, type ImportWarningCode } from "./data.ts";

// #5 合入前采用结构类型，避免运行时依赖其他分支。
interface Share {
	count: number;
	rate?: number;
}
export interface ReportInsights {
	totalReviews: number;
	analyzedReviews: number;
	failedReviews: number;
	coverageRate?: number;
	aspectStats: readonly {
		aspect: string;
		mentionCount: number;
		sentiments: Record<"positive" | "neutral" | "negative", Share>;
	}[];
	painPoints: readonly (Share & {
		rank: number;
		topic: string;
		need: string;
		suggestion: string;
		evidenceIds: readonly string[];
		evidence: readonly { reviewId: string; quote: string }[];
	})[];
	validationErrors: readonly { reviewId: string; reason: string }[];
	warnings: readonly string[];
}

const stars = [1, 2, 3, 4, 5] as const;
const labels: Record<ImportWarningCode, string> = {
	"blank-content": "正文为空",
	"noise-only-content": "清洗后为空",
	"duplicate-review": "重复记录或 ID",
	"duplicate-content": "商品内重复正文",
	"invalid-rating": "评分无效",
	"invalid-timestamp": "时间无效",
	"invalid-verified-purchase": "购买标识无效",
	"content-has-url": "正文含链接",
};

// 原文中的表格分隔符、图片和 HTML 按普通文本显示。
function text(value: string): string {
	return value.replace(/[&<>\\|`*_~[\]#!$]/gu, (c) => `&#${c.charCodeAt(0)};`).replace(/\r\n?|\n/gu, "<br>");
}
function percent(rate: number): string {
	return `${(rate * 100).toFixed(2)}%`;
}
function checkCount(count: number, total: number): void {
	if (!Number.isSafeInteger(count) || count < 0 || count > total) throw new Error("计数超出有效范围");
}

// 忽略标点、空白和符号。中文等非拉丁文字允许两字短词。
function meaningful(quote: string): boolean {
	const chars = quote.match(/[\p{L}\p{N}]/gu) ?? [];
	return chars.length >= 3 || (chars.length === 2 && chars.some((c) => !/[\p{Script=Latin}\p{N}]/u.test(c)));
}

function validate(data: Extract<ImportResult, { ok: true }>, result: ReportInsights): void {
	const { reviews, stats } = data;
	const actual = computeStats(reviews);
	const originals = new Map(reviews.map((r) => [r.id, r.content]));
	const { totalReviews, analyzedReviews, failedReviews, painPoints, aspectStats } = result;
	if (
		!totalReviews ||
		totalReviews !== originals.size ||
		totalReviews !== actual.total ||
		stats.total !== actual.total ||
		stats.productCount !== actual.productCount ||
		stats.averageRating !== actual.averageRating ||
		stars.some((s) => stats.ratingDistribution[s] !== actual.ratingDistribution[s])
	)
		throw new Error("评论集为空、ID 重复或基础统计不一致");
	checkCount(analyzedReviews, totalReviews);
	if (!analyzedReviews) throw new Error("没有成功分析的评论，无法生成报告");
	if (!Number.isSafeInteger(failedReviews) || failedReviews < 0 || analyzedReviews + failedReviews > totalReviews)
		throw new Error("分析数量不一致");
	const names = new Set<string>();
	const negatives: number[] = [];
	for (const { aspect, mentionCount, sentiments } of aspectStats) {
		if (
			!aspect.trim() ||
			names.has(aspect) ||
			!Number.isSafeInteger(mentionCount) ||
			mentionCount < 1 ||
			mentionCount > analyzedReviews
		)
			throw new Error("属性名称或提及数无效");
		names.add(aspect);
		const shares = [sentiments.positive, sentiments.neutral, sentiments.negative];
		for (const share of shares) checkCount(share.count, mentionCount);
		if (shares.reduce((n, s) => n + s.count, 0) < mentionCount) throw new Error("情感数量不足");
		if (sentiments.negative.count) negatives.push(sentiments.negative.count);
	}
	negatives.sort((a, b) => b - a);
	if (painPoints.length !== Math.min(3, negatives.length)) throw new Error("痛点数量与负面属性不一致");
	for (const [index, p] of painPoints.entries()) {
		checkCount(p.count, totalReviews);
		if (!p.topic.trim() || p.count !== negatives[index] || p.rank !== negatives.indexOf(p.count) + 1)
			throw new Error("痛点排名或数量不一致");
		const ids = new Set(p.evidenceIds);
		const cited = new Set<string>();
		for (const { reviewId, quote } of p.evidence) {
			if (!ids.has(reviewId) || !meaningful(quote) || !originals.get(reviewId)?.includes(quote))
				throw new Error("引文与评论原文不符");
			cited.add(reviewId);
		}
		if (ids.size !== p.count || ids.size !== p.evidenceIds.length || cited.size !== ids.size)
			throw new Error("证据 ID 与痛点计数不一致");
	}
}

/** 接收 #3 与 #5 的返回值。统计或证据不一致时拒绝生成报告。 */
export function generateReport(data: ImportResult, result: ReportInsights, dataset = "未命名数据集"): string {
	if (!data.ok) throw new Error(`导入失败：${data.error.message}`);
	validate(data, result);
	const { stats, warnings } = data;
	const { analyzedReviews, failedReviews, aspectStats, painPoints } = result;
	const rated = stars.reduce((sum, s) => sum + stats.ratingDistribution[s], 0);
	const counts = new Map<ImportWarningCode, number>();
	for (const w of warnings) counts.set(w.code, (counts.get(w.code) ?? 0) + 1);
	const lines = [
		"# 消费者洞察报告",
		"",
		`**数据集**　${text(dataset)}`,
		"",
		`共 ${stats.productCount} 个商品、${stats.total} 条有效评论。成功分析 ${analyzedReviews} 条，覆盖率 ${percent(analyzedReviews / stats.total)}。`,
		"",
		"## 1. 数据清洗与评分",
		"",
		`清洗后保留 ${stats.total} 条，导入警告 ${warnings.length} 条。警告按事件计数，不等同于删除行数。`,
		...Array.from(counts, ([code, n]) => `- ${labels[code]} × ${n}`),
		"",
		`有评分 ${rated} 条，缺失或无效 ${stats.total - rated} 条。平均评分${rated ? `为 ${stats.averageRating} 星` : "暂无数据"}。`,
		"",
		"| 评分 | 评论数 | 占有效评分 |",
		"| --- | ---: | ---: |",
		...stars.map(
			(s) =>
				`| ${s} 星 | ${stats.ratingDistribution[s]} | ${rated ? percent(stats.ratingDistribution[s] / rated) : "—"} |`,
		),
		"",
		"## 2. 属性与情感分布",
		"",
		"情感按提及该属性的评论数计算。同一评论可以同时表达多种情感，各列比例之和可能超过 100%。",
		"",
	];
	if (!aspectStats.length) lines.push("没有通过证据校验的属性。");
	else {
		lines.push("| 属性 | 提及评论 | 正面 | 中性 | 负面 |", "| --- | ---: | ---: | ---: | ---: |");
		for (const { aspect, mentionCount, sentiments: s } of aspectStats) {
			const cells = [s.positive, s.neutral, s.negative].map(
				(v) => `${v.count}（${percent(v.count / mentionCount)}）`,
			);
			lines.push(`| ${text(aspect)} | ${mentionCount} | ${cells.join(" | ")} |`);
		}
	}
	lines.push(
		"",
		"## 3. 高频痛点与改进建议",
		"",
		"按负面评论数排名，占比以全部有效评论为分母。每个痛点内同一 ID 只计一次，最多列出三项。",
		"",
	);
	if (!painPoints.length) lines.push("有效负面证据不足，无法列出痛点。", "");
	for (const p of painPoints) {
		lines.push(
			`### 第 ${p.rank} 名 · ${text(p.topic)}`,
			"",
			`涉及 ${p.count} 条评论（${percent(p.count / stats.total)}）。`,
			"",
			`- **消费者需求**　${text(p.need.trim() || "待归纳")}`,
			`- **改进建议**　${text(p.suggestion.trim() || "待复核")}`,
			"",
			"| 评论 ID | 评论原文片段 |",
			"| --- | --- |",
			...p.evidence.map((e) => `| ${text(e.reviewId)} | ${text(e.quote)} |`),
			"",
		);
	}
	lines.push(
		"## 4. 覆盖率与局限",
		"",
		`- 成功 ${analyzedReviews} 条，失败 ${failedReviews} 条，缺少分析记录 ${stats.total - analyzedReviews - failedReviews} 条。覆盖率按成功数除以有效评论数计算。`,
		`- 排除 ${result.validationErrors.length} 条未通过校验的记录。未提取到属性的成功记录仍计入覆盖率。`,
		"- 评分与文本情感分别统计。引文可追溯到清洗后的评论。需求和建议属于分析推断，仅适用于本样本。",
		...result.warnings.map((w) => `- ${text(w)}`),
	);
	return `${lines.join("\n")}\n`;
}

/** 先校验，再写入同目录临时文件；成功后替换指定的 Markdown 文件。 */
export async function saveReport(
	path: string,
	data: ImportResult,
	result: ReportInsights,
	dataset?: string,
): Promise<void> {
	if (extname(path).toLowerCase() !== ".md") throw new Error("报告路径必须以 .md 结尾");
	const report = generateReport(data, result, dataset);
	await mkdir(dirname(path), { recursive: true });
	const temp = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temp, report, { encoding: "utf8", flag: "wx" });
		await rename(temp, path);
	} finally {
		await rm(temp, { force: true });
	}
}
