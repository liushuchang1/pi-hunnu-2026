import { useState } from "react";
import {
  I,
  Info,
  Empty,
  tones,
  label,
  color,
  allRecords,
  pct,
  type View,
  type Tone,
  type Filter,
  type IconName,
} from "./shared";

export type Drill = (f: Filter) => void;

function Mini({ values, type }: { values: number[]; type: number }) {
  const max = Math.max(...values, 1);
  if (type === 2)
    return (
      <span className="stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={i <= Math.round(values[0]) ? "lit" : ""}>
            <I n="star" s={16} fill />
          </span>
        ))}
      </span>
    );
  if (type === 1)
    return (
      <svg viewBox="0 0 108 44" className="mini" aria-hidden="true">
        {values.map((v, i) => (
          <rect
            key={i}
            width="7"
            x={i * 11}
            y={43 - (v / max) * 36}
            rx="2.5"
            height={(v / max) * 36}
            fill="currentColor"
            opacity={0.48 + (0.5 * v) / max}
          />
        ))}
      </svg>
    );
  const p = values.map((v, i) => [(i * 108) / (values.length - 1), 40 - (v / max) * 34]);
  const d = p.slice(1).reduce((line, [x, y], i) => {
    const mid = (x + p[i][0]) / 2;
    return line + ` C ${mid} ${p[i][1]} ${mid} ${y} ${x} ${y}`;
  }, "M" + p[0].join(" "));
  return (
    <svg viewBox="0 0 108 44" className="mini" aria-hidden="true">
      <defs>
        <linearGradient id={"wash" + type} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".27" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + " L108 44 L0 44Z"} fill={`url(#wash${type})`} />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
export function Metrics({ v, show }: { v: View; show: (i: number) => void }) {
  const recs = allRecords(v);
  const groups = new Map<string, number>();
  const distribution = Array(12).fill(0),
    records = Array(12).fill(0);
  const map = new Map(v.rows.map((x) => [x.reviewId, x]));
  const sorted = [...v.reviews].sort((a, b) => (a.timestamp || "").localeCompare(b.timestamp || ""));
  const times = sorted.map((r) => Date.parse(r.timestamp || "")).filter((t) => Number.isFinite(t));
  const lo = Math.min(...times),
    hi = Math.max(...times);
  const months = times.length === sorted.length && hi - lo > 365 * 86400000;
  sorted.forEach((r, i) => {
    groups.set(r.productId, (groups.get(r.productId) || 0) + 1);
    const index = months ? new Date(r.timestamp!).getUTCMonth() : Math.floor((i / sorted.length) * 12);
    distribution[index]++;
    const row = map.get(r.id);
    records[index] += row?.status === "ok" ? row.aspects.length : 0;
  });
  const span = months ? "按自然月汇总（跨年合计）" : "按评论时间顺序分组";
  const cards: [IconName, string, number | string, number[], string][] = [
    ["chat", "有效评论", v.stats.total, distribution, span],
    ["box", "覆盖商品", v.stats.productCount, [...groups.values()].slice(0, 10), "前十款商品的评论数，按导入顺序"],
    [
      "star",
      "平均评分",
      v.stats.averageRating ? v.stats.averageRating.toFixed(2) : "—",
      [v.stats.averageRating],
      "有效星级的平均值，满分 5 星",
    ],
    ["layers", "属性情感记录", recs.length, records, span],
  ];
  return (
    <div className="metrics">
      {cards.map(([icon, title, value, values, hint], i) => (
        <button title={hint} key={title} className={"panel metric m" + i} onClick={() => show(i)}>
          <div className="metricLabel">
            <span>
              <I n={icon} s={18} />
            </span>
            {title}
          </div>
          <div className="metricNo">{typeof value === "number" ? value.toLocaleString() : value}</div>
          <Mini type={i} values={values} />
        </button>
      ))}
    </div>
  );
}

