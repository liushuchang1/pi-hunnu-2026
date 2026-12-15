import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AssistantMessage, Model } from "@earendil-works/pi-ai";
import { evidenceExcerpts, sentimentOutputSchema } from "../src/prompts.ts";
import { analyzeSentiment, createPiSentimentModel, saveSentimentResults } from "../src/sentiment.ts";
import fixtures from "./fixtures/sentiment-manual.json" with { type: "json" };
import regression from "./fixtures/sentiment-regression.json" with { type: "json" };

const { review, expected } = fixtures[0];
const valid = JSON.stringify({ reviewId: review.id, aspects: expected });

describe("ABSA contract with injected model replies (offline)", () => {
	for (const { review, expected: annotated } of [...fixtures, ...regression]) {
		it(review.id, async () => {
			const expected = annotated.map((row) => ({ ...row, aspect: row.aspect === "其他" ? "其他：气味" : row.aspect }));
			const results = await analyzeSentiment([review], async (request) => {
				assert.equal(request.messages.length, 1);
				const message = request.messages[0];
				assert.equal(message.role, "user");
				assert.equal(typeof message.content, "string");
				assert.ok(
					String(message.content).endsWith(
						JSON.stringify({
							reviewId: review.id,
							content: review.content,
							excerpts: evidenceExcerpts(review.content).map((text, i) => [i + 1, text]),
						}),
					),
				);
				assert.ok(request.systemPrompt?.includes("evidence"));
				return JSON.stringify({ reviewId: review.id, aspects: expected });
			});
			assert.deepEqual(results, [
				{
					reviewId: review.id,
					status: "ok",
					aspects: expected.map((row) => ({ reviewId: review.id, ...row })),
				},
			]);
		});
	}
	const cases: [string, string, string][] = [
		["invalid JSON", "not json", "invalid-json"],
		["invalid envelope", "null", "invalid-output"],
		[
			"truncated ID even when empty",
			JSON.stringify({ reviewId: review.id.slice(0, -1), aspects: [] }),
			"invalid-output",
		],
		["missing aspects", JSON.stringify({ reviewId: review.id }), "invalid-output"],
		["aspects is not an array", JSON.stringify({ reviewId: review.id, aspects: {} }), "invalid-output"],
	];
	for (const [name, row] of Object.entries({
		"non-object": null,
		"unknown aspect": { ...expected[0], aspect: "快递" },
		"unnamed other aspect": { ...expected[0], aspect: "其他：" },
		"unresolved reference": { aspect: "质地", sentiment: "neutral", evidenceId: 2 },
		"zero reference": { aspect: "质地", sentiment: "neutral", evidenceId: 0 },
		"fractional reference": { aspect: "质地", sentiment: "neutral", evidenceId: 1.5 },
		"string reference": { aspect: "质地", sentiment: "neutral", evidenceId: "1" },
		"both reference and literal": { ...expected[0], evidenceId: 1 },
		"invalid polarity": { ...expected[0], sentiment: "mixed" },
		"paraphrased evidence": { ...expected[0], evidence: "a gorgeous berry color" },
		"whitespace evidence": { ...expected[0], evidence: " " },
		"missing evidence": { aspect: "色号", sentiment: "positive" },
		"non-string evidence": { ...expected[0], evidence: 3 },
		"unexpected field": { ...expected[0], reviewId: "wrong" },
	})) {
		cases.push([name, JSON.stringify({ reviewId: review.id, aspects: [...expected, row] }), "invalid-output"]);
	}
	for (const [name, response, code] of cases) {
		it(name, async () => {
			const [result] = await analyzeSentiment([review], async () => response);
			assert.equal(result.status, "failed");
			assert.equal(result.reviewId, review.id);
			assert.equal(result.code, code);
			assert.ok(result.reason);
			assert.ok(!("aspects" in result));
		});
	}
	it("records a model failure and continues with the next review", async () => {
		const failedId = "review-that-times-out";
		let calls = 0;
		const [failure, success] = await analyzeSentiment([{ ...review, id: failedId }, review], async () => {
			if (++calls === 1) throw new Error("Timed out");
			return valid;
		});
		assert.deepEqual(failure, { reviewId: failedId, status: "failed", code: "model-error", reason: "Timed out" });
		assert.equal(success.status, "ok");
	});
	it("empty input makes no calls", async () => {
		assert.deepEqual(await analyzeSentiment([], async () => assert.fail("unexpected model request")), []);
	});
	it("blank review content is recorded before calling the model", async () => {
		const [result] = await analyzeSentiment([{ ...review, content: " \n " }], async () =>
			assert.fail("unexpected call"),
		);
		assert.equal(result.status, "failed");
		assert.equal(result.code, "empty-content");
	});
	it("constrains evidence choices to original clauses and keeps prices intact", () => {
		const text = "It cost $1,299.50. 颜色很好看，但是容易掉色。";
		const excerpts = evidenceExcerpts(text);
		assert.deepEqual(excerpts, ["It cost $1,299.50.", "颜色很好看，", "但是容易掉色。"]);
		assert.ok(excerpts.every((quote) => text.includes(quote)));
		assert.deepEqual(
			sentimentOutputSchema("full-id", excerpts).properties.aspects.items.properties.evidenceId.enum,
			[1, 2, 3],
		);
	});
	// Issue #4: long reviews previously returned an incomplete JSON document on length.
	it("retries only a truncated completion, with one larger bounded budget", async () => {
		const model: Model<"openai-completions"> = {
			id: "unit",
			name: "unit",
			provider: "unit",
			api: "openai-completions",
			baseUrl: "http://localhost",
			reasoning: false,
			input: ["text"],
			contextWindow: 8192,
			maxTokens: 3072,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		};
		for (const finalStop of ["stop", "length"] as const) {
			const limits: (number | undefined)[] = [];
			const row = { aspect: "shade", sentiment: "positive", evidenceId: 1 };
			const complete = createPiSentimentModel(
				{
					async complete(selected, _, options) {
						assert.equal(selected, model);
						assert.equal(options?.maxRetries, 0);
						limits.push(options?.maxTokens);
						const reply: AssistantMessage = {
							role: "assistant",
							api: model.api,
							provider: model.provider,
							model: model.id,
							content: [{ type: "text", text: JSON.stringify({ reviewId: review.id, aspects: [row, row] }) }],
							stopReason: limits.length === 1 ? "length" : finalStop,
							timestamp: 0,
							usage: {
								input: 10,
								output: 20,
								totalTokens: 30,
								cacheRead: 0,
								cacheWrite: 0,
								cost: { ...model.cost, total: 0 },
							},
						};
						return reply;
					},
				},
				model,
			);
			const [result] = await analyzeSentiment([review], complete);
			assert.deepEqual(limits, [1024, 2048]);
			assert.equal(result.reviewId, review.id);
			if (finalStop === "length") {
				assert.equal(result.status, "failed");
				assert.match(result.reason, /length.*limit=2048/);
				assert.ok(!("aspects" in result));
			} else {
				assert.equal(result.status, "ok");
				assert.deepEqual(result.aspects, [
					{ reviewId: review.id, aspect: "色号", sentiment: row.sentiment, evidence: review.content },
				]);
			}
		}
	});
	it("passes the current review ID and selected model to Pi's structured request", async () => {
		const model: Model<"openai-completions"> = {
			id: "offline",
			name: "offline",
			api: "openai-completions",
			provider: "test",
			baseUrl: "http://localhost",
			reasoning: false,
			input: ["text"],
			contextWindow: 8192,
			maxTokens: 512,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		};
		const complete = createPiSentimentModel(
			{
				async complete(selected, request, options) {
					assert.equal(selected, model);
					assert.equal(request.messages[0].role, "user");
					assert.equal(options?.maxTokens, 512);
					assert.deepEqual(options?.samplingParams?.response_format, {
						type: "json_schema",
						json_schema: {
							name: "absa",
							strict: true,
							schema: sentimentOutputSchema(review.id, evidenceExcerpts(review.content)),
						},
					});
					throw new Error("Pi connection unavailable");
				},
			},
			model,
			"json-schema",
		);
		assert.deepEqual(await analyzeSentiment([review], complete), [
			{
				status: "failed",
				reviewId: review.id,
				code: "model-error",
				reason: "Pi connection unavailable",
			},
		]);
	});
	it("saves successes and failures as JSON and replaces an earlier batch", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pi-absa-"));
		try {
			const path = join(dir, "nested", "results.json");
			const batch = [
				...(await analyzeSentiment([review], async () => valid)),
				...(await analyzeSentiment([fixtures[1].review], async () => "{")),
			];
			await saveSentimentResults(path, []);
			await saveSentimentResults(path, batch);
			assert.deepEqual(JSON.parse(await readFile(path, "utf8")), batch);
			assert.deepEqual(await readdir(join(dir, "nested")), ["results.json"]);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
