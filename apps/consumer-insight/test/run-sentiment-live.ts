/** Explicit live acceptance run. Only the reviews (never the human labels) are sent to Pi. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { type Api, createModels, createProvider, envApiKeyAuth, type Model } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";
import { analyzeSentiment, createPiSentimentModel, type Review, saveSentimentResults } from "../src/sentiment.ts";
import manual from "./fixtures/sentiment-manual.json" with { type: "json" };
import regression from "./fixtures/sentiment-regression.json" with { type: "json" };

it("analyzes reviews through the selected live Pi provider", { skip: process.env.ABSA_LIVE !== "1" }, async () => {
	const outputPath = process.env.ABSA_OUTPUT;
	const id = process.env.ABSA_MODEL_ID;
	if (!outputPath || !id) throw new Error("Set ABSA_MODEL_ID and ABSA_OUTPUT");
	const registry = createModels();
	let model: Model<Api>;
	if (id === "deepseek-v4-pro") {
		registry.setProvider(deepseekProvider());
		const selected = registry.getModel("deepseek", id);
		if (!selected || !(await registry.getAuth("deepseek")))
			throw new Error("Configure Pi's deepseek provider with DEEPSEEK_API_KEY");
		model = selected;
	} else {
		const maxTokens = Number(process.env.ABSA_MAX_TOKENS ?? 2048);
		if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192)
			throw new Error("ABSA_MAX_TOKENS must be between 1 and 8192");
		model = {
			id,
			name: id,
			provider: "local-absa",
			api: "openai-completions",
			baseUrl: process.env.ABSA_BASE_URL ?? "http://127.0.0.1:8080/v1",
			reasoning: false,
			input: ["text"],
			contextWindow: 8192,
			maxTokens,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			samplingParams: { temperature: 0 },
			compat: { supportsDeveloperRole: false, supportsStore: false },
		};
		registry.setProvider(
			createProvider({
				id: model.provider,
				baseUrl: model.baseUrl,
				models: [model],
				api: openAICompletionsApi(),
				auth: { apiKey: envApiKeyAuth("Local server credential", ["ABSA_LOCAL_KEY"]) },
			}),
		);
	}
	const samples = process.env.ABSA_SUITE === "regression" ? regression : manual;
	const reviewsPath = process.env.ABSA_INPUT;
	const reviews: Review[] = reviewsPath
		? JSON.parse(await readFile(reviewsPath, "utf8"))
		: samples.map((s) => s.review);
	const results = await analyzeSentiment(reviews, (request, reviewId, excerpts) => {
		const complete = createPiSentimentModel(
			{
				async complete(selected, context, options) {
					const reply = await registry.complete(selected, context, options);
					console.log(
						JSON.stringify({
							reviewId,
							provider: reply.provider,
							model: reply.model,
							responseModel: reply.responseModel,
							limit: options?.maxTokens,
							input: reply.usage.input,
							output: reply.usage.output,
							stop: reply.stopReason,
						}),
					);
					return reply;
				},
			},
			model,
			id === "deepseek-v4-pro" ? "prompt" : "json-schema",
		);
		return complete(request, reviewId, excerpts);
	});
	await saveSentimentResults(outputPath, results);
	const failures = results.filter((row) => row.status === "failed").length;
	console.log(
		`${id}: ${results.length - failures}/${results.length} reviews passed validation; saved to ${outputPath}`,
	);
	if (!reviewsPath) {
		const mismatches = samples.filter((sample, i) => {
			const result = results[i];
			// The legacy fragrance fixture annotated only the umbrella category.
			const coarse = sample.expected.some((row) => row.aspect === "其他");
			const labels = (rows: { aspect: string; sentiment: string }[]) =>
				rows.map((row) => `${coarse && row.aspect.startsWith("其他：") ? "其他" : row.aspect}/${row.sentiment}`).sort();
			return (
				result.status !== "ok" || JSON.stringify(labels(result.aspects)) !== JSON.stringify(labels(sample.expected))
			);
		});
		console.log(`Exact human label matches: ${samples.length - mismatches.length}/${samples.length}`);
		assert.deepEqual(
			mismatches.map((sample) => sample.review.id),
			[],
			"Reviews differing from human labels",
		);
	}
	assert.equal(failures, 0, "Inspect failed reviews in the saved JSON");
});
