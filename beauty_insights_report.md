# 美妆消费者洞察分析报告

> 数据来源：`datasets/demo/beauty_demo.csv`
> 分析对象：美妆（口红/唇部彩妆）消费者英文评论
> 分析方法：基于 Python 对全部评论逐条读取与人工编码，统计口径见各节说明

---

## 1. 基础统计

### 1.1 数据规模

| 指标 | 数值 | 计算依据 |
| --- | --- | --- |
| 有效评论数量 | **104 条** | 共 104 行数据，其中 `id`、`content`、`rating` 均非空，无空评论、无空评分、无重复 `id`，全部 104 条视为有效 |
| 商品数量 | **18 个** | 对 `productId` 去重后得到 18 个唯一商品 |
| 平均评分 | **3.99**（满分 5） | 104 条评分之和 / 104 = 415.0 / 104 ≈ 3.9904 |
| 已验证购买（verifiedPurchase=True） | 2 条 | `rev_524248…`（ASCOKA 唇釉）、`rev_f437ffd6…`（Avass 口红） |

### 1.2 评分分布

| 评分 | 评论数 | 占比 |
| --- | --- | --- |
| 5 星 | 35 | 33.7% |
| 4 星 | 41 | 39.4% |
| 3 星 | 22 | 21.2% |
| 2 星 | 4 | 3.8% |
| 1 星 | 2 | 1.9% |
| **合计** | **104** | **100%** |

解读：4–5 星共 76 条（73.1%），整体评价偏正面；但 3 星及以下共 28 条（26.9%），且 4 星评论中大量夹杂"持久度不足""拔干"等具体不满，说明口碑存在明显的结构性短板，而非整体差评。

---

## 2. 消费者最关注的五大产品属性

### 2.1 识别方法

以关键词初筛 + 全文逐条阅读确认的方式，对每条评论中出现并讨论的产品属性进行标注。同一条评论可同时涉及多个属性；仅统计"实质性讨论该属性"的评论，单纯罗列商品名不算。最终按提及评论数排序，取前五。

### 2.2 五大属性

| 排名 | 属性 | 提及评论数 | 占全部评论 |
| --- | --- | --- | --- |
| 1 | 颜色/色号（含显色度、闪片、与图片一致性） | 99 | 95.2% |
| 2 | 质地/触感（含顺滑、粘腻、颗粒感、哑光/缎面） | 84 | 80.8% |
| 3 | 持久度（含持妆、沾杯、转移、补涂） | 71 | 68.3% |
| 4 | 保湿/滋润（含拔干、起皮、干裂） | 49 | 47.1% |
| 5 | 包装/设计（含外壳、磁吸盖、刷头、旋出机构） | 44 | 42.3% |

补充：气味/味道（约 22 条）与价格（约 22 条）也被多次讨论，但提及频次低于上述五项，未进入前五。

---

## 3. 五大属性的细粒度情感分析

### 3.1 分析方法

对每条评论在每个属性上的态度进行判定，分为三类：正面（明确肯定）、负面（明确不满）、中性（褒贬夹杂或仅客观描述）。每条评论在同一属性上至多计一次。汇总结果如下。

### 3.2 汇总表

| 属性 | 提及总数 | 正面 | 中性 | 负面 |
| --- | --- | --- | --- | --- |
| 颜色/色号 | 99 | 73（73.7%） | 14（14.1%） | 12（12.1%） |
| 质地/触感 | 84 | 53（63.1%） | 13（15.5%） | 18（21.4%） |
| 持久度 | 71 | 41（57.7%） | 7（9.9%） | 23（32.4%） |
| 保湿/滋润 | 49 | 29（59.2%） | 2（4.1%） | 18（36.7%） |
| 包装/设计 | 44 | 32（72.7%） | 6（13.6%） | 6（13.6%） |

### 3.3 各属性解读（附代表性评论）

**颜色/色号**：正面占比最高（73.7%），是消费者最满意、也最关注的维度。正面集中在对"颜色漂亮、显白、显色度好"的认可；负面与中性多指向"实物颜色与商品图/预期不符"。

- 正面：`rev_108fbdeb…`（Besame Forever Red，5 星）——"My lips look like beautiful rubies. I have such a tricky time finding a good red that works with my skin tone being so pale."
- 负面：`rev_760cfdcc…`（SHIONLE Flamingo Pink，4 星）——"On me it looks bubblegum pink in color. Not a bad color, just not what I was expecting."

