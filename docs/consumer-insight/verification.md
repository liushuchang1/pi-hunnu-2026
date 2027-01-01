# ConsumerInsight 验证记录

## 版本与环境

- 课程版 Pi 基线：[c3cc91632d0a1950fb122605b190233f2aa0006e](https://github.com/liushuchang1/pi-hunnu-2026/commit/c3cc91632d0a1950fb122605b190233f2aa0006e)
- 实践 08 固定版本：[21a1e200d1eba9d89cda287fc4119bac62904acb](https://github.com/liushuchang1/pi-hunnu-2026/commit/21a1e200d1eba9d89cda287fc4119bac62904acb)
- 本次复核工作区 HEAD：`46844972a586dca46b48199bf2a5136969744d72`
- 本次复核环境：Windows、Node.js v24.13.0、npm 11.6.2

固定版本与本次复核提交中的 ConsumerInsight 应用源码一致。根 README 的展示内容和本记录为本次补充的文档。

## 实际运行截图

在 Windows 本地启动 Web 服务，以 Chrome 打开 `http://127.0.0.1:4387/`，使用默认合成样例。截图展示 14 条评论、2 款商品和 18 条属性情感记录。

![本地工作台实际运行](images/web-live-local.png)

本次系统测试的完整输出见[系统测试结果](system-test-results.txt)。

## 正常使用

原版 Pi 对 `datasets/demo/beauty_demo.csv` 的实测记录见[需求分析文档](feature-proposal.md)，原版通过通用工具与临时脚本完成 104 条评论的分析并生成 Markdown 报告。小组版的属性分析与工作台展示见 [PR #8](https://github.com/liushuchang1/pi-hunnu-2026/pull/8)、[PR #13](https://github.com/liushuchang1/pi-hunnu-2026/pull/13)及[项目展示](../../README.md)。

本次 TC01 系统测试使用合成 CSV，核对 104 条评论、18 款商品和报告统计。JSON 用例验证并列排名、原文引用与报告保存。实际结果为 3 项通过。

## 边界情况

TC02 覆盖缺文件、损坏 JSON、空文件、引号未闭合、表头错误、无有效评论及无效模型证据。实际结果为 7 项通过，异常输入按预期被拒绝。

## 回归验证

TC03 通过本机模拟服务启动 Pi CLI，检查报告生成、原生 read 和会话回复。实际结果为 2 项通过。

## 执行命令与结果

以下命令从仓库根目录执行。

```powershell
npm run check -w @consumer-insight/core
node --conditions=source --test --test-reporter=spec apps/consumer-insight/test/*.test.ts
Push-Location apps/consumer-insight
node integration/run.mjs
Pop-Location
npm --prefix apps/consumer-insight/web run check
npm --prefix apps/consumer-insight/web run test:local
```

| 检查 | 实际结果 |
| --- | --- |
| 应用格式与类型检查 | 通过 |
| 应用单元测试 | 110 项通过 |
| 系统测试 | 12 项通过 |
| Web 类型检查 | 通过 |
| Web 测试 | 9 项通过 |

测试场景与固定样本见[自动化验收说明](../../apps/consumer-insight/docs/testing.md)，组员评审记录见 [PR #8](https://github.com/liushuchang1/pi-hunnu-2026/pull/8)和 [PR #9](https://github.com/liushuchang1/pi-hunnu-2026/pull/9)。

## 已有交叉评审

| 记录 | 复核内容 |
| --- | --- |
| [PR #7 · 肖楚惟](https://github.com/liushuchang1/pi-hunnu-2026/pull/7#pullrequestreview-6370683414) | 独立目录复测 27 项数据测试，核对 Demo 统计、去重、原文与异常输入 |
| [PR #8 · 周姝奕](https://github.com/liushuchang1/pi-hunnu-2026/pull/8#pullrequestreview-6365113481) | 40 项离线测试、2 条评论的真实模型联调及属性边界检查 |
| [PR #9 · 邓珊](https://github.com/liushuchang1/pi-hunnu-2026/pull/9#pullrequestreview-6364627228) | 独立工作区两轮各 20 项通过，核对统计、证据、排名和保存 |
| [PR #12 · 集成](https://github.com/liushuchang1/pi-hunnu-2026/pull/12) | 集成说明记录扩展加载、工具调用、Pi 回归及其他组员独立运行验证 |

对照固定版本 `21a1e200d1eba9d89cda287fc4119bac62904acb`，PR #7 的复测提交 `ee4fbe1` 和 PR #9 的评审提交 `c97a2d37` 对应的测试文件均无变化。两处业务源码的差异为将公共类型移至 `types.ts` 并保留类型导出。集成系统测试的本次执行输出见 [system-test-results.txt](system-test-results.txt)。
