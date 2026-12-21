import { createServer, type IncomingMessage } from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { analyzeSentiment } from "../../src/sentiment.ts";
import { getDemo, fromUpload, summarize, Invalid, type Dataset } from "./data.ts";
import { available, localModel, scheduleStop, stopWorker } from "./local.ts";

const root = resolve(import.meta.dirname, "..");
const host = "127.0.0.1";
const port = Number(process.env.CI_WEB_PORT || 4317);
const origin = `http://${host}:${port}`;
const out = await build({
  absWorkingDir: root,
  entryPoints: ["client/main.tsx"],
  bundle: true,
  tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  write: false,
  target: "es2022",
});
const files = new Map<string, [string, Uint8Array]>([
  ["/app.js", ["text/javascript", out.outputFiles[0].contents]],
]);
for (const [p, mime] of Object.entries({
  "index.html": "text/html",
  "logo.svg": "image/svg+xml",
  "app.css": "text/css",
  "beauty.png": "image/png",
})) {
  files.set(p === "index.html" ? "/" : "/" + p, [mime, await readFile(resolve(root, "public", p))]);
}
const demo = await getDemo(process.env.CI_ARCHIVE_DIR);
const uploads = new Map<string, Dataset>();
let active = "";
async function jsonRequest(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.headers["content-type"] !== "application/json" || req.headers["x-consumer-insight"] !== "1")
    throw new Invalid("请求格式错误。");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 12 * 1024 * 1024) throw new Invalid("请求超过 12 MB，请分批导入。");
    chunks.push(part);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString());
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Invalid("数据格式错误。");
  return body;
}
const app = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  if (
    req.headers.host !== host + ":" + port ||
    (req.headers.origin && req.headers.origin !== origin) ||
    (req.headers["sec-fetch-site"] && !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
  ) {
    res.writeHead(403);
    res.end();
    return;
  }
  const path = req.url?.split("?")[0] ?? "";
  const file = files.get(path);
  if (file && req.method === "GET") {
    res.writeHead(200, { "Content-Type": file[0] });
    res.end(file[1]);
    return;
  }
  if (req.method !== "POST" || !["/api/view", "/api/import", "/api/run"].includes(path)) {
    res.writeHead(404);
    res.end();
    return;
  }
  const json = (body: unknown, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };
  try {
    const body = await jsonRequest(req);
    let set = body.key === "demo" || body.key === demo.key ? demo : uploads.get(String(body.key));
    if (path === "/api/import") {
      set = await fromUpload(body, demo);
      uploads.set(set.key, set);
      if (uploads.size > 8) {
        const old = [...uploads.keys()].find((k) => k !== active);
        if (old) uploads.delete(old);
      }
    }
    if (!set) throw new Invalid("数据已过期，请重新导入或刷新页面。");
    if (path === "/api/run") {
      if (active) throw new Invalid("本地模型正在分析其他任务，请稍后再试。");
      const todo = set.data.reviews.filter((r) => set.rows.get(r.id)?.status !== "ok");
      if (!todo.length) throw new Invalid("这份数据已全部分析。");
      if (!available()) throw new Invalid("未检测到本地模型。");
      const controller = new AbortController();
      const signal = controller.signal;
      res.once("close", () => controller.abort());
      active = set.key;
      res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8" });
      const send = (row: object) => res.write(JSON.stringify(row) + "\n");
      try {
        send({ done: 0, total: todo.length, failed: 0 });
        const model = await localModel(signal);
        let done = 0,
          failed = 0,
          consecutive = 0;
        for (const review of todo) {
          if (signal.aborted) break;
          const [row] = await analyzeSentiment([review], model);
          if (signal.aborted) break;
          if (row.status === "failed") {
            failed++;
            if (row.code === "model-error") {
              row.reason = "本地推理未完成，可能为超时、文本过长或推理服务中断。";
            }
          }
          consecutive = row.status === "failed" && row.code === "model-error" ? consecutive + 1 : 0;
          set.rows.set(review.id, row);
          set.localIds.add(review.id);
          send({ done: ++done, total: todo.length, failed });
          if (consecutive >= 3 && done < todo.length)
            throw new Invalid("本地模型连续三次未完成推理，已停止。可稍后重试。");
        }
      } catch (err) {
        if (!signal.aborted)
          send({ error: err instanceof Invalid ? err.message : "本地模型运行异常，已保留完成的评论。" });
      } finally {
        active = "";
        if (signal.aborted) stopWorker();
        else scheduleStop();
        res.end();
      }
      return;
    }
    const product = typeof body.product === "string" ? body.product : "";
    const rating = typeof body.rating === "number" ? body.rating : 0;
    const view = await summarize(set, product, rating);
    json({
      ...view,
      demoName: demo.name,
      model: available(),
      pending: set.data.reviews.filter((r) => set.rows.get(r.id)?.status !== "ok").length,
    });
  } catch (err) {
    const message =
      err instanceof Invalid
        ? err.message
        : err instanceof SyntaxError
          ? "无效的 JSON 文件。"
          : "处理失败，请检查输入文件。";
    if (!res.headersSent) json({ error: message }, 400);
  }
});
function openPage() {
  if (process.argv.includes("--open") && process.platform === "win32") {
    const explorer = spawn("explorer.exe", [origin], { windowsHide: true, stdio: "ignore" });
    explorer.on("error", () => console.log("请在浏览器打开 " + origin));
    explorer.unref();
  }
}
app.on("error", async () => {
  const probe = await fetch(origin, { redirect: "error", signal: AbortSignal.timeout(1200) }).catch(() => null);
  if (probe?.ok && (await probe.text()).includes("ConsumerInsight · 美妆消费者洞察")) {
    console.log("工作台已启动 " + origin);
    openPage();
    return;
  }
  console.error("端口不可用，请检查 " + origin + " 或设置 CI_WEB_PORT。");
  process.exitCode = 1;
});
app.listen(port, host, () => {
  console.log("ConsumerInsight  " + origin + "   Ctrl+C 停止");
  openPage();
});
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.once(sig, () => {
    stopWorker();
    process.exit(0);
  });