**质地/触感**：整体正面（63.1%），但负面比例（21.4%）居五个属性第二。负面集中在"粘腻、不成膜、颗粒感、厚重/发蜡、结块起皮"。

- 正面：`rev_46bf3eec…`（RAREKIND，5 星）——"It's very comfortable to wear and was nice and long wearing without being drying."
- 负面：`rev_589d6c22…`（ZUK，3 星）——"leaves a sticky feeling on your lips, seems more like face paint."

**持久度**：负面占比（32.4%）为五个属性中最高，是最突出的短板。大量 4 星好评也同时指出"需反复补涂""一吃东西/喝水就掉"。

- 正面：`rev_46c5724d…`（Beauty Bakerie，5 星）——"It stays put and will go no where."
- 负面：`rev_82ee21d3…`（LIQUE，3 星）——"It also doesn't last very long. I had to keep reapplying it throughout the day."

**保湿/滋润**：提及率最低但负面占比（36.7%）极高，仅次于持久度的负面比例。拔干、干裂、紧绷是高频表述，且常出现在对"哑光"质地的期待落空上。

- 正面：`rev_06d405af…`（KISSIO 变色口红，5 星）——"This lipstick is definitely hydrating and my lips feel better when I am wearing it."
- 负面：`rev_1b5f4674…`（KISSIO 套装，4 星）——"They also dry out my lips. My lips feel chapped after a couple of hours wearing the lipsticks."

**包装/设计**：正面占比高（72.7%），磁吸盖、复古造型、精美礼盒是常见好评点；负面集中在旋出机构回缩、盖子易脱、运输中易碎等品控问题。

- 正面：`rev_1dc9e634…`（EMILIE HEATHE，4 星）——"The case is possibly the most sophisticated I own though. It has a nice weight, and the magnetic closure feels good."
- 负面：`rev_dfa08cd3…`（LIQUE，3 星）——"Unfortunately, this lipstick arrived broken. It was cracked in the middle and stuck to the bottom."

---

## 4. 三大消费者痛点

### 4.1 识别方法

痛点定义为"在某一属性维度上表达负面情绪的评论"。每条评论在同一痛点维度至多计一次；占比为涉及该痛点的评论数 ÷ 全部 104 条评论。

| 排名 | 痛点 | 涉及评论数 | 占全部评论 |
| --- | --- | --- | --- |
| 1 | 持久度不足（易脱妆、沾杯、需反复补涂） | 23 | 22.1% |
| 2 | 唇部拔干/干燥（干裂、紧绷、起皮） | 18 | 17.3% |
| 3 | 质地不适（粘腻、颗粒感、厚重、结块） | 18 | 17.3% |

说明：第 2、3 名并列（各 18 条）。并列的原因在于"拔干"与"质地不适"在部分评论中同时出现（如"又干又粘/结块"），二者是相互关联但可区分的两个维度。此外，**色号与图片/描述不符**是第四大负面主题（12 条，11.5%），同样值得关注。

---

## 5. 三大痛点的原始评论证据

以下评论 ID 与英文片段均直接取自原始数据，可在 `datasets/demo/beauty_demo.csv` 中检索到。

### 5.1 痛点一：持久度不足（23 条，22.1%）

- `rev_312969fe067571e0a0ef8f7f3bf6856fc392ec67cb8a8d7ec404d2aacec013c0`（Unny Club，3 星）
  > "Like most lipsticks, I expected it to transfer and it did, a lot. It practically came all the way off after minor eating."

- `rev_5162a6e0f5957ff53e5194f3641b3a63fd19e5fe4e34dd3c8d50a91578a799f0`（LIQUE，3 星）
  > "It's not an all-day lip product because this can easily come off when eating or drinking."

- `rev_82ee21d3c8047a1e1247e48207948432bbe0aa7c79b68e96086d9ce1997a1254`（LIQUE，3 星）
  > "It also doesn't last very long. I had to keep reapplying it throughout the day."

### 5.2 痛点二：唇部拔干/干燥（18 条，17.3%）

