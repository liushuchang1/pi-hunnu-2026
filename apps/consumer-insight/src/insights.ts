// ConsumerInsight #5：校验原文证据，统计属性情感，提取高频痛点并保存洞察结果。
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// 在 #2 提供公共类型前，输入字段与 #3 的 data.ts 和 #4 的 sentiment.ts 保持一致。

/** #3 清洗后的有效评论。content 保留原文，供引用校验。 */
export interface Review {
	id: string;
	productId: string;
	productName: string;
	content: string;
	rating?: number;
	timestamp?: string;
	verifiedPurchase?: boolean;
}

/** #4 对一项产品属性的情感判断。证据必须是对应评论中的非空连续原文。 */
export interface AspectSentiment {
	reviewId: string;
	aspect: string;
	sentiment: "positive" | "neutral" | "negative";
	evidence: string;
}

/** 每条评论的分析结果。成功但未提取到属性时，aspects 为空数组。 */
export type ReviewAnalysis =
	| { reviewId: string; status: "ok"; aspects: AspectSentiment[] }
	| {
			reviewId: string;
			status: "failed";
			code: "empty-content" | "model-error" | "invalid-json" | "invalid-output";
			reason: string;
	  };

/** 单个属性的统计。各类情感分别按评论 ID 去重；同一评论褒贬并存时，各情感占比之和可超过 1。 */
export interface AspectStats {
	aspect: string;
	/** 有已验证证据且提及该属性的评论数。 */
	mentionCount: number;
	/** 每种情感的 rate = 该情感的评论数 / mentionCount。 */
	sentiments: Record<AspectSentiment["sentiment"], { count: number; rate: number }>;
}

/** 一个有原文支持的痛点，以及由此归纳的消费者需求和产品改进建议。 */
export interface PainPoint {
	rank: number;
	topic: string;
	/** 涉及该痛点的唯一评论数，等于 evidenceIds 的长度。 */
	count: number;
	/** 痛点占比 = count / InsightResult.totalReviews。 */
	rate: number;
	/** 经校验并去重的完整评论 ID。 */
	evidenceIds: string[];
	/** 原文片段与来源逐条对应，同一评论可提供多段证据。 */
	evidence: { reviewId: string; quote: string }[];
	need: string;
	suggestion: string;
}

/** #6 生成报告时使用的结果。所有比例取值为 0～1，例如 0.75 表示 75%。 */
export interface InsightResult {
	/** #3 清洗后的有效评论总数，包含分析失败和未分析的评论。 */
	totalReviews: number;
	/** #4 返回 ok 的有效评论数，包含未提取到属性的评论。 */
	analyzedReviews: number;
	/** #4 明确返回 failed 的有效评论数。 */
	failedReviews: number;
	/** 分析覆盖率 = analyzedReviews / totalReviews。 */
	coverageRate: number;
	aspectStats: AspectStats[];
	/** 按涉及评论数降序排列，最多三项，证据不足时可少于三项。 */
	painPoints: PainPoint[];
	/** 记录未通过校验的引用及原因，不将这些引用计入统计。 */
	validationErrors: { reviewId: string; aspect?: string; evidence?: string; reason: string }[];
	/** 说明分析覆盖不足、分析失败或有效证据不足等局限。 */
	warnings: string[];
}

// 同一属性可有多条原文，也可同时出现不同情感。各组只按完整评论 ID 计数。
interface AspectGroup {
	mentions: Set<string>;
	positive: Set<string>;
	neutral: Set<string>;
	negative: Map<string, Set<string>>;
}

/** 可由集成层接入 Pi 归纳文字。模型只接收校验后的片段，不参与统计或排名。 */
export type SummarizeNeed = (
	topic: string,
	quotes: readonly string[],
) => Promise<Pick<PainPoint, "need" | "suggestion">>;

