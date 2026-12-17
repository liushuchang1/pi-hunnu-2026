// Isolated integration entry until the team extension lands.
import { loadReviews } from "./data.ts";
import { mineInsights } from "./insights.ts";
import { saveReport } from "./report.ts";
import { analyzeSentiment } from "./sentiment.ts";

export async function runReport(input, output, model, name) {
	const data = await loadReviews(input);
	if (!data.ok) throw new Error(data.error.message);
	const analyses = await analyzeSentiment(data.reviews, model);
	const result = await mineInsights(data.reviews, analyses);
	await saveReport(output, data, result, name);
	return { result, stats: data.stats };
}

export async function mockModel(_, reviewId, excerpts) {
	if (reviewId === "demo-06") throw new Error("模拟超时");
	const rules = [
		["The shade looks exactly like the swatch online", "色号", "positive"],
		["The pigment is rich but the finish stays soft", "妆效", "positive"],
		["It glides on smoothly and does not drag", "质地", "positive"],
		["Wear time held up through a full workday", "持妆", "positive"],
		["Packaging feels sturdier than the price suggests", "包装", "positive"],
		["The applicator makes the edges easy to control", "使用体验", "positive"],
		["The scent is faint and disappears quickly", "其他：气味", "neutral"],
		["瓶盖松动", "包装", "negative"],
		["放包里漏液", "包装", "negative"],
		["午饭后就掉色", "持妆", "negative"],
		["价格偏高", "价格", "negative"],
		["颜色很自然", "色号", "positive"],
	];
	const aspects = rules.flatMap(([fragment, aspect, sentiment]) => {
		const i = excerpts.findIndex((s) => s.includes(fragment));
		return i < 0
			? []
			: [
					{
						aspect,
						sentiment,
						evidenceId: i + 1,
					},
				];
	});
	return JSON.stringify({ reviewId, aspects });
}
