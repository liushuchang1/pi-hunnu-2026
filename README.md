# ConsumerInsight｜基于 Pi Agent 的美妆消费者洞察智能体

第 23 组课程项目。ConsumerInsight 基于课程版 Pi Agent 的 Extension 机制，将美妆评论导入、清洗、属性情感分析、痛点挖掘、证据校验和报告生成串联为可复用的工作流程。项目还提供本地 Web 工作台，便于筛选评论、查看统计结果和追溯原文。

## 项目展示

ConsumerInsight 提供 Web 工作台和 Pi 扩展两种使用方式。工作台支持交互筛选和原文追溯，Pi 扩展通过对话串联数据导入、属性分析、痛点挖掘和报告保存。以下结合第 23 组项目汇报画面展示完整流程。

### 从总览读懂分析结果

![本次本地启动的 Web 工作台](docs/consumer-insight/images/web-live-local.png)

本地启动后，默认工作台展示 14 条样例评论、2 款商品及 18 条属性情感记录。点击图表和痛点条目可查看对应评论，使用顶部筛选器切换商品与评分范围。

以下展示汇报中使用的 104 条评论历史回放。

![消费者洞察总览](docs/consumer-insight/images/overview.png)

总览将评论数、商品数、评分和情感分布放在同一页面，便于先判断样本规模，再查看高频痛点。图中样本包含 104 条评论、18 款商品和 627 条属性情感记录，可从评论规模与多属性分析两个层面查看消费者反馈。

工作台默认加载仓库内的合成样例，可直接体验筛选和证据查看。图中 104 条评论的回放可按 [Web 工作台说明](apps/consumer-insight/web/README.md) 配置历史归档。

![属性分析页面](docs/consumer-insight/images/attributes.png)

继续查看属性分析，可以比较各属性的正面、中性和负面提及情况。这里按属性下的评论编号去重，负面率的分母是提及该属性的评论数。结合评论明细和原文证据，可以追溯某项统计来自哪些评论。

### 第一步　导入并检查评论

数据层接受 CSV 或 JSON，清洗、去重后计算有效评论数、商品数、平均评分和星级分布。Web 工作台也可粘贴评论或下载模板后导入。先核对这些基础统计，有助于发现字段缺失或数据量异常。

![评论导入与基础统计](docs/consumer-insight/images/data-import.png)

导入结果汇总有效评论和商品信息，输入校验会定位格式问题，便于快速修正数据。

![格式异常处理](docs/consumer-insight/images/data-invalid.png)

数据模块测试覆盖导入、清洗、统计与输入校验。终端截图展示测试执行和汇总结果，详细用例见 [自动化验收说明](apps/consumer-insight/docs/testing.md)。

![数据模块测试执行](docs/consumer-insight/images/data-tests.png)

![数据模块测试汇总](docs/consumer-insight/images/data-tests-summary.png)

### 第二步　提取属性与情感证据

属性情感模块通过当前 Pi 模型逐条分析评论，输出属性、情感标签和原文证据。系统校验评论编号与证据，结构化结果随后用于属性统计和痛点挖掘。

![属性情感 JSON 示例](docs/consumer-insight/images/sentiment-json.png)

这份 JSON 示例展示了分析结果的结构。归档审计进一步汇总评论与属性记录，便于核对数据规模和证据记录数量。

![历史归档审计统计](docs/consumer-insight/images/sentiment-audit.png)

![属性情感分析 PR 合并记录](docs/consumer-insight/images/sentiment-pr.png)