/** 接收 #3 的有效评论和 #4 的分析记录，生成可供 #6 直接引用的洞察。 */
export async function mineInsights(
	reviews: readonly Review[],
	analyses: readonly ReviewAnalysis[],
	summarizeNeed?: SummarizeNeed,
): Promise<InsightResult> {
	const warnings: string[] = [];
	const validationErrors: InsightResult["validationErrors"] = [];
	const originals = new Map<string, string>();
	for (const review of reviews) {
		if (!review.id.trim() || !review.content.trim()) {
			validationErrors.push({ reviewId: review.id, reason: "评论 ID 或原文为空，已排除该评论" });
		} else if (originals.has(review.id)) {
			warnings.push(`评论 ID ${review.id} 重复，仅保留首条原文。`);
		} else {
			originals.set(review.id, review.content);
		}
	}

	const successes = new Set<string>();
	const failures = new Map<string, string>();
	const groups = new Map<string, AspectGroup>();
	for (const analysis of analyses) {
		const { reviewId } = analysis;
		const content = originals.get(reviewId);
		if (content === undefined) {
			validationErrors.push({ reviewId, reason: "找不到对应的有效评论" });
			continue;
		}
		// 同一评论重试成功后不再算失败。重复的成功记录按属性和评论 ID 合并。
		if (analysis.status === "failed") {
			if (!successes.has(reviewId)) failures.set(reviewId, `${analysis.code}：${analysis.reason}`);
			continue;
		}
		successes.add(reviewId);
		failures.delete(reviewId);
		for (const item of analysis.aspects) {
			const reason = validateEvidence(reviewId, content, item);
			if (reason) {
				validationErrors.push({ reviewId, aspect: item.aspect, evidence: item.evidence, reason });
				continue;
			}
			recordMention(groups, item);
		}
	}

	const totalReviews = originals.size;
	const missing = totalReviews - successes.size - failures.size;
	if (!totalReviews) warnings.push("没有有效评论，无法计算洞察。");
	if (missing) warnings.push(`有 ${missing} 条有效评论缺少分析记录。`);
	for (const [id, reason] of failures) warnings.push(`评论 ${id} 分析失败：${reason}`);
	if (validationErrors.length) {
		warnings.push(`已排除 ${validationErrors.length} 条未通过校验的记录，详见 validationErrors。`);
	}

	const aspectStats = computeAspectStats(groups);
	const painPoints = rankPainPoints(groups, totalReviews);
	if (painPoints.length < 3) warnings.push(`有效负面证据仅支持 ${painPoints.length} 个痛点，未补足三项。`);
	if (painPoints.length && !summarizeNeed) warnings.push("需求与建议按负面属性归纳，具体原因请结合原文复核。");
	if (summarizeNeed) {
		for (const point of painPoints) {
			try {
				const quotes = point.evidence.map(({ quote }) => quote);
				const { need, suggestion } = await summarizeNeed(point.topic, quotes);
				if (!need.trim() || !suggestion.trim()) throw new Error("归纳内容为空");
				point.need = need.trim();
				point.suggestion = suggestion.trim();
			} catch {
				warnings.push(`“${point.topic}”的语义归纳失败，已保留按属性给出的改进方向。`);
			}
		}
	}

	return {
		totalReviews,
		analyzedReviews: successes.size,
		failedReviews: failures.size,
		coverageRate: totalReviews ? successes.size / totalReviews : 0,
		aspectStats,
		painPoints,
		validationErrors,
		warnings,
	};
}

/** 逐字匹配 #3 保留的原文，不能借用其他评论的片段。 */
function validateEvidence(reviewId: string, content: string, item: AspectSentiment): string | undefined {
	if (item.reviewId !== reviewId) return `属性引用的评论 ID “${item.reviewId}”与分析记录不一致`;
	if (!item.aspect.trim()) return "产品属性为空";
	if (!item.evidence.trim()) return "证据为空";
	if (!content.includes(item.evidence)) return "证据不是该评论中的连续原文";
	return undefined;
}

function recordMention(groups: Map<string, AspectGroup>, item: AspectSentiment): void {
	const { reviewId, sentiment, evidence } = item;
	const aspect = item.aspect.trim();
	let group = groups.get(aspect);
	if (!group) {
		group = { mentions: new Set(), positive: new Set(), neutral: new Set(), negative: new Map() };
		groups.set(aspect, group);
	}
	group.mentions.add(reviewId);
	if (sentiment === "negative") {
		const quotes = group.negative.get(reviewId) ?? new Set<string>();
		quotes.add(evidence);
		group.negative.set(reviewId, quotes);
	} else {
		group[sentiment].add(reviewId);
	}
}

