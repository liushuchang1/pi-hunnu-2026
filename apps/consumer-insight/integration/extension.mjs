// Test adapter: expose only the fixture and a temporary output path.
import { mockModel, runReport } from "./pipeline.mjs";
export default function register(pi) {
	pi.registerTool({
		name: "generate_report",
		label: "ConsumerInsight",
		description: "Generate a fixture report",
		parameters: { type: "object", properties: {} },
		async execute() {
			const { stats } = await runReport(
				process.env.TEST_INPUT,
				process.env.TEST_OUTPUT,
				mockModel,
				"Regression",
			);
			return {
				content: [{ type: "text", text: `Report rows: ${stats.total}` }],
				details: { total: stats.total },
			};
		},
	});
}
