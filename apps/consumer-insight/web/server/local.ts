// A loopback-only, on-demand llama.cpp worker. No cloud provider is registered.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as pause } from "node:timers/promises";
import {
  createModels,
  createProvider,
  envApiKeyAuth,
  type Model,
} from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { createPiSentimentModel } from "../../src/sentiment.ts";
import { Invalid } from "./data.ts";

const home = process.env.CI_MODEL_HOME || join(tmpdir(), "consumer-insight-issue4-local");
const binary = join(home, "b7298", "llama-server.exe");
const weights = join(home, "qwen3.gguf");
export const available = () => existsSync(binary) && existsSync(weights);
const host = "127.0.0.1";
const id = "Qwen3-4B-Instruct-2507";
let worker: ChildProcess | undefined;
let idle: NodeJS.Timeout | undefined;
let endpoint = "";

async function sparePort() {
  return new Promise<number>((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, host, () => {
      const a = s.address();
      s.close(() => (a && typeof a === "object" ? ok(a.port) : fail(new Invalid("未找到本地模型端口。"))));
    });
  });
}
export function stopWorker() {
  clearTimeout(idle);
  worker?.kill();
  worker = undefined;
  endpoint = "";
}
export function scheduleStop() {
  clearTimeout(idle);
  idle = setTimeout(stopWorker, 120000);
  idle.unref();
}
process.once("exit", stopWorker);
async function startWorker(signal: AbortSignal) {
  clearTimeout(idle);
  if (worker && endpoint && worker.exitCode === null && !worker.killed) return;
  if (!available()) throw new Invalid("未找到本地 Qwen 权重或推理程序，可导入已有分析结果。");
  stopWorker();
  const port = await sparePort();
  const base = `http://${host}:${port}`;
  const key = randomBytes(24).toString("hex");
  process.env.CI_EPHEMERAL_KEY = key;
  const child = spawn(
    binary,
    [
      "--host",
      host,
      "--port",
      String(port),
      "--model",
      weights,
      "--alias",
      id,
      "--ctx-size",
      "8192",
      "--parallel",
      "1",
      "--n-gpu-layers",
      "99",
      "--api-key",
      key,
      "--no-webui",
    ],
    {
      cwd: home,
      windowsHide: true,
      stdio: "ignore",
      env: { SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir(), PATH: process.env.PATH },
    },
  );
  worker = child;
  let failed = false;
  child.once("error", () => {
    failed = true;
  });
  try {
    for (let i = 0; i < 180; i++) {
      signal.throwIfAborted();
      if (failed || child.exitCode !== null || child.killed)
        throw new Invalid("本地推理程序未能启动，请检查模型文件和可用内存。");
      const res = await fetch(base + "/health", {
        signal: AbortSignal.timeout(800),
        redirect: "error",
        headers: { Authorization: "Bearer " + key },
      }).catch(() => null);
      if (res?.ok) {
        endpoint = base + "/v1";
        return;
      }
      await pause(500, undefined, { signal });
    }
    throw new Invalid("本地推理服务启动超时。");
  } catch (e) {
    stopWorker();
    throw e;
  }
}
export async function localModel(signal: AbortSignal) {
  await startWorker(signal);
  const registry = createModels();
  const model: Model<"openai-completions"> = {
    id,
    name: id,
    provider: "on-device",
    api: "openai-completions",
    baseUrl: endpoint,
    reasoning: false,
    input: ["text"],
    contextWindow: 8192,
    maxTokens: 2048,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    samplingParams: { temperature: 0 },
    compat: { supportsDeveloperRole: false, supportsStore: false },
  };
  registry.setProvider(
    createProvider({
      id: model.provider,
      baseUrl: endpoint,
      models: [model],
      api: openAICompletionsApi(),
      auth: { apiKey: envApiKeyAuth("Local session", ["CI_EPHEMERAL_KEY"]) },
    }),
  );
  return createPiSentimentModel(
    {
      complete: (selected, context, options) =>
        registry.complete(
          selected,
          context,
          options &&
            Object.assign({}, options, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
            }),
        ),
    },
    model,
    "json-schema",
  );
}