function computeAspectStats(groups: Map<string, AspectGroup>): AspectStats[] {
	const stats: AspectStats[] = [];
	for (const [aspect, group] of groups) {
		const mentionCount = group.mentions.size;
		const share = (count: number) => ({ count, rate: count / mentionCount });
		stats.push({
			aspect,
			mentionCount,
			sentiments: {
				positive: share(group.positive.size),
				neutral: share(group.neutral.size),
				negative: share(group.negative.size),
			},
		});
	}
	return stats.sort((a, b) => b.mentionCount - a.mentionCount || a.aspect.localeCompare(b.aspect, "zh-CN"));
}

// #4 已对语义相近的表达统一标注属性。每个属性汇总为一个痛点，保留具体原文供报告复核。
const directions = new Map<string, Pick<PainPoint, "need" | "suggestion">>([
	[
		"色号",
		{
			need: "更容易选到符合预期的颜色",
			suggestion: "补充不同肤色和光线下的实拍试色，并标明色调差异。",
		},
	],
	[
		"妆效",
		{
			need: "上妆效果符合产品描述",
			suggestion: "对比不同涂抹量下的妆效，并据此调整配方或展示说明。",
		},
	],
	[
		"质地",
		{
			need: "质地和肤感更舒适",
			suggestion: "针对反馈中的质地问题开展试用，对比配方的延展性和黏腻感。",
		},
	],
	[
		"持妆",
		{
			need: "妆效保持得更稳定",
			suggestion: "对比饮水、进食及不同佩戴时长后的掉色和转移情况，优化持妆配方。",
		},
	],
	[
		"滋润度",
		{
			need: "长时间使用仍能保持舒适的润泽感",
			suggestion: "对比不同保湿配方在涂抹后和数小时后的干燥感。",
		},
	],
	[
		"使用体验",
		{
			need: "使用更方便、舒适",
			suggestion: "根据原文定位使用中遇到困难的步骤，开展试用并改进操作设计。",
		},
	],
	[
		"包装",
		{
			need: "包装可靠且便于日常使用",
			suggestion: "针对反馈涉及的部件检验开合、密封和耐用性。",
		},
	],
	[
		"价格",
		{
			need: "价格与实际使用价值相符",
			suggestion: "比较同类产品的单位用量成本，评估小规格或定价调整方案。",
		},
	],
]);

function rankPainPoints(groups: Map<string, AspectGroup>, totalReviews: number): PainPoint[] {
	// 同数并列，按属性名稳定排序。第三名并列时仍最多展示三项。
	const top = [...groups]
		.filter(([, group]) => group.negative.size > 0)
		.sort(([a, left], [b, right]) => right.negative.size - left.negative.size || a.localeCompare(b, "zh-CN"))
		.slice(0, 3);
	const points: PainPoint[] = [];
	for (const [aspect, { negative }] of top) {
		const count = negative.size;
		const previous = points.at(-1);
		const label = aspect.replace(/^其他：/u, "");
		const evidence: PainPoint["evidence"] = [];
		const evidenceIds: string[] = [];
		for (const [reviewId, quotes] of [...negative].sort(([a], [b]) => a.localeCompare(b))) {
			evidenceIds.push(reviewId);
			for (const quote of [...quotes].sort()) evidence.push({ reviewId, quote });
		}
		points.push({
			rank: previous?.count === count ? previous.rank : points.length + 1,
			topic: `${label}未达预期`,
			count,
			rate: count / totalReviews,
			evidenceIds,
			evidence,
			...(directions.get(aspect) ?? {
				need: `改善产品的${label}表现`,
				suggestion: `结合原文复核${label}相关的不满，在对应使用场景中验证改进方案。`,
			}),
		});
	}
	return points;
}

/** 写完临时文件后再替换目标，避免报告模块读到不完整的 JSON。 */
export async function saveInsights(path: string, result: InsightResult): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, `${JSON.stringify(result, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
}