- `rev_1b5f467401ced46101ce2cde5730658ffb7c56e25d1f87e701521ebcc1dfd057`（KISSIO 套装，4 星）
  > "They also dry out my lips. My lips feel chapped after a couple of hours wearing the lipsticks."

- `rev_af58e16b369b01b995c0620f1dbc451b68ff948ca2060a669900c6519d55fb14`（Besame，3 星）
  > "my main objection is that it is very drying. My lips felt dry and parched, a little less so after using lip balm."

- `rev_b578f664470931b12d7f4d34e709581bbe91f59bd6c4bd16f4f720ec21b52887`（KISSIO 套装，3 星）
  > "These are fun and great for a quick touch up, but compared to the nicer brands these really dry out my lips."

### 5.3 痛点三：质地不适（18 条，17.3%）

- `rev_236c8d0db532b71580e1f1355fa901e1954fa386f0e857955c429218362f9d99`（KISSIO 唇釉套装，1 星）
  > "The gloss is sticky and messy."

- `rev_589d6c22a38be26c75df10fbb40f6d4a29ad28126af66e502d8c8f79af7af630`（ZUK，3 星）
  > "leaves a sticky feeling on your lips, seems more like face paint"

- `rev_66d32b88c08ad9003691e9da0260b352a0e71e3fd0261dbf91c6afa024102b7e`（EMILIE HEATHE，4 星）
  > "the actual shimmer particles imparted somewhat of a gritty texture to my lips and looked almost *too* sparkly."

---

## 6. 产品改进建议

基于以上洞察，建议按优先级处理：

1. **持久度（最高优先级，22.1% 负面）**
   - 优化成膜剂与防水/抗转移配方，重点降低进食、饮水时的掉色与沾杯。
   - 在"持久"与"不拔干"之间取得平衡：持久型哑光产品需同步加入保湿基底，避免为延长持妆而牺牲唇部舒适度。
   - 若无法兼顾，可推出"持久版/滋润版"两条产品线并明确标注。

2. **保湿与拔干问题（17.3% 负面）**
   - 在哑光/缎面配方中补充透明质酸、角鲨烷、植物油脂等保湿成分（评论中已出现"含透明质酸更滋润"的正面反馈，如 KISSIO 变色口红）。
   - 对易拔干产品，随盒附打底润唇建议或在说明中提示"建议配合润唇膏使用"，降低消费者预期落差。

3. **质地优化（17.3% 负面）**
   - 减少粘腻感：加快成膜、降低初始粘感；针对"粘、像 face paint"的产品重新平衡成膜剂比例。
   - 细闪/金属色产品改用更细腻的闪粉颗粒，减少"gritty（颗粒感）"与闪片脱落迁移。
   - 改善"厚重、发蜡感"配方，向"轻薄、顺滑"方向调整。

4. **色号准确度（11.5% 负面，第四大痛点）**
   - 提供多肤色真实试色图并标注冷暖调，减少"图片与实物不符"。
   - 变色类产品需清楚说明成色不确定性；提供小样/试色卡降低购买风险。

5. **包装品控（6 条负面）**
   - 修复旋出机构回缩、盖子易脱的问题；加强运输防碎包装。
   - 保留磁吸盖、复古造型等获好评的设计语言。

6. **其他**
   - 部分消费者反感人工香精味（巧克力/香草/甜味），可提供无香或低香版本。
   - 高价产品（如 $38–42 的单支）需确保配方与持妆表现匹配价格预期，否则容易被判定"不值"。

---

## 7. 分析局限性

1. **样本量小**：仅 104 条评论、18 个商品，且高度集中于口红/唇部彩妆单一品类，结论不具广泛代表性，不宜外推到其他美妆品类。
2. **验证购买占比低**：仅 2 条为 verifiedPurchase=True，其余评论无法确认真实购买行为，可能存在非购买者或激励性评论带来的偏差。
3. **情感判定存在主观性**：属性提取与正/中/负判定基于人工逐条编码，尽管有统一规则，仍不可避免存在一定主观判断误差；关键词计数仅作初筛，最终以人工编码为准。
4. **样本时间跨度与平台单一**：评论时间跨 2014–2023 年，来源疑似亚马逊，产品配方可能已更新，历史评论未必反映当前产品状态。
5. **语言限制**：原文为英文，中文转述可能存在语义损耗；建议结合更大规模、多来源、多品类的数据复核本报告结论。
