import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { computeStats, loadReviews, parseReviews } from "../src/data.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe("正常输入：beauty_demo.csv", () => {
	it("读出 104 条有效评论与 18 款商品", async () => {
		const result = await loadReviews(fixture("beauty_demo.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.reviews.length, 104);
		assert.equal(result.stats.total, 104);
		assert.equal(result.stats.productCount, 18);
	});

	it("平均评分为 3.9904", async () => {
		const result = await loadReviews(fixture("beauty_demo.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.ok(Math.abs(result.stats.averageRating - 3.9904) < 1e-9, `实际为 ${result.stats.averageRating}`);
	});

	it("评分分布与原始数据一致", async () => {
		const result = await loadReviews(fixture("beauty_demo.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.deepEqual(result.stats.ratingDistribution, { 1: 2, 2: 4, 3: 22, 4: 41, 5: 35 });
	});

	it("id 集合与期望输出完全一致", async () => {
		const [ours, golden] = await Promise.all([
			loadReviews(fixture("beauty_demo.csv")),
			loadReviews(fixture("reviews_clean.golden.csv")),
		]);
		assert.equal(ours.ok, true);
		assert.equal(golden.ok, true);
		if (!ours.ok || !golden.ok) {
			return;
		}
		assert.deepEqual(
			ours.reviews.map((review) => review.id).sort(),
			golden.reviews.map((review) => review.id).sort(),
		);
	});

	it("清洗后不再残留抓取噪声", async () => {
		const result = await loadReviews(fixture("beauty_demo.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		for (const review of result.reviews) {
			assert.ok(!review.content.includes("[["), `残留标记：${review.id}`);
			assert.ok(!/<br\s*\/?>/i.test(review.content), `残留换行标签：${review.id}`);
			assert.ok(!review.content.includes("  "), `残留连续空格：${review.id}`);
			assert.ok(!/[“”‘’–—•]/.test(review.content), `残留待归一字符：${review.id}`);
			assert.equal(review.content, review.content.trim());
		}
	});

	it("rating 全部为 1-5 的整数，字段名与接口一致", async () => {
		const result = await loadReviews(fixture("beauty_demo.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		for (const review of result.reviews) {
			assert.ok(Number.isInteger(review.rating), `rating 不是整数：${review.id}`);
			assert.ok(review.rating !== undefined && review.rating >= 1 && review.rating <= 5);
			assert.deepEqual(Object.keys(review).sort(), [
				"content",
				"id",
				"productId",
				"productName",
				"rating",
				"timestamp",
				"verifiedPurchase",
			]);
		}
	});
});

describe("异常输入：dirty.csv", () => {
	it("重复行、重复正文、空正文、纯噪声都被拦下", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.deepEqual(
			result.reviews.map((review) => review.id),
			["rev_aaa", "rev_ddd", "rev_eee", "rev_fff"],
		);

		const codes = result.warnings.map((warning) => warning.code);
		for (const expected of [
			"duplicate-review",
			"duplicate-content",
			"blank-content",
			"noise-only-content",
			"invalid-rating",
			"invalid-timestamp",
			"invalid-verified-purchase",
			"removed-url",
		]) {
			assert.ok(codes.includes(expected as (typeof codes)[number]), `缺少告警 ${expected}`);
		}
	});

	it("重复正文保留 id 较小的那条", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.ok(result.reviews.some((review) => review.id === "rev_aaa"));
		assert.ok(!result.reviews.some((review) => review.id === "rev_zzz"));
	});

	it("非法评分置空但不丢整条评论", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const target = result.reviews.find((review) => review.id === "rev_ddd");
		assert.ok(target);
		assert.equal(target.rating, undefined);
		assert.equal(target.timestamp, undefined);
		assert.ok(target.content.includes("drying"));
	});

	it("被移除的链接不残留在正文里", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const target = result.reviews.find((review) => review.id === "rev_fff");
		assert.ok(target);
		assert.ok(!target.content.includes("http"));
		assert.ok(target.content.includes("it is fine"));
	});

	it("统计结果与保留下来的四条一致", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.stats.total, 4);
		assert.equal(result.stats.productCount, 3);
		assert.deepEqual(result.stats.ratingDistribution, { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 });
	});
});

describe("错误分支", () => {
	it("空文件返回 empty-input", async () => {
		const result = await loadReviews(fixture("empty.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "empty-input");
		assert.ok(result.error.message.length > 0);
	});

	it("表头缺字段返回 missing-field 并给出位置", async () => {
		const result = await loadReviews(fixture("bad-header.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "missing-field");
		assert.equal(result.error.line, 1);
		assert.ok(result.error.message.includes("content"));
	});

	it("单行必填字段为空返回 missing-field 并指向具体行", async () => {
		const result = await loadReviews(fixture("missing-value.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "missing-field");
		assert.equal(result.error.line, 3);
		assert.ok(result.error.message.includes("productId"));
	});

	it("文件不存在返回 file-not-found", async () => {
		const result = await loadReviews(fixture("not-here.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "file-not-found");
	});

	it("扩展名不支持返回 unsupported-format", async () => {
		const result = await loadReviews(fixture("unsupported.txt"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "unsupported-format");
		assert.ok(result.error.message.includes(".txt"));
	});

	it("JSON 破损返回 invalid-record", () => {
		const result = parseReviews("{ not json", "json");
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "invalid-record");
	});
});

describe("JSON 输入", () => {
	it("与 CSV 走同一套校验和清洗", async () => {
		const result = await loadReviews(fixture("reviews.json"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.reviews.length, 2);
		assert.equal(result.stats.total, 2);
		assert.equal(result.stats.productCount, 1);
		assert.equal(result.stats.averageRating, 4);
		assert.deepEqual(result.stats.ratingDistribution, { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 });
		const first = result.reviews[0];
		assert.equal(first.rating, 5);
		assert.equal(first.verifiedPurchase, true);
	});

	it("直接传数组也接受", () => {
		const result = parseReviews(
			JSON.stringify([{ id: "r1", productId: "p1", productName: "n", content: "Nice and smooth.", rating: 4 }]),
			"json",
		);
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.reviews.length, 1);
		assert.equal(result.reviews[0].rating, 4);
	});
});

describe("统计层", () => {
	it("空列表不产生 NaN", () => {
		const stats = computeStats([]);
		assert.equal(stats.total, 0);
		assert.equal(stats.productCount, 0);
		assert.equal(stats.averageRating, 0);
	});

	it("缺评分时按有评分的样本求平均", () => {
		const stats = computeStats([
			{ id: "a", productId: "p", productName: "n", content: "x", rating: 5 },
			{ id: "b", productId: "p", productName: "n", content: "y" },
			{ id: "c", productId: "p", productName: "n", content: "z", rating: 3 },
		]);
		assert.equal(stats.total, 3);
		assert.equal(stats.averageRating, 4);
		assert.equal(stats.ratingDistribution[5], 1);
	});
});