export function Donut({ v, drill }: { v: View; drill: Drill }) {
  const records = allRecords(v);
  const [hover, set] = useState<Tone | null>(null);
  const counts = tones.map((t) => records.filter((a) => a.sentiment === t).length);
  const sum = records.length;
  const n = hover ? counts[tones.indexOf(hover)] : sum;
  return (
    <section className="panel chart donut">
      <div className="head">
        <h2>
          情感分布 <Info>以每一段已校验证据对应的属性情感记录计数。点击色块查看评论。</Info>
        </h2>
      </div>
      {!sum ? (
        <Empty>暂无属性情感记录</Empty>
      ) : (
        <div className="circleGrid">
          <div className="ring" onMouseLeave={() => set(null)}>
            <svg viewBox="0 0 200 200" role="img" aria-label="属性情感记录占比">
              {tones.map((t, i) => {
                const len = (counts[i] * 100) / sum,
                  offset = (counts.slice(0, i).reduce((a, b) => a + b, 0) * 100) / sum;
                if (!len) return null;
                const gap = len === 100 ? 0 : Math.min(0.65, len * 0.18);
                return (
                  <circle
                    key={t}
                    cx="100"
                    cy="100"
                    r="81"
                    pathLength={100}
                    transform="rotate(-90 100 100)"
                    stroke={color[t]}
                    strokeWidth={hover === t ? 31 : 26}
                    strokeDasharray={`${len - gap} ${100 - len + gap}`}
                    strokeDashoffset={-offset - gap / 2}
                    fill="none"
                    opacity={hover && hover !== t ? 0.5 : 1}
                    onMouseEnter={() => set(t)}
                    onClick={() => drill({ tone: t })}
                  />
                );
              })}
            </svg>
            <div className="center">
              <strong>{n.toLocaleString()}</strong>
              <span>{hover ? label[hover] + "记录" : "情感记录"}</span>
            </div>
          </div>
          <div className="legendList">
            {tones.map((t, i) => (
              <button
                key={t}
                onMouseEnter={() => set(t)}
                onFocus={() => set(t)}
                onBlur={() => set(null)}
                onMouseLeave={() => set(null)}
                disabled={!counts[i]}
                onClick={() => drill({ tone: t })}
              >
                <span>
                  <i style={{ background: color[t] }} />
                  {label[t]}
                </span>
                <strong>{counts[i]}</strong>
                <small>{pct(counts[i], sum)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
type Group = { aspect: string; positive: number; negative: number; neutral: number; total: number };
function groupByAspect(v: View) {
  const grouped = new Map<string, Group>();
  for (const a of allRecords(v)) {
    const item = grouped.get(a.aspect) ?? { aspect: a.aspect, positive: 0, neutral: 0, negative: 0, total: 0 };
    item[a.sentiment]++;
    item.total++;
    grouped.set(a.aspect, item);
  }
  return [...grouped.values()].sort((a, b) => b.total - a.total);
}
export function Bars({ v, drill }: { v: View; drill: Drill }) {
  const [ratio, set] = useState(false);
  const list = groupByAspect(v).slice(0, 8);
  const chosen = ratio ? 100 : Math.max(1, list[0]?.total || 0);
  const step = ratio
    ? 25
    : ([
        1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 2000, 5000,
      ].find((x) => x * 4 >= chosen) ?? Math.ceil(chosen / 4));
  return (
    <section className="panel chart bars">
      <div className="head">
        <h2>
          属性情感分析 <Info>按记录数展示前八项属性。悬停查看具体数量，点击柱形可筛选证据。</Info>
        </h2>
        <div className="toneKey">
          {tones.map((t) => (
            <span key={t}>
              <i style={{ background: color[t] }} />
              {label[t]}
            </span>
          ))}
        </div>
        <div className="seg">
          {["数量", "占比"].map((s, i) => (
            <button key={s} aria-pressed={ratio === !!i} onClick={() => set(!!i)}>
              {s}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <Empty>暂无属性情感记录</Empty>
      ) : (
        <div className="plot">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="gridline" style={{ bottom: i * 25 + "%" }}>
              <span>
                {i * step}
                {ratio ? "%" : ""}
              </span>
            </div>
          ))}
          {list.map((g, i) => (
            <div key={g.aspect} className="column">
              <div className="barStack" style={{ height: ratio ? "100%" : (g.total / (step * 4)) * 100 + "%" }}>
                {tones
                  .slice()
                  .reverse()
                  .map((t) =>
                    g[t] > 0 ? (
                      <button
                        key={t}
                        style={{ height: (g[t] / g.total) * 100 + "%", backgroundColor: color[t] }}
                        onClick={() => drill({ aspect: g.aspect, tone: t })}
                        aria-label={g.aspect + " · " + label[t] + " " + g[t]}
                      />
                    ) : null,
                  )}
              </div>
              <button className="axis" onClick={() => drill({ aspect: g.aspect })}>
                {g.aspect.replace(/^其他：/, "")}
              </button>
              <div className={"tooltip " + (i >= list.length / 2 ? "alignR" : "")}>
                <b>
                  {g.aspect} · {g.total} 条
                </b>
                {tones.map((t) => (
                  <span key={t}>
                    <i style={{ background: color[t] }} />
                    {label[t]}　{g[t]}　{pct(g[t], g.total)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function Pain({ v, drill, more }: { v: View; drill: Drill; more?: () => void }) {
  const points = v.result.painPoints;
  const ranked = v.result.aspectStats
    .filter((a) => a.sentiments.negative.count)
    .sort(
      (a, b) =>
        b.sentiments.negative.count - a.sentiments.negative.count || a.aspect.localeCompare(b.aspect, "zh-CN"),
    );
  const tie = ranked.length > 3 && ranked[3].sentiments.negative.count === points[2]?.count;
  return (
    <section className="panel pain">
      <div className="head">
        <h2>
          高频痛点 <span className="top">TOP 3</span>
          <Info>按负面评论数排序，同一属性内按评论 ID 去重。占比以全部有效评论为分母。</Info>
        </h2>
        {more && (
          <button className="link" onClick={more}>
            查看报告 <I n="arrow" s={16} />
          </button>
        )}
      </div>
      {points.length === 0 ? (
        <Empty>没有可验证的负面证据</Empty>
      ) : (
        points.map((p, i) => (
          <button
            key={p.topic}
            className="painRow"
            onClick={() => drill({ aspect: ranked[i].aspect, tone: "negative" })}
          >
            <b>{String(p.rank).padStart(2, "0")}</b>
            <strong>{p.topic}</strong>
            <span className="track">
              <i style={{ width: p.rate * 100 + "%" }} />
            </span>
            <span>{p.count} 条评论</span>
            <strong>{(p.rate * 100).toFixed(2)}%</strong>
            <span className="action">
              查看证据 <I n="right" s={15} />
            </span>
          </button>
        ))
      )}
      {tie && (
        <p className="note">
          另有
          {ranked
            .slice(3)
            .filter((a) => a.sentiments.negative.count === points[2].count)
            .map((a) => "「" + a.aspect + "」")
            .join("、")}
          并列第 {points[2].rank} 名，按名称排序后展示前三项。
        </p>
      )}
    </section>
  );
}

export function Aspects({ v, drill }: { v: View; drill: Drill }) {
  const [sort, set] = useState<"mention" | "negative" | "ratio">("mention");
  const score = (a: View["result"]["aspectStats"][number]) =>
    sort === "mention"
      ? a.mentionCount
      : sort === "negative"
        ? a.sentiments.negative.count
        : a.sentiments.negative.rate;
  return (
    <section className="panel full">
      <div className="head">
        <h2>
          属性分析 <Info>按每项属性下的唯一评论计算。同一评论可表达多种情感，三列比例之和可能超过 100%。</Info>
        </h2>
        <div className="seg">
          {(["mention", "negative", "ratio"] as const).map((k, i) => (
            <button key={k} aria-pressed={k === sort} onClick={() => set(k)}>
              {["提及数", "负面数", "负面率"][i]}
            </button>
          ))}
        </div>
      </div>
      <p className="note">按评论 ID 去重。点击属性或情感数量，查看对应原文。</p>
      {!v.rows.length ? (
        <Empty>尚无分析结果</Empty>
      ) : (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>产品属性</th>
                <th>提及评论</th>
                {tones.map((t) => (
                  <th key={t}>
                    <i style={{ background: color[t] }} />
                    {label[t]}
                  </th>
                ))}
                <th>负面率</th>
              </tr>
            </thead>
            <tbody>
              {[...v.result.aspectStats]
                .sort((a, b) => score(b) - score(a))
                .map((a) => (
                  <tr key={a.aspect}>
                    <td>
                      <button onClick={() => drill({ aspect: a.aspect })}>{a.aspect}</button>
                    </td>
                    <td>{a.mentionCount}</td>
                    {tones.map((t) => (
                      <td key={t}>
                        <button
                          disabled={!a.sentiments[t].count}
                          onClick={() => drill({ aspect: a.aspect, tone: t })}
                        >
                          {a.sentiments[t].count}{" "}
                          <span className="note">({pct(a.sentiments[t].count, a.mentionCount)})</span>
                        </button>
                      </td>
                    ))}
                    <td>
                      <span className="track">
                        <i style={{ width: a.sentiments.negative.rate * 100 + "%" }} />
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
