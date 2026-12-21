import { useState } from "react";
import { publicReport } from "./export.ts";
import {
  I,
  Empty,
  Pick,
  Modal,
  tones,
  label,
  pct,
  download,
  type View,
  type Row,
  type RecordItem,
  type Review,
  type Filter,
  type Tone,
} from "./shared";
import { Pain, type Drill } from "./charts";

function Tags({ row }: { row?: Row }) {
  if (!row) return <span className="muted">待分析</span>;
  if (row.status === "failed") return <span className="pill negative">分析失败</span>;
  if (!row.aspects.length) return <span className="muted">无有效属性</span>;
  const unique = new Map(row.aspects.map((item) => [item.aspect + "-" + item.sentiment, item]));
  return (
    <div className="tags">
      {[...unique.values()].map((a) => (
        <span className={"pill " + a.sentiment} key={a.aspect + a.sentiment}>
          {a.aspect} · {label[a.sentiment]}
        </span>
      ))}
    </div>
  );
}
function Detail({ review, row, filter, close }: { review: Review; row?: Row; filter: Filter; close: () => void }) {
  const records = row?.status === "ok" ? row.aspects : [];
  const [active, set] = useState(records.findIndex((r) => matches(r, filter)));
  const quote = records[active]?.evidence;
  const start = quote ? review.content.indexOf(quote) : -1;
  return (
    <Modal title="评论与原文证据" close={close} wide>
      <h3>{review.productName}</h3>
      <p className="note wrap">ID　{review.id}</p>
      <div className="meta">
        {review.rating ? review.rating + " 星" : "未评分"}　{review.timestamp?.slice(0, 10)}　
        {review.verifiedPurchase && "已验证购买"}
      </div>
      <blockquote>
        {start < 0 ? (
          review.content
        ) : (
          <>
            {review.content.slice(0, start)}
            <mark>{quote}</mark>
            {review.content.slice(start + quote.length)}
          </>
        )}
      </blockquote>
      {records.length ? (
        <>
          <h3>属性情感 · {records.length} 条</h3>
          <p className="note">选择下方证据，在评论中定位原文。</p>
        </>
      ) : null}
      {records.map((a, i) => (
        <button key={i} className={"quote " + (active === i ? "selected" : "")} onClick={() => set(i)}>
          <span className={"pill " + a.sentiment}>
            {a.aspect} · {label[a.sentiment]}
          </span>
          <span>{a.evidence}</span>
        </button>
      ))}
      {row?.status === "failed" ? (
        <p className="error wrap">
          {row.code}　{row.reason}
        </p>
      ) : !row ? (
        <p>此评论还没有分析结果。</p>
      ) : !records.length ? (
        <p>已分析，未提取到明确的产品属性。</p>
      ) : null}
    </Modal>
  );
}
const matches = (a: RecordItem, f: Filter) =>
  (!f.aspect || a.aspect === f.aspect) && (!f.tone || f.tone === a.sentiment);
