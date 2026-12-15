// ConsumerInsight #5：用合成评论验证洞察统计、证据来源和 JSON 保存，全程离线。
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type AspectSentiment, mineInsights, type Review, type ReviewAnalysis, saveInsights } from "../src/insights.ts";

function review(id: string, content: string): Review {
	return { id, productId: "P1", productName: "测试口红", content };
}

function ok(
	reviewId: string,
	...items: [aspect: string, sentiment: AspectSentiment["sentiment"], evidence: string][]
): ReviewAnalysis {
	return {
		reviewId,
		status: "ok",
		aspects: items.map(([aspect, sentiment, evidence]) => ({ reviewId, aspect, sentiment, evidence })),
	};
}

function failed(reviewId: string): ReviewAnalysis {
	return { reviewId, status: "failed", code: "model-error", reason: "请求超时" };
}

describe("属性统计与评论去重", () => {
	it("5 条评论中 3 条提及滋润度，负面情感占比为 2/3，痛点占比为 2/5", async () => {
		const reviews = [
			review("R001", "太干了，还起皮"),
			review("R002", "很滋润"),
			review("R003", "有点干，喝水就掉色"),
			review("R004", "包装很好看"),
			review("R005", "价格有点贵"),
		];
		const result = await mineInsights(reviews, [
			ok("R001", ["滋润度", "negative", "太干了"], ["滋润度", "negative", "还起皮"]),
			ok("R002", ["滋润度", "positive", "很滋润"]),
			ok(
				"R003",
				["滋润度", "negative", "有点干"],
				["持妆", "negative", "喝水就掉色"],
				["包装", "negative", "包装容易损坏"],
			),
			failed("R004"),
		]);

		assert.equal(result.totalReviews, 5);
		assert.equal(result.analyzedReviews, 3);
		assert.equal(result.failedReviews, 1);
		assert.equal(result.coverageRate, 3 / 5);
		assert.match(result.warnings.join("\n"), /1 条有效评论缺少分析记录/);
		assert.match(result.warnings.join("\n"), /R004.*请求超时/);
		assert.equal(result.validationErrors.length, 1);
		assert.equal(result.validationErrors[0].evidence, "包装容易损坏");
		assert.equal(result.aspectStats.length, 2);
		assert.deepEqual(result.aspectStats[0], {
			aspect: "滋润度",
			mentionCount: 3,
			sentiments: {
				positive: { count: 1, rate: 1 / 3 },
				neutral: { count: 0, rate: 0 },
				negative: { count: 2, rate: 2 / 3 },
			},
		});
		assert.deepEqual(
			result.painPoints.map(({ topic, count, rate }) => [topic, count, rate]),
			[
				["滋润度未达预期", 2, 2 / 5],
				["持妆未达预期", 1, 1 / 5],
			],
		);
		assert.match(result.warnings.join("\n"), /仅支持 2 个痛点/);
	});

	it("重复分析和重复引用不增加计数，同一评论的不同证据仍可追溯", async () => {
		const analysis = ok("R1", ["持妆", "negative", "掉色"], ["持妆", "negative", "沾杯"]);
		const result = await mineInsights([review("R1", "掉色又沾杯")], [analysis, analysis]);
		const [point] = result.painPoints;
		assert.equal(result.analyzedReviews, 1);
		assert.equal(point.count, 1);
		assert.deepEqual(point.evidenceIds, ["R1"]);
		assert.deepEqual(point.evidence, [
			{ reviewId: "R1", quote: "掉色" },
			{ reviewId: "R1", quote: "沾杯" },
		]);
	});

	it("只有一条有效评论时，属性和痛点占比均为 100%", async () => {
		const result = await mineInsights([review("R1", "容易掉色")], [ok("R1", ["持妆", "negative", "容易掉色"])]);
		assert.equal(result.totalReviews, 1);
		assert.equal(result.coverageRate, 1);
		assert.deepEqual(result.aspectStats[0].sentiments.negative, { count: 1, rate: 1 });
		assert.equal(result.painPoints[0].rate, 1);
		assert.deepEqual(result.painPoints[0].evidenceIds, ["R1"]);
	});

	it("同一评论褒贬并存时仅提及一次，各类情感按评论 ID 分别去重", async () => {
		const mixed = ok("R1", ["质地", "positive", "顺滑"], ["质地", "negative", "黏腻"]);
		const neutral = ok("R2", ["质地", "neutral", "一般"]);
		const result = await mineInsights(
			[review("R1", "顺滑但黏腻"), review("R2", "一般")],
			[mixed, neutral, mixed, neutral],
		);
		assert.equal(result.aspectStats[0].mentionCount, 2);
		assert.deepEqual(result.aspectStats[0].sentiments, {
			positive: { count: 1, rate: 0.5 },
			neutral: { count: 1, rate: 0.5 },
			negative: { count: 1, rate: 0.5 },
		});
	});
});

