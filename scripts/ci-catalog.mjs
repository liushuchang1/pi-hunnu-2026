import { readFileSync, writeFileSync } from "node:fs";
import { INDIVIDUAL_MODEL_IDS } from "../packages/ai/catalog/providers/qwen-token-plan-individual.ts";

// This checkout includes the Qwen gateway and Copilot effort changes between
// v1.5.2 and v1.6.0. Keep other providers on the repository's Nix baseline.
const [basePath, nextPath] = process.argv.slice(2);
const base = JSON.parse(readFileSync(basePath, "utf8"));
const next = JSON.parse(readFileSync(nextPath, "utf8"));
for (const id of Object.keys(base)) {
	if (id.startsWith("qwen-token-plan")) {
		const individual = id.startsWith("qwen-token-plan-individual");
		base[id] = next[id].filter(model => !individual || INDIVIDUAL_MODEL_IDS.has(model.id));
		// The local Qwen provider still uses the pre-1.6 developer role contract.
		for (const model of base[id]) model.compat.supportsDeveloperRole = false;
	}
}
for (const model of base["github-copilot"]) {
	if (model.api !== "openai-completions") continue;
	const update = next["github-copilot"].find(item => item.id === model.id);
	model.compat.supportsReasoningEffort = update?.compat?.supportsReasoningEffort ?? false;
}
writeFileSync(basePath, JSON.stringify(base));
