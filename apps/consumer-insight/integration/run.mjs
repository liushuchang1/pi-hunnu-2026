import { execFileSync } from "node:child_process";
import {
	copyFileSync,
	existsSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "consumer-code-"));
const file = (name) => join(dir, name);
try {
	const sentiment = "19d7a51b44eab9d06f2427bb13c0dc6cc3ffe068";
	const insights = "c97a2d37e201baf2a4258c165cb5b6ac4b3ef46d";
	for (const [name, rev] of Object.entries({
		"data.ts": null,
		"report.ts": null,
		"sentiment.ts": sentiment,
		"prompts.ts": sentiment,
		"insights.ts": insights,
	})) {
		const path = `src/${name}`;
		if (existsSync(path) || !rev) copyFileSync(path, file(name));
		else {
			console.log("Pending PR:", name, rev);
			writeFileSync(
				file(name),
				execFileSync("git", ["show", `${rev}:apps/consumer-insight/${path}`]),
			);
		}
	}
	for (const name of ["pipeline.mjs", "extension.mjs"])
		copyFileSync(`integration/${name}`, file(name));
	copyFileSync("integration/system.test.mjs", file("system.test.mjs"));
	execFileSync(
		process.execPath,
		["--test", "--test-reporter=spec", file("system.test.mjs")],
		{ stdio: "inherit" },
	);
} finally {
	rmSync(dir, { recursive: true, force: true });
}
