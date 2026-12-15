import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Api, Context, Model, Models } from "@earendil-works/pi-ai";
import {
	aspectLabels,
	beautyAspects,
	evidenceExcerpts,
	otherAspectPattern,
	sentimentOutputSchema,
	sentimentPrompt,
} from "./prompts.ts";

// Compatible with the team contract until Issue #2 provides the shared module.
export interface Review {
	id: string;
	productId: string;
	productName: string;
	content: string;
	rating?: number;
	timestamp?: string;
	verifiedPurchase?: boolean;
}

export interface AspectSentiment {
	reviewId: string;
	aspect: string;
	sentiment: "positive" | "neutral" | "negative";
	evidence: string;
}

export type ReviewAnalysis =
	| { reviewId: string; status: "ok"; aspects: AspectSentiment[] }
	| {
			reviewId: string;
			status: "failed";
			code: "empty-content" | "model-error" | "invalid-json" | "invalid-output";
			reason: string;
	  };

export type SentimentModel = (request: Context, reviewId: string, excerpts: readonly string[]) => Promise<string>;

/** Bind to ctx.modelRegistry and ctx.model. Select json-schema on endpoints supporting OpenAI response_format. */
export function createPiSentimentModel(
	registry: Pick<Models, "complete">,
	model: Model<Api>,
	format: "prompt" | "json-schema" = "prompt",
): SentimentModel {
	return async (request, reviewId, excerpts) => {
		const responseFormat =
			format === "json-schema"
				? {
						type: "json_schema",
						json_schema: { name: "absa", strict: true, schema: sentimentOutputSchema(reviewId, excerpts) },
					}
				: undefined;
		const ceiling = Math.min(2048, model.maxTokens);
		const firstBudget = Math.min(1024, ceiling);
		const run = (maxTokens: number) =>
			registry.complete(model, request, {
				maxTokens,
				maxRetries: 0,
				...(responseFormat && { samplingParams: { response_format: responseFormat } }),
			});
		let budget = firstBudget;
		let reply = await run(budget);
		if (reply.stopReason === "length" && firstBudget < ceiling) {
			budget = ceiling;
			reply = await run(budget);
		}
		if (reply.stopReason !== "stop") {
			throw new Error(
				`Pi ${model.id}: ${reply.stopReason} (output=${reply.usage.output}, limit=${budget}): ${reply.errorMessage ?? "incomplete response"}`,
			);
		}
		return reply.content
			.filter((block) => block.type === "text")
			.map((block) => block.text)
			.join("");
	};
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const allowedAspects: ReadonlySet<string> = new Set(beautyAspects);
const translatedAspects = new Map<string, string>(Object.entries(aspectLabels));
const namedOther = new RegExp(otherAspectPattern, "u");

function validateOutput(review: Review, excerpts: string[], value: unknown): AspectSentiment[] {
	if (!isObject(value) || value.reviewId !== review.id) {
		throw new Error("reviewId must match the complete input ID");
	}
	if (!Array.isArray(value.aspects) || Object.keys(value).length !== 2) {
		throw new Error("Expected exactly reviewId and an aspects array");
	}
	const records = new Map<string, AspectSentiment>();
	for (const [i, row] of value.aspects.entries()) {
		if (!isObject(row) || Object.keys(row).length !== 3) {
			throw new Error(`aspects[${i}] must contain one aspect, one sentiment and one evidence reference`);
		}
		const { sentiment, evidenceId } = row;
		const aspect = typeof row.aspect === "string" ? (translatedAspects.get(row.aspect) ?? row.aspect) : undefined;
		if (
			typeof aspect !== "string" ||
			!(allowedAspects.has(aspect) || (namedOther.test(aspect) && aspect.trim() === aspect))
		) {
			throw new Error(`aspects[${i}].aspect is outside the allowed beauty attributes`);
		}
		if (sentiment !== "positive" && sentiment !== "neutral" && sentiment !== "negative") {
			throw new Error(`aspects[${i}].sentiment is invalid`);
		}
		// Custom callers can still supply a literal quote. Only numbered, in-range references resolve here.
		const evidence =
			"evidenceId" in row
				? typeof evidenceId === "number" && Number.isInteger(evidenceId)
					? excerpts[evidenceId - 1]
					: undefined
				: row.evidence;
		if (typeof evidence !== "string" || !evidence.trim() || !review.content.includes(evidence)) {
			throw new Error(`aspects[${i}].evidence must be a nonblank exact substring of content`);
		}
		records.set(JSON.stringify([aspect, sentiment, evidence]), { reviewId: review.id, aspect, sentiment, evidence });
	}
	return [...records.values()];
}

async function analyzeReview(review: Review, complete: SentimentModel): Promise<ReviewAnalysis> {
	const reviewId = review.id;
	const excerpts = evidenceExcerpts(review.content);
	if (!excerpts.length) return { reviewId, status: "failed", code: "empty-content", reason: "Review content is blank" };
	let response: string;
	try {
		response = await complete(
			{
				systemPrompt: sentimentPrompt,
				messages: [
					{
						role: "user",
						content: JSON.stringify({
							reviewId,
							content: review.content,
							excerpts: excerpts.map((text, i) => [i + 1, text]),
						}),
						timestamp: Date.now(),
					},
				],
			},
			reviewId,
			excerpts,
		);
	} catch (error) {
		return {
			reviewId,
			status: "failed",
			code: "model-error",
			reason: error instanceof Error ? error.message : "Model request failed",
		};
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(response);
	} catch {
		return { reviewId, status: "failed", code: "invalid-json", reason: "Model response is not valid JSON" };
	}
	try {
		return { reviewId, status: "ok", aspects: validateOutput(review, excerpts, parsed) };
	} catch (error) {
		return {
			reviewId,
			status: "failed",
			code: "invalid-output",
			reason: error instanceof Error ? error.message : "Invalid model response",
		};
	}
}

/** Return one outcome per input, in order. A failed review contributes no assertions. */
export async function analyzeSentiment(
	reviews: readonly Review[],
	complete: SentimentModel,
): Promise<ReviewAnalysis[]> {
	const results: ReviewAnalysis[] = [];
	for (const review of reviews) {
		results.push(await analyzeReview(review, complete));
	}
	return results;
}

/** Replace the JSON file only after the entire batch has been written. */
export async function saveSentimentResults(path: string, results: readonly ReviewAnalysis[]): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, `${JSON.stringify(results, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
}
