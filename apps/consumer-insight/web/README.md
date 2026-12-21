# ConsumerInsight 本地工作台

在浏览器中筛选商品和星级，点击图表查看评论，选中属性证据高亮原文。报告和导出文件随商品、星级筛选更新，明细搜索只影响列表。

## 启动

使用 Node.js 24。在已安装依赖、已构建 Pi AI 的仓库根目录执行以下命令。Windows 也可双击此目录的 `启动工作台.cmd`。

```powershell
npm --prefix apps/consumer-insight/web start
```

访问 [本地工作台](http://127.0.0.1:4317/)，按 Ctrl+C 结束服务。端口被占用时，可在启动前设置 `$env:CI_WEB_PORT = '4321'`。

新克隆的仓库需要先安装根工作区依赖并构建 Pi SDK。React、React DOM、esbuild、TypeScript 和类型声明都来自仓库锁定的依赖。以下命令在仓库根目录执行，生成模型目录时需要联网，无需模型密钥。

```powershell
npm ci --ignore-scripts
npm --prefix packages/telemetry run build
npm --prefix packages/schema run build
npm --prefix packages/ai run build
```

## 演示与导入

- 默认展示仓库中 8 条人工样例和 6 条回归样例。评论取自 `../test/fixtures/sentiment-manual.json` 和 `sentiment-regression.json`，分析结果取自对应的 `sentiment-live.json` 和 `sentiment-regression-live.json`。只读取已保存的模型输出，不把人工标签当作模型预测。回放不会发起模型请求。
- 点击「导入数据」下载 CSV 模板，或直接粘贴评论。支持 UTF-8 CSV、JSON 数组和带 `reviews` 数组的对象。必填字段为 `id`、`productId`、`productName`、`content`，可选字段为 `rating`、`timestamp`、`verifiedPurchase`。单文件最多 5 MB，清洗后最多 3000 条评论。
- 可同时附加逐条分析 JSON。工作台按团队的 ReviewAnalysis 接口核验评论编号、属性、情感和原文证据。未附加结果时，只有评论编号、商品编号和正文都与演示集一致的记录才会复用。缺失和失败的记录不计入中性评价。
- 总览按属性情感记录计数。属性分析按各属性下的评论编号去重，负面率以提及该属性的评论为分母。痛点占比以当前筛选范围的所有有效评论为分母。证据可追溯并不保证语义判断准确。

## 可选的本地模型与历史回放

本地推理使用课程版 Pi 和 Windows 版 llama.cpp。将 `CI_MODEL_HOME` 设为可信模型目录，其中放置 `b7298/llama-server.exe`、配套 DLL 和 `qwen3.gguf`（Qwen3-4B-Instruct-2507 Q4_K_M）。默认目录为 `%TEMP%\consumer-insight-issue4-local`。仅在点击「开始分析」并确认后运行，只处理当前文件中未成功的记录，可中途停止。未安装本地模型时仍可回放、导入和导出。

如有权限使用 104 条历史验收数据，可将 `CI_ARCHIVE_DIR` 指向本机归档目录。该目录需包含 `deepseek-demo-input.json`、`deepseek-demo-after-5.json` 和 `最终审计摘要.json`。原始 CSV 默认读取仓库的 `datasets/demo/beauty_demo.csv`，也可用 `CI_DEMO_CSV` 指定路径。工作台核对模型名、归档摘要、编号、商品、正文和证据。文件缺失或不一致时拒绝启动该回放。取消设置 `CI_ARCHIVE_DIR` 即可恢复合成样例。

服务仅监听 127.0.0.1。导入数据仅保存在本机进程内存中，最多八批，同一时间运行一个本地任务。关闭服务前请保存所需结果。完整报告与逐条 JSON 含原文和编号，对外展示推荐使用脱敏报告或汇总 JSON，并人工检查开放属性名。请勿提交个人归档、模型权重和导出结果。

## 离线检查

从仓库根目录运行。配置 `CI_ARCHIVE_DIR` 时会额外核对 104 条历史记录、627 条属性证据与痛点统计。测试不启动推理。

```powershell
npm --prefix apps/consumer-insight/web run check
npm --prefix apps/consumer-insight/web run test:local
```
