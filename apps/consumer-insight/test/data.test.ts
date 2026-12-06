import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { cleanContent, cleanReviews, computeStats, loadReviews, parseReviews } from "../src/data.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe("正常输入：synthetic_reviews.csv", () => {
	it("读出 104 条有效评论与 18 款商品", async () => {
		const result = await loadReviews(fixture("synthetic_reviews.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.reviews.length, 104);
		assert.equal(result.stats.total, 104);
		assert.equal(result.stats.productCount, 18);
	});

	it("平均评分为 3.9904", async () => {
		const result = await loadReviews(fixture("synthetic_reviews.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.ok(Math.abs(result.stats.averageRating - 3.9904) < 1e-9, `实际为 ${result.stats.averageRating}`);
	});

	it("评分分布与原始数据一致", async () => {
		const result = await loadReviews(fixture("synthetic_reviews.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.deepEqual(result.stats.ratingDistribution, { 1: 2, 2: 4, 3: 22, 4: 41, 5: 35 });
	});

	it("正文逐字保留原文，抓取残留不被改写", async () => {
		const result = await loadReviews(fixture("synthetic_reviews.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const withMarker = result.reviews.filter((review) => review.content.includes("[[VIDEOID:"));
		assert.ok(withMarker.length > 0, "应保留带抓取标记的原始正文");
		const withBreak = result.reviews.filter((review) => /<br\s*\/?>/i.test(review.content));
		assert.ok(withBreak.length > 0, "应保留带换行标签的原始正文");
	});

	it("id 唯一，字段名与接口一致", async () => {
		const result = await loadReviews(fixture("synthetic_reviews.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(new Set(result.reviews.map((review) => review.id)).size, 104);
		for (const review of result.reviews) {
			assert.deepEqual(Object.keys(review).sort(), [
				"content",
				"id",
				"productId",
				"productName",
				"rating",
				"timestamp",
				"verifiedPurchase",
			]);
			assert.ok(Number.isInteger(review.rating), `rating 不是整数：${review.id}`);
			assert.ok(review.rating !== undefined && review.rating >= 1 && review.rating <= 5);
		}
	});
});

describe("去重规则：同一商品内才算重复", () => {
	it("同一商品下正文相同，保留 id 较小的那条", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.ok(result.reviews.some((review) => review.id === "rev_aaa"));
		assert.ok(!result.reviews.some((review) => review.id === "rev_zzz"));
	});

	it("不同商品下正文相同，两条都保留", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const ids = result.reviews.map((review) => review.id);
		assert.ok(ids.includes("rev_aaa"), "B0XX1 的记录应保留");
		assert.ok(ids.includes("rev_cross"), "B0XX2 的同文记录不能被误删");
	});
});

describe("异常输入：dirty.csv", () => {
	it("空正文、纯噪声、整行重复都被拦下", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.deepEqual(
			result.reviews.map((review) => review.id),
			["rev_aaa", "rev_cross", "rev_zh", "rev_ddd", "rev_eee", "rev_fff"],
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
			"content-has-url",
		]) {
			assert.ok(codes.includes(expected as (typeof codes)[number]), `缺少告警 ${expected}`);
		}
	});

	it("中文评论不会被当成噪声丢掉", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const target = result.reviews.find((review) => review.id === "rev_zh");
		assert.ok(target, "中文评论应保留");
		assert.equal(target.content, "很好用，颜色很正，持久度也不错。");
		assert.equal(target.rating, 5);
	});

	it("非法评分与时间戳置空，但评论本身保留", async () => {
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

	it("含链接的正文保留原文，只记告警", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		const target = result.reviews.find((review) => review.id === "rev_fff");
		assert.ok(target);
		assert.ok(target.content.includes("https://www.amazon.com/dp/X"));
		assert.ok(result.warnings.some((warning) => warning.code === "content-has-url"));
	});

	it("统计结果与保留下来的六条一致", async () => {
		const result = await loadReviews(fixture("dirty.csv"));
		assert.equal(result.ok, true);
		if (!result.ok) {
			return;
		}
		assert.equal(result.stats.total, 6);
		assert.equal(result.stats.productCount, 3);
		assert.equal(result.stats.averageRating, 4.2);
		assert.deepEqual(result.stats.ratingDistribution, { 1: 0, 2: 1, 3: 0, 4: 1, 5: 3 });
	});
});

describe("CSV 格式异常", () => {
	it("列数与表头不一致返回 malformed-csv 并指向行号", async () => {
		const result = await loadReviews(fixture("malformed.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "malformed-csv");
		assert.equal(result.error.line, 2);
	});

	it("引号未闭合返回 malformed-csv", async () => {
		const result = await loadReviews(fixture("unclosed-quote.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "malformed-csv");
		assert.ok(result.error.message.includes("引号"));
	});

	it("表头缺字段返回 missing-field", async () => {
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
});

describe("空结果与文件级错误", () => {
	it("全部记录被过滤后返回 empty-result，不再算成功", async () => {
		const result = await loadReviews(fixture("all-invalid.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "empty-result");
		assert.ok(result.error.message.includes("没有有效评论"));
	});

	it("空文件返回 empty-input", async () => {
		const result = await loadReviews(fixture("empty.csv"));
		assert.equal(result.ok, false);
		if (result.ok) {
			return;
		}
		assert.equal(result.error.code, "empty-input");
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

describe("清洗工具本身", () => {
	it("cleanContent 去掉标记与换行标签，但保留句子", () => {
		assert.equal(cleanContent("Great color.<br />[[VIDEOID:abc]] Lasts long."), "Great color. Lasts long.");
	});

	it("只有显式开启 normalizeContent 才回写清洗结果", () => {
		const rows = [{ id: "r1", productId: "p1", productName: "n", content: "Nice  color.<br />Lovely." }];
		const normalized = cleanReviews(rows, { normalizeContent: true });
		assert.equal(normalized.ok, true);
		if (!normalized.ok) {
			return;
		}
		assert.equal(normalized.reviews[0].content, "Nice color. Lovely.");

		const verbatim = cleanReviews(rows);
		assert.equal(verbatim.ok, true);
		if (!verbatim.ok) {
			return;
		}
		assert.equal(verbatim.reviews[0].content, "Nice  color.<br />Lovely.");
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
