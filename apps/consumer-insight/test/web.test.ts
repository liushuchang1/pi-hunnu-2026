import assert from "node:assert/strict";
import { test } from "node:test";
import { publicReport } from "../web/client/export.ts";
import { fromUpload, getDemo, Invalid, parseFile, summarize } from "../web/server/data.ts";

const demo = await getDemo();
const sample = {
	id: "secret123",
	productName: "测试产品名称",
	productId: "p",
	content: "色号很自然，但是午饭后掉色了。",
	rating: 4,
};
const first = {
	reviewId: sample.id,
	status: "ok",
	aspects: [
		{ reviewId: sample.id, aspect: "色号", sentiment: "positive", evidence: "色号很自然" },
		{ reviewId: sample.id, aspect: "持妆", sentiment: "negative", evidence: "午饭后掉色了。" },
	],
};
const attached = { name: "private.csv.json", text: JSON.stringify([sample]), results: [first] };

test("the offline demo replays model results for both sample sets without a private archive", async () => {
	const v = await summarize(demo);
	assert.equal(v.source, "sample");
	assert.equal(v.stats.productCount, 2);
	assert.equal(v.total, 14);
	assert.equal(v.result.analyzedReviews, 14);
	assert.equal(v.result.validationErrors.length, 0);
	assert.equal(v.rows.flatMap((r) => (r.status === "ok" ? r.aspects : [])).length, 18);
	assert.ok(v.result.painPoints.length);
	assert.match(v.report, /合成样例/);
	const sampleReview = v.reviews[0];
	const replay = await fromUpload({ name: "sample.json", text: JSON.stringify([sampleReview]) }, demo);
	assert.equal(replay.source, "sample");
	assert.doesNotMatch((await summarize(replay)).origin, /DeepSeek/);
});

if (process.env.CI_ARCHIVE_DIR)
	test("demo replays 104 verified reviews, yields 627 records and counts 31 unique wear pain points", async () => {
		const v = await summarize(await getDemo(process.env.CI_ARCHIVE_DIR));
		assert.equal(v.source, "demo");
		assert.equal(v.total, 104);
		assert.equal(v.stats.productCount, 18);
		const records = v.rows.flatMap((r) => (r.status === "ok" ? r.aspects : []));
		assert.equal(records.length, 627);
		assert.deepEqual(
			["positive", "neutral", "negative"].map((k) => records.filter((a) => a.sentiment === k).length),
			[350, 104, 173],
		);
		assert.deepEqual(
			v.result.painPoints.map((p) => p.count),
			[31, 21, 18],
		);
		assert.equal(v.result.validationErrors.length, 0);
		assert.equal(v.result.painPoints[0].evidence.length, 44);
		const md = publicReport(v);
		assert.ok(v.report.includes("评论 ID | 评论原文片段"));
		for (const r of v.reviews) assert.ok(!md.includes(r.id) && !md.includes(r.content));
		for (const p of v.result.painPoints) for (const e of p.evidence) assert.ok(!md.includes(e.quote));
	});
test("product and star filters recompute denominators and reports", async () => {
	const r = demo.data.reviews.find((review) => review.rating !== undefined);
	assert.ok(r);
	const s = await summarize(demo, r.productId, r.rating);
	assert.ok(s.stats.total > 0 && s.stats.total < demo.data.reviews.length);
	assert.equal(s.stats.total, s.rows.length);
	assert.ok(s.reviews.every((x) => x.productId === r.productId && x.rating === r.rating));
	assert.ok(s.result.painPoints.every((p) => p.rate === p.count / s.reviews.length));
	assert.equal((await summarize(demo, "unknown product")).report, "");
});
test("CSV parser supports BOM, commas, newlines, duplicate detection and warnings", () => {
	const csv =
		'\uFEFFid,productId,productName,content,rating\r\n1,p,口红,"颜色好看,\n很自然",2\r\n1,p,口红,重复,2\r\n2,p,口红,一般,9';
	const data = parseFile(csv, "reviews.CSV");
	assert.equal(data.stats.total, 2);
	assert.equal(data.stats.averageRating, 2);
	assert.equal(data.warnings.length, 2);
	assert.equal(data.reviews[0].content, "颜色好看,\n很自然");
});
test("invalid inputs stop before inference", () => {
	for (const [s, n] of [
		["", "bad.csv"],
		["name,content", "bad.csv"],
		["{}", "bad.json"],
		["{?", "bad.json"],
		["[]", "bad.txt"],
	]) {
		assert.throws(() => parseFile(s, n), Invalid);
	}
});
test("no sentiment is invented for fresh data", async () => {
	const s = await summarize(await fromUpload({ name: "r.json", text: JSON.stringify({ reviews: [sample] }) }, demo));
	assert.equal(s.rows.length, 0);
	assert.equal(s.result.analyzedReviews, 0);
	assert.equal(s.report, "");
	assert.equal(s.result.painPoints.length, 0);
});
test("replay requires identical id, product and text", async () => {
	const r = demo.data.reviews[0];
	for (const [input, n] of [
		[r, 1],
		[{ ...r, content: "changed" }, 0],
		[{ ...r, id: "other" }, 0],
		[{ ...r, productId: "other" }, 0],
	] as const) {
		const s = await fromUpload({ name: "r.json", text: JSON.stringify([input]) }, demo);
		assert.equal(s.rows.size, n);
	}
});
test("a valid attached analysis remains distinct from live model results", async () => {
	const v = await summarize(await fromUpload(attached, demo));
	assert.equal(v.source, "attached");
	assert.ok(v.report.includes("午饭后掉色了。"));
	const md = publicReport(v);
	assert.ok(md.includes("持妆未达预期"));
	for (const text of ["secret123", "午饭后", "测试产品名称", "private.csv"]) assert.ok(!md.includes(text));
});
test("reject foreign IDs, duplicate results, unknown attributes, invalid sentiment and fabricated evidence", async () => {
	for (const change of [{ reviewId: "other" }, { aspect: "无效" }, { sentiment: "incorrect" }, { evidence: "喜欢" }]) {
		await assert.rejects(
			() =>
				fromUpload({ ...attached, results: [{ ...first, aspects: [{ ...first.aspects[0], ...change }] }] }, demo),
			Invalid,
		);
	}
	await assert.rejects(() => fromUpload({ ...attached, results: [first, first] }, demo), Invalid);
});
test("failures and missing rows do not count as neutral or leak their reasons into shared reports", async () => {
	const s = await fromUpload(
		{
			...attached,
			text: JSON.stringify([
				sample,
				{ ...sample, id: "z", content: "另一条" },
				{ ...sample, id: "y", content: "还未分析" },
			]),
			results: [first, { reviewId: "z", status: "failed", code: "model-error", reason: "privateFailure" }],
		},
		demo,
	);
	const v = await summarize(s);
	assert.equal(v.result.analyzedReviews, 1);
	assert.equal(v.result.failedReviews, 1);
	assert.equal(v.result.coverageRate, 1 / 3);
	assert.ok(v.report.includes("privateFailure"));
	assert.ok(!publicReport(v).includes("privateFailure"));
	assert.equal(v.result.aspectStats[0].sentiments.neutral.count, 0);
});