describe("证据与分析覆盖率", () => {
	it("拒绝不存在的 ID、错配的属性 ID、借用其他评论的证据和不连续的原文", async () => {
		const result = await mineInsights(
			[review("R1", "太贵了，容易掉色"), review("R2", "包装破损")],
			[
				ok("R9", ["价格", "negative", "太贵了"]),
				{
					reviewId: "R1",
					status: "ok",
					aspects: [{ reviewId: "R2", aspect: "价格", sentiment: "negative", evidence: "太贵了" }],
				},
				ok("R1", ["包装", "negative", "包装破损"], ["持妆", "negative", "太贵了掉色"]),
			],
		);
		assert.equal(result.validationErrors.length, 4);
		const [missing, mismatch, borrowed, stitched] = result.validationErrors;
		assert.equal(missing.reviewId, "R9");
		assert.match(missing.reason, /找不到/);
		assert.match(mismatch.reason, /不一致/);
		assert.match(borrowed.reason, /连续原文/);
		assert.match(stitched.reason, /连续原文/);
		assert.match(result.warnings.join("\n"), /4 条未通过校验/);
		assert.deepEqual(result.aspectStats, []);
		assert.deepEqual(result.painPoints, []);
	});

	it("排除空白字段，重复评论 ID 只使用首条有效原文", async () => {
		const reviews = [review(" ", "很贵"), review("R0", "  "), review("R1", "很好"), review("R1", "很贵")];
		const result = await mineInsights(reviews, [
			ok("R1", ["  ", "negative", "很好"], ["价格", "negative", " "], ["价格", "negative", "很贵"]),
		]);
		assert.equal(result.totalReviews, 1);
		assert.equal(result.validationErrors.length, 5);
		assert.match(result.warnings.join("\n"), /R1 重复/);
		assert.deepEqual(result.aspectStats, []);
	});

	it("重试成功后不再计为失败，成功但没有属性也计入覆盖率", async () => {
		const result = await mineInsights(
			[review("R1", "已收到"), review("R2", "好看")],
			[failed("R1"), ok("R1"), ok("R2", ["妆效", "positive", "好看"]), failed("R2")],
		);
		assert.equal(result.analyzedReviews, 2);
		assert.equal(result.failedReviews, 0);
		assert.equal(result.coverageRate, 1);
		assert.deepEqual(result.painPoints, []);
		assert.doesNotMatch(result.warnings.join("\n"), /分析失败|缺少分析记录/);
	});

	it("全部分析失败时保留有效评论总数，覆盖率为 0 并逐条说明失败原因", async () => {
		const result = await mineInsights([review("R1", "太贵"), review("R2", "掉色")], [failed("R1"), failed("R2")]);
		assert.equal(result.totalReviews, 2);
		assert.equal(result.analyzedReviews, 0);
		assert.equal(result.failedReviews, 2);
		assert.equal(result.coverageRate, 0);
		assert.deepEqual(result.aspectStats, []);
		assert.deepEqual(result.painPoints, []);
		assert.match(result.warnings.join("\n"), /R1.*请求超时/);
		assert.match(result.warnings.join("\n"), /R2.*请求超时/);
		assert.doesNotMatch(result.warnings.join("\n"), /缺少分析记录|没有有效评论/);
	});

	it("无有效评论时覆盖率为 0，明确提示没有数据", async () => {
		const result = await mineInsights([], []);
		assert.equal(result.coverageRate, 0);
		assert.deepEqual(result.aspectStats, []);
		assert.deepEqual(result.painPoints, []);
		assert.match(result.warnings.join("\n"), /没有有效评论/);
	});
});

