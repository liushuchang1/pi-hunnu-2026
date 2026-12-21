import type { Summary } from "../server/data.ts";

export function publicReport(v: Summary) {
  if (!v.report) throw new Error("没有通过校验的 Markdown 报告。");
  const { result: r } = v;
  // Construct the shared version from aggregate fields only, never from review text.
  const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(2) + "%" : "—");
  const rated = Object.values(v.stats.ratingDistribution).reduce((a, b) => a + b, 0);
  const lines = [
    "# 消费者洞察报告",
    "",
    `分析来源　${v.origin}（脱敏汇总）`,
    "",
    `共 ${v.stats.productCount} 款商品、${r.totalReviews} 条有效评论。分析覆盖率 ${pct(r.analyzedReviews, r.totalReviews)}。`,
    "",
    "## 1. 数据清洗与评分",
    "",
    `原文件共 ${v.warnings.length} 条导入警告。当前范围内有 ${rated} 条有效评分，平均评分${rated ? "为 " + v.stats.averageRating + " 星" : "暂无数据"}。`,
    "",
    "| 评分 | 评论数 | 占有效评分 |",
    "| --- | ---: | ---: |",
    ...Object.entries(v.stats.ratingDistribution).map(([star, n]) => `| ${star} 星 | ${n} | ${pct(n, rated)} |`),
    "",
    "## 2. 属性与情感分布",
    "",
    "同一评论可以表达多种情感。各类情感以提及相应属性的评论数为分母，分别按评论去重。",
    "",
    "| 属性 | 提及评论 | 正面 | 中性 | 负面 |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...r.aspectStats.map(({ aspect, mentionCount: n, sentiments: s }) => {
      const fields = [s.positive, s.neutral, s.negative].map((x) => `${x.count}（${pct(x.count, n)}）`);
      return `| ${aspect} | ${n} | ${fields.join(" | ")} |`;
    }),
    "",
    "## 3. 高频痛点与改进建议",
    "",
    "痛点占比按全部有效评论计算。按负面评论数排名，同数并列，按属性名排序后最多列出三项。",
    "",
  ];
  if (!r.painPoints.length) lines.push("未提取到有证据支持的负面痛点。", "");
  for (const p of r.painPoints)
    lines.push(
      `### 第 ${p.rank} 名 · ${p.topic}`,
      "",
      `${p.count} 条评论（${pct(p.count, r.totalReviews)}）· ${p.evidence.length} 段引文已隐藏。`,
      "",
      `- **消费者需求**　${p.need}`,
      `- **改进建议**　${p.suggestion}`,
      "",
    );
  lines.push(
    "## 4. 覆盖率与局限",
    "",
    `成功 ${r.analyzedReviews} 条，失败 ${r.failedReviews} 条，未分析 ${r.totalReviews - r.analyzedReviews - r.failedReviews} 条。覆盖率不代表语义准确率。需求与建议按负面属性归纳，须结合原文复核。`,
    "",
  );
  return lines.join("\n");
}
