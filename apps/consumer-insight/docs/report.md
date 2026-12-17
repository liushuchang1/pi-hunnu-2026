# ConsumerInsight 报告模块

对应[任务 6](https://github.com/liushuchang1/pi-hunnu-2026/issues/6)。运行时模板由 [report.ts](../src/report.ts) 实现。[模板说明](report-template.md) 用于人工评审，无需在运行时读取。

## 本地复现

在仓库根目录安装依赖后，进入 apps/consumer-insight。以下命令适用于本次使用的 Node 24.18.0，无需 API Key。

~~~sh
node --conditions=source --test test/report.test.ts
node --input-type=module -e "import {readFile} from 'node:fs/promises'; import {parseReviews} from './src/data.ts'; import {saveReport} from './src/report.ts'; const f=JSON.parse(await readFile('test/fixtures/report-example.json','utf8')); await saveReport('out/example.md',parseReviews(JSON.stringify(f.rows),'json'),f.result,f.name)"
~~~

第一条命令包含逐字比对测试。第二条命令用[固定输入](../test/fixtures/report-example.json)重新生成 [6 条有效评论示例](report-example.md)。7 行模拟原始数据中有一行空白，保留 6 条，模拟一次超时，覆盖率 83.33%。包装有两条负面评论，持妆和价格并列第二。

[104 条合成样本示例](report-104.md)使用 test/fixtures/synthetic_reviews.csv。18 款商品，均分 3.9904。规则仅识别样本中的固定表达，未匹配到明确负面证据。此结果不代表真实消费趋势或模型表现。

## 接入组长的扩展入口

从应用源码目录相对导入。以下为上游模块合入后可用的调用顺序，complete 由调用方提供。报告模块本身不发出模型请求。

~~~ts
import {loadReviews} from "./data.ts";
import {analyzeSentiment} from "./sentiment.ts";
import {mineInsights} from "./insights.ts";
import {generateReport,saveReport} from "./report.ts";

const data = await loadReviews(inputPath);
if (!data.ok) throw new Error(data.error.message);
const analyses = await analyzeSentiment(data.reviews, complete);
const insights = await mineInsights(data.reviews, analyses);
const markdown = generateReport(data, insights, datasetName);
await saveReport(outputPath, data, insights, datasetName);
~~~

- 预览用 generateReport，保存用 saveReport。保存只接受 .md 路径，会创建父目录并替换同名文件。扩展层应指定获准写入的路径。
- 本次以 main 593549132 的 data.ts、情感分支 19d7a51b4 和洞察分支 c97a2d37e 在隔离目录联调。两份示例都使用本地固定规则模拟模型返回，真实执行导入、响应解析、原文校验、排名与生成。未合并其他分支。
- 两个输入必须来自同一批评论。模块复算基础统计、核对数量和排名、检查每个引文的 ID 及连续原文。语义标签由上游负责，不能仅凭引文存在证明标签正确。调用者应先校验外部 JSON 的结构，公开报告前检查原文和警告是否含个人信息。
- 缺少评分不计入平均分。情感以提及该属性的唯一评论数为分母，痛点以全部有效评论为分母。分析失败与未分析分别统计，成功但无属性仍计入覆盖率。

## 数据校验与失败处理

- 报告只使用计数计算比例。旧接口的 rate、coverageRate 可以省略，传入时不参与计算。覆盖率、属性情感率、痛点率的分母依次为有效评论数、属性提及数、有效评论数。
- 全部分析失败或完全未分析时，generateReport 抛出“没有成功分析的评论，无法生成报告”，saveReport 在写文件前拒绝。调用方应捕获错误并显示原因。部分成功仍可生成报告，成功但无负面证据时不补造痛点。
- 引文必须匹配对应 ID 下的连续原文。忽略标点和空白后，纯拉丁字母或数字至少三位，含非拉丁文字时至少两位。该规则不能替代语义核验。