describe("痛点排名", () => {
	it("全部为正面评价时保留正面统计，不生成痛点", async () => {
		const result = await mineInsights(
			[review("R1", "持妆很久"), review("R2", "不掉色")],
			[ok("R1", ["持妆", "positive", "持妆很久"]), ok("R2", ["持妆", "positive", "不掉色"])],
		);
		assert.deepEqual(result.aspectStats[0].sentiments.positive, { count: 2, rate: 1 });
		assert.deepEqual(result.painPoints, []);
	});

	it("全部为中性评价时保留中性统计，不计为负面", async () => {
		const result = await mineInsights(
			[review("R1", "价格一般"), review("R2", "价格适中")],
			[ok("R1", ["价格", "neutral", "价格一般"]), ok("R2", ["价格", "neutral", "价格适中"])],
		);
		assert.deepEqual(result.aspectStats[0].sentiments.neutral, { count: 2, rate: 1 });
		assert.deepEqual(result.aspectStats[0].sentiments.negative, { count: 0, rate: 0 });
		assert.deepEqual(result.painPoints, []);
	});

	it("多条评论只支持一个痛点时，仅展示这一项并说明证据不足", async () => {
		const result = await mineInsights(
			[review("R1", "包装漏液"), review("R2", "瓶盖破损"), review("R3", "颜色好看")],
			[
				ok("R1", ["包装", "negative", "漏液"]),
				ok("R2", ["包装", "negative", "瓶盖破损"]),
				ok("R3", ["色号", "positive", "颜色好看"]),
			],
		);
		assert.equal(result.painPoints.length, 1);
		const [point] = result.painPoints;
		assert.equal(point.topic, "包装未达预期");
		assert.equal(point.rank, 1);
		assert.equal(point.count, 2);
		assert.equal(point.rate, 2 / 3);
		assert.match(result.warnings.join("\n"), /仅支持 1 个痛点/);
	});

	it("负面评论数与负面情感占比排序相反时，按负面评论数排名", async () => {
		const reviews = [review("R1", "掉色，太干"), review("R2", "沾杯"), review("R3", "持妆很好")];
		const result = await mineInsights(reviews, [
			ok("R1", ["持妆", "negative", "掉色"], ["滋润度", "negative", "太干"]),
			ok("R2", ["持妆", "negative", "沾杯"]),
			ok("R3", ["持妆", "positive", "持妆很好"]),
		]);
		const negative = new Map(result.aspectStats.map((item) => [item.aspect, item.sentiments.negative]));
		assert.deepEqual(negative.get("持妆"), { count: 2, rate: 2 / 3 });
		assert.deepEqual(negative.get("滋润度"), { count: 1, rate: 1 });
		assert.deepEqual(
			result.painPoints.map(({ rank, topic, count, rate }) => [rank, topic, count, rate]),
			[
				[1, "持妆未达预期", 2, 2 / 3],
				[2, "滋润度未达预期", 1, 1 / 3],
			],
		);
	});

	it("按负面评论数取前三，遇到并列按 1、1、3 排名，输入顺序不影响结果", async () => {
		const reviews = [
			review("R1", "掉色、太干、贵、漏液"),
			review("R2", "掉色、太干、贵"),
			review("R3", "掉色、太干"),
		];
		const analyses = reviews.map(({ id }) => ok(id, ["持妆", "negative", "掉色"], ["滋润度", "negative", "太干"]));
		analyses.push(
			ok("R1", ["价格", "negative", "贵"], ["包装", "negative", "漏液"]),
			ok("R2", ["价格", "negative", "贵"]),
		);
		const { painPoints } = await mineInsights(reviews, analyses);
		assert.deepEqual(
			painPoints.map(({ topic, count, rank }) => [topic, count, rank]),
			[
				["持妆未达预期", 3, 1],
				["滋润度未达预期", 3, 1],
				["价格未达预期", 2, 3],
			],
		);
		const reversed = await mineInsights(reviews.toReversed(), analyses.toReversed());
		assert.deepEqual(reversed.painPoints, painPoints);
	});

	it("四项并列也只展示三项，包含开放属性时去掉“其他：”前缀", async () => {
		const result = await mineInsights(
			[review("R1", "味重、太干、贵、掉色")],
			[
				ok(
					"R1",
					["滋润度", "negative", "太干"],
					["价格", "negative", "贵"],
					["持妆", "negative", "掉色"],
					["其他：气味", "negative", "味重"],
				),
			],
		);
		assert.equal(result.painPoints.length, 3);
		assert.ok(result.painPoints.every((point) => point.rank === 1));
		const smell = result.painPoints.find((point) => point.topic === "气味未达预期");
		assert.ok(smell);
		assert.match(smell.need, /气味/);
		assert.match(smell.suggestion, /气味/);
	});
});

