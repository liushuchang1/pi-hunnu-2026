# ConsumerInsight 自动化验收

对应小组任务 #6。在 Node 24.18.0 下，从完整克隆的仓库根目录执行。新副本需要联网安装并生成公共模型目录，测试不需要真实 API Key。npm ci 会重建 node_modules。

~~~sh
npm ci --ignore-scripts --no-audit --no-fund
npm --prefix packages/ai run generate-models
cd apps/consumer-insight
npm run check
node --conditions=source --test --test-reporter=spec test/*.test.ts
node integration/run.mjs
~~~

已准备好依赖和模型目录的工作区，只需进入应用目录执行最后三条命令。Pi 子进程只连接 127.0.0.1 的临时模拟服务，使用独立配置，不读取个人模型密钥。测试结束清理临时文件。

| 用例 | 验收方法 | 本地结果 |
|---|---|---|
| 单元测试 | 27 项导入与统计，10 项报告与保存 | 37 通过 |
| TC01 正常流程 | 合成 CSV 验证 104 条、18 款、均分 3.9904、星级分布、七类属性及情感计数，并逐字校验 report-104.md。JSON 验证并列排名、模拟超时与报告逐字一致。本地 Demo 核验三项痛点及原文 | 3 通过 |
| TC02 边界 | 文件不存在、损坏 JSON、空 CSV、引号未闭合、缺列、全无效正文均在模型调用前停止，不写报告。越界引用导致分析全部失败时拒绝写入报告 | 7 通过 |
| TC03 回归 | 启动 Pi 源码 CLI，显式加载测试扩展。模拟模型依次调用 generate_report 和原生 read，验证报告文件、README 和独立 Markdown 样本的前三行内容、行数及最终会话回复 | 2 通过 |

## 覆盖范围

- 在 main 593549132 基础上验证。优先读取应用 src 文件，缺少时从本地 Git 对象中读取情感模块 19d7a51b4、洞察模块 c97a2d37e。浅克隆缺少对象时需获取对应分支。若未合入的接口变更，更新 integration/run.mjs 的固定版本后重测。
- integration/extension.mjs 和 pipeline.mjs 是测试适配代码。正式扩展合入后仍须加载组长入口复验。固定规则只用于验证数据流，不能代表模型准确率。Demo 不存在时会明确跳过该项，不对外上传原始数据。
- 工作流 .github/workflows/consumer-insight.yml 在 main 或 feat/report 推送、目标为 main 的 PR 及手动触发时执行。仅授予仓库读取权限，日志保留 14 天。工作流推送后再从 Actions 检查实际运行结果。
- 根锁文件补充已存在的工作区链接，未升级第三方依赖。此工作流单独检查应用，不覆盖原仓库 CI。原仓库全量类型检查的模型名问题仍需另行处理。

## 交叉评审建议

在 feat/report 分支按上面的步骤运行测试。请在 PR 评审中记录所用提交号、输入、实际结果和建议。推荐复核以下两项。

1. 使用 test/fixtures/report-example.json 重放报告，检查成功 5 条、失败 1 条，覆盖率 83.33%，痛点名次依次为 1、2、2。逐条对照评论 ID 和原文。
2. 运行 TC03，确认 generate_report 可以生成 104 条评论的报告，原生 read 可以读取 README.md，最终会话返回 PI_CHAT_OK。正式扩展合并后再以实际入口重复验证。