属性情感模块通过 [PR #8](https://github.com/liushuchang1/pi-hunnu-2026/pull/8) 合并，评审讨论和代码变更可在该 PR 中查看。

### 第三步　汇总痛点并核对原文

洞察模块根据有效证据汇总属性和痛点，按唯一评论数计算排名与占比。每个痛点关联原文证据，读者可以从排名追溯到具体评论。

![模型联调的痛点分析结果](docs/consumer-insight/images/live-model-insights.png)

联调输出展示模型分析得到的痛点。模块测试覆盖统计与重复评论处理，验证同一评论不会重复计入排名。

![痛点挖掘模块测试](docs/consumer-insight/images/insights-tests.png)

交叉评审围绕评论去重与排名逻辑展开。下图展示组员对统计边界的评审讨论，代码与合并记录见 [PR #9](https://github.com/liushuchang1/pi-hunnu-2026/pull/9)。

![交叉评审记录](docs/consumer-insight/images/cross-review.png)

![评论去重逻辑评审](docs/consumer-insight/images/cross-review-boundary.png)

### 第四步　生成报告并追溯证据

报告模块将统计、痛点和证据整理成 Markdown，并保存 JSON 结果。报告会说明分析覆盖率，便于区分成功分析和失败的评论。Web 报告页面也可随商品和星级筛选更新。

![洞察报告页面](docs/consumer-insight/images/report.png)

报告模块读取结构化输入并校验引用。以下示例分别展示报告输入、原文证据和统计结果，便于核对报告内容。

![报告生成输入](docs/consumer-insight/images/report-input.png)

![报告证据示例](docs/consumer-insight/images/report-evidence.png)

![报告统计结果](docs/consumer-insight/images/report-statistics.png)

### 在 Pi 中串联流程

在 Pi 扩展中，`datasetId` 用于在步骤之间传递数据集状态。依次调用 `load_reviews`、`analyze_sentiment`、`mine_insights` 和 `generate_report`，即可从导入走到报告保存。

![Pi 扩展四个工具调用](docs/consumer-insight/images/pi-tools.png)

批量运行汇总集中展示评论处理数量、分析覆盖率和洞察结果，便于快速掌握任务进度。

![批量分析汇总](docs/consumer-insight/images/pi-batch-summary.png)

### 从测试与回归记录验证交付

报告测试覆盖统计、证据校验和文件保存，系统测试贯穿数据处理、报告生成与 Pi 回归。测试执行记录如下，复现命令见下方「验证与交付」。

![报告单元测试](docs/consumer-insight/images/report-unit-tests.png)

![系统测试](docs/consumer-insight/images/report-system-tests.png)

CI 工作流配置了测试产物保存，可在 Actions 中查看运行记录。

![CI 产物配置](docs/consumer-insight/images/ci-artifacts.png)

回归测试同时检查 Pi 原生文件读取和普通会话，验证扩展接入后的基础交互。

![Pi 原生读取回归](docs/consumer-insight/images/pi-read.png)

![Pi 普通会话回归](docs/consumer-insight/images/pi-chat.png)

## 功能与流程

| 模块 | 功能 |
| --- | --- |
| 数据处理 | 导入 CSV 或 JSON，清洗和去重，统计有效评论数、商品数、平均评分及星级分布 |
| 属性情感分析 | 提取美妆属性与情感标签，校验评论编号及原文证据 |
| 消费者洞察 | 按唯一评论数统计属性和痛点，计算占比与排名 |
| 报告生成 | 保存 Markdown 报告及 JSON 结果，说明分析覆盖率 |
| Web 工作台 | 筛选商品和星级，查看图表、评论及证据，导入数据并导出报告 |

## 安装与运行

建议使用 Node.js 24.18.0。以下命令在仓库根目录执行，首次安装及生成模型目录需要联网。

```powershell
npm ci --ignore-scripts
npm --prefix packages/telemetry run build
npm --prefix packages/schema run build
npm --prefix packages/ai run build
```

### 使用 Web 工作台

```powershell
npm --prefix apps/consumer-insight/web start
```

打开 http://127.0.0.1:4317/。点击「导入数据」可使用 CSV、JSON 或粘贴评论。默认合成样例支持离线回放。可选的本地模型和历史归档配置见 [Web 工作台说明](apps/consumer-insight/web/README.md)。关闭服务前请保存需要的导出结果。

### 使用 Pi 扩展

```powershell
.\pi-test.ps1 -ne -e .pi/extensions/consumer-insight/index.ts
```

在 Pi 中通过 `/model` 选择已配置的模型，然后输入

> 请分析 apps/consumer-insight/test/fixtures/reviews.json 中的美妆消费者评论，使用 ConsumerInsight 的四个工具生成中文洞察报告，告诉我分析覆盖率、痛点和报告路径。

样例包含 2 条有效评论、1 款商品，平均评分为 4 星。调用模型会向所选提供方发送评论内容，可能产生费用。更多操作见 [Pi 扩展与联调说明](apps/consumer-insight/docs/extension.md)。

## 验证与交付

### 版本与对照

| 版本 | 提交号 |
| --- | --- |
| 课程版 Pi 基线 | [c3cc91632d0a1950fb122605b190233f2aa0006e](https://github.com/liushuchang1/pi-hunnu-2026/commit/c3cc91632d0a1950fb122605b190233f2aa0006e) |
| 实践 08 已提交的固定版本 | [21a1e200d1eba9d89cda287fc4119bac62904acb](https://github.com/liushuchang1/pi-hunnu-2026/commit/21a1e200d1eba9d89cda287fc4119bac62904acb) |

以 `datasets/demo/beauty_demo.csv` 为对照输入，原版 Pi 通过通用工具和临时脚本完成了 104 条评论的分析及 Markdown 报告。小组版将导入、属性分析、痛点挖掘和报告保存封装为可复用工具。原版实测过程见 [需求分析文档](docs/consumer-insight/feature-proposal.md)，需求与交付记录见 [Issue #1](https://github.com/liushuchang1/pi-hunnu-2026/issues/1)。

使用同一文件进行 Pi 对照时，可将上方示例输入中的文件路径替换为 `datasets/demo/beauty_demo.csv`。核对评论数量、商品数量、评分及报告中的原文证据。三类用例的执行结果见[验证记录](docs/consumer-insight/verification.md)和[系统测试输出](docs/consumer-insight/system-test-results.txt)。

离线检查不需要真实模型密钥。以下命令在仓库根目录执行。

```powershell
npm run check -w @consumer-insight/core
Set-Location apps/consumer-insight
node --conditions=source --test --test-reporter=spec test/*.test.ts
node integration/run.mjs
Set-Location ../..
```

Web 专项检查

```powershell
npm --prefix apps/consumer-insight/web run check
npm --prefix apps/consumer-insight/web run test:local
```

| 验收场景      | 验证内容                      |
| --------- | ------------------------- |
| TC01 正常使用 | 核对评论与商品数量、评分分布、属性统计、痛点及报告 |
| TC02 边界情况 | 检查缺文件、空输入、格式错误及证据不匹配的处理   |
| TC03 回归验证 | 检查扩展工具调用、Pi 原生 read 和普通会话 |

相关记录见 [自动化验收说明](apps/consumer-insight/docs/testing.md)、[报告示例](apps/consumer-insight/docs/report-104.md)、[GitHub Actions](https://github.com/liushuchang1/pi-hunnu-2026/actions/workflows/consumer-insight.yml)和[集成 PR #12](https://github.com/liushuchang1/pi-hunnu-2026/pull/12)。课程验收记录见 [Issue #807](https://github.com/hunnuOpenSourceSoftware2026/assignments/issues/807)，其中记录了交付提交号。

## 小组协作

| 成员 | GitHub | 主要工作 | 代码记录 |
| --- | --- | --- | --- |
| 刘舒畅 | [shuchang3](https://github.com/shuchang3) | 需求分析、Pi 扩展入口与系统集成 | [PR #11](https://github.com/liushuchang1/pi-hunnu-2026/pull/11)、[PR #12](https://github.com/liushuchang1/pi-hunnu-2026/pull/12) |
| 何梦楠 | [Aglioble](https://github.com/Aglioble) | 评论数据导入、清洗与基础统计 | [PR #7](https://github.com/liushuchang1/pi-hunnu-2026/pull/7) |
| 邓珊 | [shan18374533](https://github.com/shan18374533) | 属性情感分析、Web 工作台、项目汇报 | [PR #8](https://github.com/liushuchang1/pi-hunnu-2026/pull/8)、[PR #13](https://github.com/liushuchang1/pi-hunnu-2026/pull/13) |
| 周姝奕 | [jully-91](https://github.com/jully-91) | 消费者需求与痛点挖掘、原文证据校验 | [PR #9](https://github.com/liushuchang1/pi-hunnu-2026/pull/9) |
| 肖楚惟 | [egg1000-cpu](https://github.com/egg1000-cpu) | 报告生成、自动化测试与验收文档 | [PR #10](https://github.com/liushuchang1/pi-hunnu-2026/pull/10) |

查看[需求分析文档](docs/consumer-insight/feature-proposal.md)、[需求 Issue #1](https://github.com/liushuchang1/pi-hunnu-2026/issues/1)、[Project 看板](https://github.com/orgs/liushuchang1/projects/4/views/1)及 [Web 工作台 PR #13](https://github.com/liushuchang1/pi-hunnu-2026/pull/13)。

---

## Pi Agent 原项目说明

<p align="center">
  <a href="https://pi.dev">
    <img alt="pi logo" src="https://pi.dev/logo-auto.svg" width="128">
  </a>
</p>
<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@earendil-works/pi-coding-agent"><img alt="npm" src="https://img.shields.io/npm/v/@earendil-works/pi-coding-agent?style=flat-square" /></a>
</p>

> New issues and PRs from new contributors are auto-closed by default. Maintainers review auto-closed issues daily. See [CONTRIBUTING.md](CONTRIBUTING.md).

# Pi

Pi is a minimal, extensible agent harness that you can make your own.

Adapt Pi to your workflows, not the other way around. Customize Pi with [extensions](packages/coding-agent/docs/extensions.md), [skills](packages/coding-agent/docs/skills.md), [prompt templates](packages/coding-agent/docs/prompt-templates.md), and [themes](packages/coding-agent/docs/themes.md). Bundle them as [Pi packages](packages/coding-agent/docs/packages.md) and share via npm or git.

Pi ships with powerful defaults but skips features like sub-agents and plan mode. Ask Pi to build what you want, or install a package that does it your way.

Use Pi [interactively](packages/coding-agent/docs/usage.md), automate it in [print or JSON mode](packages/coding-agent/docs/cli.md), control it over [RPC](packages/coding-agent/docs/rpc.md), or build apps with the [Pi TypeScript SDK](packages/coding-agent/docs/sdk.md). See [OpenClaw](https://github.com/OpenClaw/OpenClaw) for a real-world integration.

## Getting started

Install the command-line interface:

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

On Windows:

```shell
powershell -c "irm https://pi.dev/install.ps1 | iex"
```

The installer pins all dependencies and updates Pi with `pi update`. Alternatively, install directly with npm, which does not pin transitive dependencies:

```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
```

Pi requires Node.js 22.19 or newer. The macOS, Linux, and Windows installers can install it if needed. Pi does not require dependency lifecycle scripts for a normal npm installation.

Start Pi in the directory where you want it to work:

```bash
cd /path/to/project
pi
```

For a built-in AI provider, run `/login` inside Pi to connect a subscription or API key. Then give Pi a task.

See the [documentation](https://pi.dev/docs/latest) for full setup and usage instructions, or [visit pi.dev](https://pi.dev) for demos.

## Run with Nix

```bash
nix run github:earendil-works/pi/stable
```

`stable` points at the latest release. Install it with `nix profile add github:earendil-works/pi/stable` and update with `nix profile upgrade pi`. Use a release tag such as `github:earendil-works/pi/v1.0.0` to pin a version, or `github:earendil-works/pi` for unreleased changes on `main`. Nix builds Pi from source.

Supports ARM64 and x86-64 on Linux and macOS. Use `nix build .` or `nix run .` to build or run your checkout.

Nix builds are offline, so the bundled model data comes from a pi.dev model catalog revision pinned in `nix/model-catalog.json`. At runtime, Pi still overlays newer catalog data from pi.dev as usual. The Nix workflow replaces the pin on `main` when it no longer matches the checkout, for example after a provider is added or gains a new model type. To refresh it by hand:

```bash
npm run update:model-catalog-pin
```

## Packages

This monorepo contains the Pi CLI and its supporting libraries.

| Package                                                      | Description                                                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **[@earendil-works/chord](packages/chord)**                  | Object runtime for apps across processes: contracts, documents, a store, links, plugins with hot reload, HTTP, workers, web and terminal clients |
| **[@earendil-works/pi-telemetry](packages/telemetry)**       | Vendor-neutral telemetry contracts, reference adapter, conformance tests, and typed schemas                                                      |
| **[@earendil-works/pi-ai](packages/ai)**                     | Unified multi-provider LLM API (OpenAI, Anthropic, Google, etc.)                                                                                 |
| **[@earendil-works/pi-durable](packages/durable)**           | Durable conversation, task, and document runtime                                                                                                 |
| **[@earendil-works/pi-agent-core](packages/agent)**          | Agent runtime with tool calling and state management                                                                                             |
| **[@earendil-works/pi-coding-agent](packages/coding-agent)** | Interactive coding agent CLI                                                                                                                     |
| **[@earendil-works/pi-tui](packages/tui)**                   | Terminal UI library with differential rendering                                                                                                  |

For Slack/chat automation and workflows see [earendil-works/pi-chat](https://github.com/earendil-works/pi-chat).

## Permissions & Containerization

Pi does not include a built-in permission system for restricting filesystem, process, network, or credential access. By default, it runs with the permissions of the user and process that launched it.

If you need stronger boundaries, containerize or sandbox Pi. See [packages/coding-agent/docs/containerization.md](packages/coding-agent/docs/containerization.md) for three patterns:

- **Gondolin extension**: keep `pi` and provider auth on the host while routing built-in tools and `!` commands into a local Linux micro-VM.
- **Plain Docker**: run the whole `pi` process in a local container for simple isolation.
- **OpenShell**: run the whole `pi` process in a policy-controlled sandbox.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and [AGENTS.md](AGENTS.md) for project-specific rules (for both humans and agents).  Longer term plans for Pi can also be found in [RFCs](https://rfc.earendil.com/keyword/pi).

## Development

```bash
npm install --ignore-scripts  # Install all dependencies without running lifecycle scripts
npm run build         # Refresh model data, then build all packages
npm run build:offline # Rebuild using existing model data without network access
npm run check         # Lint, format, and type check
./test.sh            # Run tests (skips LLM-dependent tests without API keys)
./pi-test.sh         # Run pi from sources (can be run from any directory)
```

### Using local packages outside the monorepo

Build every public package into one coherent local artifact set:

```bash
npm run pack:packages -- --out .artifacts/pi-packages
```

This refreshes model data before building `pi-ai`. To avoid network access when
model data is already hydrated, pass `--offline-model-data`.

Then configure an external project to consume one package and resolve all of
its Pi dependencies from the same artifact set. npm is the default:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-durable \
  --package @earendil-works/pi-agent-core
cd ../my-project
npm install --ignore-scripts
```

For a pnpm project, point `--consumer` at the workspace root:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-agent-core \
  --package-manager pnpm
cd ../my-project
pnpm install --ignore-scripts
```

Repeat `--package` for each direct dependency. The command updates the
consumer's `package.json` with content-addressed local `file:` references. It
writes transitive overrides to `package.json` for npm or `pnpm-workspace.yaml`
for pnpm. Keep the artifact directory available while installing or updating
the consumer. Re-run both commands after changing Pi source.

## Building standalone binaries from release source

GitHub releases include a versioned source archive covered by the release's `SHA256SUMS` file. Extract it and run the same build script used for the official standalone binaries:

```bash
VERSION="<release-version>"
tar -xzf "pi-${VERSION}-source.tar.gz"
cd "pi-${VERSION}"
./scripts/build-binaries.sh --offline-model-data --platform linux-x64 --out "$PWD/out"
```

The archive includes release model data and native prebuilds. `--offline-model-data` uses that model data without refreshing provider catalogs. The script installs dependencies and builds the executable with its runtime assets; pass `--skip-install` if dependencies are already provided.

## Supply-chain hardening

We treat npm dependency changes as reviewed code changes.

- Direct external dependencies are pinned to exact versions. Internal workspace packages remain version-ranged.
- `.npmrc` sets `save-exact=true` and `min-release-age=2` to avoid same-day dependency releases during npm resolution.
- `package-lock.json` is the dependency ground truth. Pre-commit blocks accidental lockfile commits unless `PI_ALLOW_LOCKFILE_CHANGE=1` is set.
- `npm run check` verifies pinned direct deps, native TypeScript import compatibility, and the generated coding-agent install lock.
- The pi.dev installer installs from `packages/coding-agent/install-lock/`, generated from the root lockfile, to pin transitive deps. The npm package does not pin transitive deps.
- Local release smoke tests and npm publication use the same tarball packer; npm publishes the validated tarballs rather than repacking workspace directories.
- Local release installs, documented npm installs, and `pi update --self` use `--ignore-scripts` where supported.
- CI installs with `npm ci --ignore-scripts`, and a scheduled GitHub workflow runs `npm audit --omit=dev` plus `npm audit signatures --omit=dev`.
- Install lock generation has an explicit allowlist for dependency lifecycle scripts; new lifecycle-script deps fail checks until reviewed.

## Share your OSS coding agent sessions

If you use Pi or other coding agents for open source work, please share your sessions.

Public OSS session data helps improve coding agents with real-world tasks, tool use, failures, and fixes instead of toy benchmarks.

For the full explanation, see [this post on X](https://x.com/badlogicgames/status/2037811643774652911).

To publish sessions, use [`badlogic/pi-share-hf`](https://github.com/badlogic/pi-share-hf). Read its README.md for setup instructions. All you need is a Hugging Face account, the Hugging Face CLI, and `pi-share-hf`.

You can also watch [this video](https://x.com/badlogicgames/status/2041151967695634619), where I show how I publish my `pi-mono` sessions.

I regularly publish my own `pi-mono` work sessions here:

- [badlogicgames/pi-mono on Hugging Face](https://huggingface.co/datasets/badlogicgames/pi-mono)

## License

MIT

<p align="center">
  <a href="https://pi.dev">pi.dev</a> domain graciously donated by
  <br /><br />
  <a href="https://exe.dev"><img src="packages/coding-agent/docs/images/exy.png" alt="Exy mascot" width="48" /><br />exe.dev</a>
</p>
