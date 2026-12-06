# 测试样例说明

## 数据来源策略

真实的消费者评论数据不具备明确的再分发许可，因此**不入库**：

- 真实数据：`datasets/demo/beauty_demo.csv`，仅保留在本地，用于基线实验与最终验收。`datasets/` 已加入 `.gitignore`，不会进入仓库。
- 入库数据：本目录下的 `synthetic_reviews.csv` 为结构等价的合成样本，商品 ID、商品名、评论正文、时间戳、id 全部虚构，与任何真实商品或用户无关。

`synthetic_reviews.csv` 保持与真实基线一致的规模与分布，使基础统计的断言依然成立：

| 指标 | 值 |
| --- | --- |
| 评论数 | 104 |
| 商品数 | 18 |
| 总分 | 415 |
| 平均评分 | 3.9904 |
| 评分分布 | 1★ 2 / 2★ 4 / 3★ 22 / 4★ 41 / 5★ 35 |

其中保留了少量 `[[VIDEOID:...]]` 与 `<br />` 形式的抓取残留，用于验证「`content` 逐字保留原文」的行为。生成脚本为 `datasets/gen_synthetic_reviews.mjs`（同样不入库，固定随机种子，可重现）。

## 已删除的文件

`reviews_clean.golden.csv` 原为真实评论的清洗结果快照，包含真实评论文本，已删除。其断言的作用由 `synthetic_reviews.csv` 的统计断言与 `dirty.csv` 的行为断言接管。

## 其余文件

`dirty.csv`、`malformed.csv`、`unclosed-quote.csv`、`all-invalid.csv`、`bad-header.csv`、`missing-value.csv`、`empty.csv`、`reviews.json`、`unsupported.txt` 均为本项目自撰的合成样例，可自由分发。