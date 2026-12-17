// Run from apps/consumer-insight. Never change the working tree to assemble pending PRs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { mockModel, runReport } from "./pipeline.mjs";

const dir = mkdtempSync(join(tmpdir(), "consumer-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = (name) => join(dir, name);
const fixture = (name) => resolve("test/fixtures", name);
const read = (p) => readFileSync(p, "utf8").replaceAll("\r\n", "\n");

const sample = JSON.parse(read(fixture("report-example.json")));
writeFileSync(file("reviews.json"), JSON.stringify(sample.rows));

test("TC01 CSV to Markdown: 104 reviews, 18 products, no invented pain points", async () => {
	const out = file("104.md");
	const { stats, result } = await runReport(
		fixture("synthetic_reviews.csv"),
		out,
		mockModel,
		"小组合成评论 · 104 条样本（规则模拟模型响应）",
	);
	assert.deepEqual(stats, {
		total: 104,
		productCount: 18,
		averageRating: 3.9904,
		ratingDistribution: { 1: 2, 2: 4, 3: 22, 4: 41, 5: 35 },
	});
	assert.equal(result.analyzedReviews, 104);
	assert.deepEqual(
		Object.fromEntries(
			result.aspectStats.map(({ aspect, mentionCount, sentiments: s }) => [
				aspect,
				[mentionCount, s.positive.count, s.neutral.count, s.negative.count],
			]),
		),
		{
			包装: [16, 16, 0, 0],
			持妆: [16, 16, 0, 0],
			"其他：气味": [16, 0, 16, 0],
			色号: [16, 16, 0, 0],
			质地: [16, 16, 0, 0],
			妆效: [16, 16, 0, 0],
			使用体验: [8, 8, 0, 0],
		},
	);
	assert.equal(result.validationErrors.length, 0);
	assert.equal(read(out), read("docs/report-104.md"));
	assert.equal(result.painPoints.length, 0);
	assert.match(read(out), /无法列出痛点/);
});
test("TC01 JSON: ties, exact quotes, failed inference and saved report", async () => {
	const out = file("example.md");
	const { result } = await runReport(
		file("reviews.json"),
		out,
		mockModel,
		sample.name,
	);
	assert.deepEqual(
		result.painPoints.map((p) => p.rank),
		[1, 2, 2],
	);
	assert.equal(result.failedReviews, 1);
	assert.equal(result.validationErrors.length, 0);
	assert.equal(read(out), read("docs/report-example.md"));
});
writeFileSync(file("bad.json"), "{");
for (const input of [
	file("missing.csv"),
	file("bad.json"),
	...[
		"empty.csv",
		"unclosed-quote.csv",
		"bad-header.csv",
		"all-invalid.csv",
	].map(fixture),
]) {
	test(`TC02 reject ${input.split(/[\\/]/).pop()} before inference`, async () => {
		let calls = 0;
		const out = file("invalid.md");
		await assert.rejects(
			runReport(input, out, async () => {
				calls++;
				return "{}";
			}),
			(e) =>
				e instanceof Error && e.message.length > 0 && !(e instanceof TypeError),
		);
		assert.equal(calls, 0);
		assert.equal(existsSync(out), false);
	});
}
test("TC02 invalid model output cannot become evidence", async () => {
	await assert.rejects(
		runReport(file("reviews.json"), file("failed.md"), async (_, reviewId) =>
			JSON.stringify({
				reviewId,
				aspects: [{ aspect: "包装", sentiment: "negative", evidenceId: 999 }],
			}),
		),
		/没有成功分析/,
	);
	assert.equal(existsSync(file("failed.md")), false);
});

for (const target of [
	"README.md",
	"apps/consumer-insight/test/fixtures/read-check.md",
]) {
	test(
		`TC03 Pi CLI: generate report, read ${target} and reply offline`,
		{ timeout: 60000 },
		async (t) => {
			const requests = [];
			const server = createServer(async (req, res) => {
				let body = "";
				for await (const chunk of req) body += chunk;
				requests.push(JSON.parse(body));
				const n = requests.length;
				const delta =
					n <= 2
						? {
								role: "assistant",
								tool_calls: [
									{
										index: 0,
										id: `call_${n}`,
										type: "function",
										function: {
											name: n === 1 ? "generate_report" : "read",
											arguments:
												n === 1
													? "{}"
													: JSON.stringify({ path: target, limit: 3 }),
										},
									},
								],
							}
						: { role: "assistant", content: "PI_CHAT_OK" };
				res.writeHead(200, { "Content-Type": "text/event-stream" });
				for (const [d, reason] of [
					[delta, null],
					[{}, n <= 2 ? "tool_calls" : "stop"],
				]) {
					res.write(
						`data: ${JSON.stringify({ id: "test", object: "chat.completion.chunk", created: 1, model: "local", choices: [{ index: 0, delta: d, finish_reason: reason }] })}\n\n`,
					);
				}
				res.end("data: [DONE]\n\n");
			});
			server.listen(0, "127.0.0.1");
			await once(server, "listening");
			t.after(() => {
				server.close();
				server.closeAllConnections();
			});
			writeFileSync(
				file("models.json"),
				JSON.stringify({
					providers: {
						offline: {
							baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
							api: "openai-completions",
							apiKey: "fixture",
							models: [{ id: "local" }],
						},
					},
				}),
			);
			const env = {
				PI_CODING_AGENT_DIR: dir,
				PI_SKIP_VERSION_CHECK: "1",
				TEST_INPUT: fixture("synthetic_reviews.csv"),
				TEST_OUTPUT: file("pi.md"),
				NO_PROXY: "127.0.0.1",
			};
			for (const key of [
				"PATH",
				"SystemRoot",
				"TEMP",
				"TMP",
				"HOME",
				"USERPROFILE",
				"COMSPEC",
				"PATHEXT",
			])
				if (process.env[key]) env[key] = process.env[key];
			const child = spawn(
				process.execPath,
				[
					"--import",
					"./packages/coding-agent/src/experimental/source-resolver.ts",
					"packages/coding-agent/src/cli.ts",
					"-na",
					"-ne",
					"-nc",
					"-ns",
					"-np",
					"--no-session",
					"--tools",
					"read,generate_report",
					"-e",
					join(import.meta.dirname, "extension.mjs"),
					"--provider",
					"offline",
					"--model",
					"local",
					"-p",
					`Generate a report, read ${target} and say hello.`,
				],
				{
					cwd: resolve("../.."),
					env,
					timeout: 45000,
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			let output = "";
			for (const stream of [child.stdout, child.stderr])
				stream.on("data", (chunk) => {
					output += chunk;
				});
			const [code] = await once(child, "close");
			assert.equal(code, 0, output);
			assert.match(output, /PI_CHAT_OK/);
			assert.equal(requests.length, 3);
			const tools = requests[0].tools.map((tool) => tool.function.name);
			for (const name of ["read", "generate_report"])
				assert.ok(tools.includes(name), tools.join(",") + output);
			const responses = requests[2].messages.filter((m) => m.role === "tool");
			assert.match(JSON.stringify(responses[0]), /Report rows: 104/);
			const expected = read(resolve("../..", target))
				.trimEnd()
				.split("\n")
				.slice(0, 3)
				.join("\n")
				.trimEnd()
				.split("\n");
			const content = responses[1].content;
			const actual =
				typeof content === "string"
					? content
					: content.map((part) => part.text).join("");
			const lines = actual
				.replaceAll("\r\n", "\n")
				.replace(/\n\n\[\d+ more lines in file\.[\s\S]*$/u, "")
				.trimEnd()
				.split("\n");
			assert.deepEqual(lines, expected);
			assert.match(read(file("pi.md")), /104 条有效评论/);
		},
	);
}
// The original dataset stays local. Never print quotes or upload generated files.
const demo = resolve("../../datasets/demo/beauty_demo.csv");
test(
	"TC01 local demo: validate ranked evidence against originals",
	{ skip: !existsSync(demo) },
	async () => {
		const out = file("demo.md");
		const { stats, result } = await runReport(
			demo,
			out,
			async (_, reviewId, excerpts) => {
				const rules = [
					["色号", /disappointed in the color|color is way too bold/i],
					["质地", /sticky and messy|really thick/i],
					["妆效", /looks slightly green/i],
				];
				const aspects = rules.flatMap(([aspect, pattern]) => {
					const index = excerpts.findIndex((s) => pattern.test(s));
					return index < 0
						? []
						: [{ aspect, sentiment: "negative", evidenceId: index + 1 }];
				});
				return JSON.stringify({ reviewId, aspects });
			},
			"Demo fixture",
		);
		assert.equal(stats.total, 104);
		assert.equal(stats.productCount, 18);
		assert.equal(stats.averageRating, 3.9904);
		assert.equal(result.analyzedReviews, 104);
		assert.equal(result.validationErrors.length, 0);
		assert.equal(result.painPoints.length, 3);
		const md = read(out);
		for (const p of result.painPoints) {
			assert.ok(p.evidence.length > 0);
			assert.ok(md.includes(p.topic));
		}
	},
);