describe("需求归纳（模拟模型）", () => {
	const reviews = [review("R1", "包装漏液")];
	const analyses = [ok("R1", ["包装", "negative", "漏液"], ["包装", "negative", "外壳断裂"])];

	it("只传入有效负面原文，归纳结果只能改变需求和建议", async () => {
		const baseline = await mineInsights(reviews, analyses);
		const calls: { topic: string; quotes: readonly string[] }[] = [];
		const result = await mineInsights(reviews, analyses, async (topic, quotes) => {
			calls.push({ topic, quotes });
			return { need: " 方便携带 ", suggestion: " 检测密封性 ", count: 99, rank: 99, rate: 0 };
		});
		assert.deepEqual(calls, [{ topic: "包装未达预期", quotes: ["漏液"] }]);
		assert.deepEqual(result.painPoints, [{ ...baseline.painPoints[0], need: "方便携带", suggestion: "检测密封性" }]);
	});

	it("首个痛点归纳失败时仅该项使用默认建议，后续痛点仍正常归纳", async () => {
		const inputs = [review("R1", "漏液，太贵"), review("R2", "瓶盖松动")];
		const records = [
			ok("R1", ["包装", "negative", "漏液"], ["价格", "negative", "太贵"]),
			ok("R2", ["包装", "negative", "瓶盖松动"]),
		];
		const baseline = await mineInsights(inputs, records);
		const result = await mineInsights(inputs, records, async (topic) => {
			if (topic === "包装未达预期") throw new Error("模拟超时");
			return { need: "降低试用成本", suggestion: "推出小规格试用装" };
		});
		assert.deepEqual(result.painPoints, [
			baseline.painPoints[0],
			{ ...baseline.painPoints[1], need: "降低试用成本", suggestion: "推出小规格试用装" },
		]);
		assert.equal(result.warnings.filter((warning) => warning.includes("归纳失败")).length, 1);
		assert.match(result.warnings.join("\n"), /包装未达预期.*归纳失败/);
	});

	it("模型抛错或返回空白时保留默认建议并说明原因", async () => {
		const baseline = await mineInsights(reviews, analyses);
		assert.match(baseline.painPoints[0].suggestion, /密封/);
		assert.match(baseline.warnings.join("\n"), /按负面属性归纳/);
		const error = await mineInsights(reviews, analyses, async () => {
			throw new Error("模拟超时");
		});
		const blank = await mineInsights(reviews, analyses, async () => ({ need: " ", suggestion: "不应覆盖" }));
		for (const result of [error, blank]) {
			assert.deepEqual(result.painPoints, baseline.painPoints);
			assert.match(result.warnings.join("\n"), /包装未达预期.*归纳失败/);
		}
	});
});

describe("保存结构化洞察", () => {
	it("自动建目录，中文 JSON 可完整读回并可替换旧结果", async (t) => {
		const dir = await mkdtemp(join(tmpdir(), "insights-"));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const output = join(dir, "output");
		const path = join(output, "insights.json");
		const result = await mineInsights([review("R1", "太贵")], [ok("R1", ["价格", "negative", "太贵"])]);
		await saveInsights(path, result);
		assert.deepEqual(JSON.parse(await readFile(path, "utf8")), result);
		const empty = await mineInsights([], []);
		await saveInsights(path, empty);
		assert.deepEqual(JSON.parse(await readFile(path, "utf8")), empty);
		assert.deepEqual(await readdir(output), ["insights.json"]);
	});

	it("目标是目录时报告替换失败，保留原目录且清理临时文件", async (t) => {
		const dir = await mkdtemp(join(tmpdir(), "insights-"));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const target = join(dir, "existing");
		await mkdir(target);
		await assert.rejects(saveInsights(target, await mineInsights([], [])));
		assert.deepEqual(await readdir(dir), ["existing"]);
		assert.deepEqual(await readdir(target), []);
	});
});