export function Reviews({ v, initial }: { v: View; initial: Filter }) {
  const [filter, set] = useState(initial),
    [query, search] = useState(""),
    [page, turn] = useState(1),
    [item, open] = useState<Review | null>(null);
  const map = new Map(v.rows.map((r) => [r.reviewId, r]));
  const change = (next: Filter) => {
    set(next);
    turn(1);
  };
  const list = v.reviews.filter((r) => {
    const row = map.get(r.id);
    if (filter.status && filter.status !== (row?.status || "pending")) return false;
    if ((filter.aspect || filter.tone) && !(row?.status === "ok" && row.aspects.some((a) => matches(a, filter))))
      return false;
    return (
      !query || [r.content, r.productName, r.id].some((s) => s.toLowerCase().includes(query.toLowerCase().trim()))
    );
  });
  const pages = Math.ceil(list.length / 8);
  return (
    <section className="panel full reviews">
      <div className="head">
        <h2>
          评论明细 <small>{list.length} 条</small>
        </h2>
        <button
          className="link"
          onClick={() => {
            change({});
            search("");
          }}
        >
          <I n="refresh" s={15} />
          重置筛选
        </button>
      </div>
      <div className="tools">
        <label className="search">
          <I n="search" s={18} />
          <input
            placeholder="搜索评论、商品或 ID"
            value={query}
            onChange={(e) => {
              turn(1);
              search(e.target.value);
            }}
          />
        </label>
        <Pick
          aria="筛选属性"
          options={[
            ["", "全部属性"],
            ...v.result.aspectStats.map((a) => [a.aspect, a.aspect] as [string, string]),
          ]}
          value={filter.aspect || ""}
          onChange={(aspect) => change({ ...filter, aspect })}
        />
        <Pick
          aria="筛选情感"
          options={[
            ["", "全部情感"],
            ["positive", "正面"],
            ["neutral", "中性"],
            ["negative", "负面"],
          ]}
          value={filter.tone || ""}
          onChange={(tone) => change({ ...filter, tone: tone as Tone })}
        />
        <Pick
          aria="筛选状态"
          options={[
            ["", "全部状态"],
            ["ok", "分析成功"],
            ["failed", "分析失败"],
            ["pending", "待分析"],
          ]}
          value={filter.status || ""}
          onChange={(status) => change({ ...filter, status })}
        />
      </div>
      {!list.length ? (
        <Empty>没有符合当前筛选条件的评论</Empty>
      ) : (
        list.slice((page - 1) * 8, page * 8).map((r) => (
          <button key={r.id} className="review" onClick={() => open(r)}>
            <div>
              <div className="meta">
                <strong>{r.productName}</strong>
                {r.rating ? (
                  <span>
                    <I n="star" s={14} fill />
                    {r.rating}
                  </span>
                ) : (
                  "未评分"
                )}{" "}
                <time>{r.timestamp?.slice(0, 10)}</time>
              </div>
              <p>{r.content}</p>
              <Tags row={map.get(r.id)} />
            </div>
            <I n="right" />
          </button>
        ))
      )}
      {pages > 1 && (
        <div className="pagination">
          <button className="btn" onClick={() => turn(page - 1)} disabled={page === 1}>
            上一页
          </button>
          <span>
            {page} / {pages}
          </span>
          <button className="btn" onClick={() => turn(page + 1)} disabled={page === pages}>
            下一页
          </button>
        </div>
      )}
      {item && <Detail review={item} row={map.get(item.id)} filter={filter} close={() => open(null)} />}
    </section>
  );
}
export function Report({ v, drill, save }: { v: View; drill: Drill; save: () => void }) {
  const { result: r, stats: s } = v;
  const rated = Object.values(s.ratingDistribution).reduce((a, b) => a + b, 0);
  const [privateMode, hide] = useState(true);
  return (
    <>
      <section className="panel full">
        <div className="head">
          <h2>消费者洞察报告</h2>
          <button className="link" onClick={save}>
            <I n="download" s={16} />
            下载报告
          </button>
        </div>
        <p className="note wrap">
          {v.name}　·　{v.origin}
        </p>
        <div className="coverage">
          {[
            ["有效评论", s.total],
            ["分析成功", r.analyzedReviews],
            ["分析失败", r.failedReviews],
            ["尚未分析", s.total - r.analyzedReviews - r.failedReviews],
            ["分析覆盖率", pct(r.analyzedReviews, s.total)],
          ].map(([k, n]) => (
            <div key={k}>
              <span>{k}</span>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
        <details>
          <summary>星级分布与导入检查 · {v.warnings.length} 条文件警告</summary>
          {[5, 4, 3, 2, 1].map((i) => (
            <div className="ratingRow" key={i}>
              {i} 星{" "}
              <span className="track">
                <i style={{ width: (rated ? s.ratingDistribution[i as 1] / rated : 0) * 100 + "%" }} />
              </span>
              {s.ratingDistribution[i as 1]} 条
            </div>
          ))}
          <p>未评分或评分无效 {s.total - rated} 条</p>
          {v.warnings.map((w, i) => (
            <p key={i} className="note">
              原文件第 {w.line} 行 · {w.code}
            </p>
          ))}
        </details>
        <p className="note">
          统计范围随商品和星级筛选变化。覆盖率表示已成功处理的评论占比，无法衡量模型判断的准确性。
        </p>
        {v.notice && <p className="error">报告校验未通过 · {v.notice}</p>}
      </section>
      <Pain v={v} drill={drill} />
      {r.painPoints.length > 0 && (
        <section className="panel full">
          <div className="head">
            <h2>消费者需求与改进建议</h2>
            <button className="link" onClick={() => hide(!privateMode)}>
              <I n="eye" s={16} />
              {privateMode ? "显示原文证据" : "隐藏原文证据"}
            </button>
          </div>
          <p className="note">建议来自项目内置的属性归纳规则，需结合原文复核。</p>
          {r.painPoints.map((p) => (
            <article key={p.topic}>
              <h3>
                {p.rank}. {p.topic} · {p.count} 条评论
              </h3>
              <p>{p.need}</p>
              <p>{p.suggestion}</p>
              {!privateMode && (
                <details>
                  <summary>{p.evidence.length} 段原文证据</summary>
                  {p.evidence.map((e, i) => (
                    <blockquote key={i}>
                      <small className="note wrap">{e.reviewId}</small>
                      <br />
                      {e.quote}
                    </blockquote>
                  ))}
                </details>
              )}
            </article>
          ))}
        </section>
      )}
      <section className="panel full">
        <div className="head">
          <h2>属性提及与情感分布</h2>
        </div>
        <p className="note">各列按唯一评论数统计，同一条评论可以同时包含不同情感。</p>
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>属性</th>
                <th>提及数</th>
                {tones.map((t) => (
                  <th key={t}>{label[t]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.aspectStats.map((a) => (
                <tr key={a.aspect}>
                  <td>{a.aspect}</td>
                  <td>{a.mentionCount}</td>
                  {tones.map((t) => (
                    <td key={t}>
                      {a.sentiments[t].count}（{pct(a.sentiments[t].count, a.mentionCount)}）
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function ExportDialog({ v, close }: { v: View; close: () => void }) {
  const [format, set] = useState(v.report ? "public" : "stats");
  const modes = [
    ["public", "脱敏报告 · Markdown", "保留统计、痛点和建议，移除文件名、原文、ID 和逐条警告。"],
    ["stats", "汇总数据 · JSON", "仅含总体评分、属性汇总与痛点统计。"],
    ["full", "完整报告 · Markdown", "包含引用原文、评论 ID 和分析警告，仅适合本地查看。"],
    ["rows", "逐条分析结果 · JSON", "包含完整 ID、原文证据和失败信息，支持配合评论文件再次导入。"],
  ];
  function save() {
    const r = v.result;
    const aggregate = {
      stats: v.stats,
      analyzed: r.analyzedReviews,
      failed: r.failedReviews,
      source: v.origin,
      aspectStats: r.aspectStats,
      painPoints: r.painPoints.map(({ evidence, evidenceIds, ...point }) => point),
    };
    const content =
      format === "public"
        ? publicReport(v)
        : format === "full"
          ? v.report
          : JSON.stringify(format === "stats" ? aggregate : v.rows, null, 2);
    download(
      "ConsumerInsight-" +
        format +
        "-" +
        v.stats.total +
        (format === "full" || format === "public" ? ".md" : ".json"),
      content,
    );
    close();
  }
  return (
    <Modal title="导出报告" close={close}>
      <p className="note">当前商品和星级范围内共 {v.stats.total} 条评论。明细页的搜索和标签仅用于浏览。</p>
      {modes.map(([k, name, desc]) => (
        <label key={k} className={"choice " + (format === k ? "selected" : "")}>
          <input
            type="radio"
            name="format"
            checked={k === format}
            disabled={(!v.report && ["public", "full"].includes(k)) || (!v.rows.length && k === "rows")}
            onChange={() => set(k)}
          />
          <span>
            <strong>{name}</strong>
            <small>{desc}</small>
          </span>
        </label>
      ))}
      {!v.report && <p className="note">至少需要一条成功结果且通过报告校验才能生成 Markdown。</p>}
      <div className="footerBtns">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" onClick={save}>
          <I n="download" />
          下载文件
        </button>
      </div>
    </Modal>
  );
}
