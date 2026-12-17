// ConsumerInsight #6：报告统计、证据与保存行为。
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseReviews } from "../src/data.ts";
import { generateReport, type ReportInsights, saveReport } from "../src/report.ts";

function sample() {
	const data = parseReviews(
		JSON.stringify(
			["瓶盖松动 | 漏液", "无意见", "尚未使用"].map((content, i) => ({
				id: `r${i}`,
				productId: "p",
				productName: "样品",
				content,
			})),
		),
		"json",
	);
	assert.ok(data.ok);
	const result: ReportInsights = {
		totalReviews: 3,
		analyzedReviews: 1,
		failedReviews: 1,
		coverageRate: 1 / 3,
		aspectStats: [
			{
				aspect: "包装",
				mentionCount: 1,
				sentiments: {
					positive: { count: 1, rate: 1 },
					neutral: { count: 0, rate: 0 },
					negative: { count: 1, rate: 1 },
				},
			},
		],
		painPoints: [
			{
				rank: 1,
				topic: "包装未达预期",
				need: "可靠密封",
				suggestion: "测试密封性",
				count: 1,
				rate: 1 / 3,
				evidenceIds: ["r0"],
				evidence: [
					{ reviewId: "r0", quote: "瓶盖松动 | 漏液" },
					{ reviewId: "r0", quote: "漏液" },
				],
			},
		],
		warnings: [],
		validationErrors: [],
	};
	return { data, result };
}

test("同一 ID 多段证据只计一次，区分未分析、失败和缺失评分", () => {
	const { data, result } = sample();
	const md = generateReport(data, result, "<img>\n# 标题");
	assert.match(md, /涉及 1 条评论（33.33%）/);
	assert.match(md, /瓶盖松动 &#124; 漏液/);
	assert.doesNotMatch(md, /<img>|NaN|Infinity/);
	assert.match(md, /平均评分暂无数据/);
	assert.match(md, /失败 1 条，缺少分析记录 1 条/);
	assert.equal(md, generateReport(data, result, "<img>\n# 标题"));
});
test("导入失败不生成空报告", () => {
	assert.throws(() => generateReport(parseReviews("[]", "json"), sample().result), /导入失败|评论集为空/);
});
test("无有效属性时不补造痛点或无效引文", () => {
	const { data, result } = sample();
	const md = generateReport(data, {
		...result,
		aspectStats: [],
		painPoints: [],
		validationErrors: [{ reviewId: "r0", reason: "无效片段" }],
	});
	assert.match(md, /无法列出痛点/);
	assert.match(md, /排除 1 条/);
	assert.doesNotMatch(md, /无效片段|第 1 名/);
});
test("拒绝伪造的评分和越界的分析数量", () => {
	const { data, result } = sample();
	assert.throws(() => generateReport(data, { ...result, analyzedReviews: 4 }), /计数/);
	data.stats.ratingDistribution[5] = 2;
	assert.throws(() => generateReport(data, result), /基础统计/);
});
test("拒绝缺失 ID、错误排名和错误属性计数", () => {
	const { data, result } = sample();
	const p = result.painPoints[0]!;
	assert.throws(() => generateReport(data, { ...result, painPoints: [{ ...p, evidenceIds: [] }] }), /引文/);
	assert.throws(() => generateReport(data, { ...result, painPoints: [{ ...p, rank: 2 }] }), /排名/);
	assert.throws(
		() => generateReport(data, { ...result, aspectStats: [{ ...result.aspectStats[0]!, mentionCount: 3 }] }),
		/提及数/,
	);
});
test("嵌套目录保存，校验失败时保留原报告", async (t) => {
	const { data, result } = sample();
	const dir = await mkdtemp(join(tmpdir(), "report-test-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const file = join(dir, "reports", "示例.md");
	await saveReport(file, data, result);
	await saveReport(file, data, result, "新版");
	await assert.rejects(
		saveReport(file, data, {
			...result,
			painPoints: [{ ...result.painPoints[0]!, evidence: [{ reviewId: "r0", quote: "编造" }] }],
		}),
		/引文/,
	);
	await assert.rejects(saveReport(join(dir, "source.csv"), data, result), /\.md/);
	assert.equal(await readFile(file, "utf8"), generateReport(data, result, "新版"));
	assert.deepEqual(await readdir(join(dir, "reports")), ["示例.md"]);
});

test("重放联调样本，逐字比对示例报告及并列排名", async () => {
	const fixture = JSON.parse(await readFile(new URL("./fixtures/report-example.json", import.meta.url), "utf8")) as {
		rows: unknown[];
		result: ReportInsights;
		name: string;
	};
	const data = parseReviews(JSON.stringify(fixture.rows), "json");
	const expected = await readFile(new URL("../docs/report-example.md", import.meta.url), "utf8");
	assert.equal(generateReport(data, fixture.result, fixture.name), expected.replaceAll("\r\n", "\n"));
});

test("上游比例舍入或缺失时按计数重算", () => {
	const { data, result } = sample();
	const expected = generateReport(data, result);
	result.coverageRate = 0.3333;
	result.painPoints[0]!.rate = 0.33;
	delete result.aspectStats[0]!.sentiments.positive.rate;
	assert.equal(generateReport(data, result), expected);
});
test("全失败或完全未分析时拒绝输出", () => {
	const { data, result } = sample();
	for (const failedReviews of [0, 3])
		assert.throws(
			() => generateReport(data, { ...result, analyzedReviews: 0, failedReviews, aspectStats: [], painPoints: [] }),
			/没有成功分析/,
		);
});
test("引文排除标点和单字符，保留中文短词与至少三个字母数字", () => {
	const { data, result } = sample();
	data.reviews[0]!.content = "。！？漏液掉色 Dry AB 123";
	const render = (quote: string) =>
		generateReport(data, {
			...result,
			painPoints: [{ ...result.painPoints[0]!, evidence: [{ reviewId: "r0", quote }] }],
		});
	for (const q of ["。", "！？", "漏", "AB", "12", "？漏"]) assert.throws(() => render(q), /引文/);
	for (const q of ["漏液", "掉色", "Dry", "123"]) assert.ok(render(q).includes(q));
});
