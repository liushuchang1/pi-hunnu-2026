import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  I,
  Pick,
  Empty,
  Modal,
  post,
  download,
  csvTemplate,
  message,
  type View,
  type Filter,
  type Slice,
  type IconName,
} from "./shared";
import { Metrics, Donut, Bars, Pain, Aspects } from "./charts";
import { Reviews, Report, ExportDialog } from "./details";

const sections: [string, IconName][] = [
  ["洞察总览", "grid"],
  ["属性分析", "graph"],
  ["评论明细", "chat"],
  ["洞察报告", "file"],
];
const initial = { id: "demo", product: "", rating: 0 };
type Dialog = "upload" | "export" | "help" | "run" | "rating" | null;
type Progress = { done: number; total: number; failed: number };

function ImportDialog({ close, accept, model }: { close: () => void; accept: (v: View) => void; model: boolean }) {
  const [mode, toggle] = useState<"file" | "text">("file");
  const [text, setText] = useState(""),
    [file, select] = useState<File>(),
    [results, attach] = useState<File>();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [drag, hover] = useState(false);
  const signal = useRef(new AbortController());
  useEffect(() => () => signal.current.abort(), []);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if ((file && file.size > 5 * 1024 ** 2) || (results && results.size > 5 * 1024 ** 2))
        throw new Error("单个文件最大 5 MB。");
      const source =
        mode === "file"
          ? await file!.text()
          : JSON.stringify(
              text
                .split(/\r?\n/)
                .filter((s) => s.trim())
                .map((content, i) => ({
                  id: "C" + (i + 1),
                  productId: "custom",
                  productName: "自定义商品",
                  content,
                })),
            );
      let analysis;
      if (mode === "file" && results) {
        try {
          analysis = JSON.parse((await results.text()).replace(/^\uFEFF/, ""));
        } catch {
          throw new Error("附加文件不是有效的 JSON。");
        }
      }
      const r = await post(
        "import",
        { text: source, name: mode === "file" ? file?.name : "粘贴评论.json", results: analysis },
        signal.current.signal,
      );
      accept(await r.json());
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="导入评论" close={close}>
      <div className="seg modes">
        <button aria-pressed={mode === "file"} onClick={() => toggle("file")}>
          上传文件
        </button>
        <button aria-pressed={mode === "text"} onClick={() => toggle("text")}>
          粘贴文本
        </button>
      </div>
      {mode === "file" ? (
        <>
          <label
            className={"drop " + (drag ? "drag" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              hover(false);
              select(e.dataTransfer.files[0]);
              attach(undefined);
              setError("");
            }}
          >
            <input
              type="file"
              accept=".csv,.json"
              onChange={(e) => {
                select(e.target.files?.[0]);
                attach(undefined);
                setError("");
              }}
            />
            <I n="upload" s={27} />
            <b>{file ? file.name : "点击选择或拖入评论文件"}</b>
            <span>{file ? "点击可重新选择" : "CSV / JSON · UTF-8 · 最大 5 MB"}</span>
          </label>
          <p className="note">
            必填字段为 id、productId、productName、content。支持可选的 rating、timestamp 和 verifiedPurchase。
          </p>
          <button className="link" onClick={() => download("reviews-template.csv", "\uFEFF" + csvTemplate)}>
            <I n="download" s={15} />
            下载示例模板
          </button>
          <div className="attach">
            <label className="link">
              <input type="file" accept=".json" onChange={(e) => attach(e.target.files?.[0])} />
              <I n="file" s={16} />
              {results ? results.name : "附加已有分析结果 JSON（可选）"}
            </label>
            {results && (
              <button className="icon" onClick={() => attach(undefined)} aria-label="移除结果">
                <I n="close" />
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <textarea
            autoFocus
            placeholder="每行一条评论，例如&#10;颜色很自然，但是喝水会掉色。&#10;质地顺滑，很好涂开。"
            value={text}
            maxLength={200000}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="note">每行视为同一商品的一条评论，自动生成 ID。未填写的评分保持为空。</p>
        </>
      )}
      <div className="localNote">
        <I n="shield" s={18} />
        <span>
          仅在本机内存中处理。导入后可{model ? "启动本地 Qwen 分析" : "查看基础统计，本机未找到模型"}
          ，不会调用付费接口。
        </span>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="footerBtns">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={busy || (mode === "file" ? !file : !text.trim())}
          onClick={submit}
        >
          {busy ? "校验中…" : "导入并查看"}
        </button>
      </div>
    </Modal>
  );
}
function Help({ close }: { close: () => void }) {
  return (
    <Modal title="使用帮助" close={close}>
      <div className="instructions">
        <h3>查看数据</h3>
        <p>
          默认展示合成样例和已有模型结果。配置本地归档后可回放 beauty_demo.csv 的历史分析。
          选择数据集可以切回演示数据，回放不会调用模型。
        </p>
        <h3>从统计追溯到原文</h3>
        <p>
          点击圆环、柱形或痛点条目即可查看对应评论。点击某条评论，再选择证据可定位原文。总览按记录数统计，属性分析与痛点按评论去重。
        </p>
        <h3>分析自己的评论</h3>
        <p>
          导入 CSV、JSON 或粘贴文本。选择「开始分析」后，课程版 Pi 使用本机 Qwen3-4B 逐条处理。新导入文件中与演示集
          ID、商品 ID 和正文一致的评论会复用已校验结果。
        </p>
        <h3>保存与隐私</h3>
        <p>
          只保留最近八次导入，关闭服务后清空。离开前请保存需要的结果。演示时建议使用脱敏报告。完整报告和逐条 JSON
          含原始引文。
        </p>
      </div>
    </Modal>
  );
}
function App() {
  const [view, update] = useState<View | null>(null),
    [slice, setSlice] = useState<Slice>(initial);
  const [tab, go] = useState(0),
    [filter, filterBy] = useState<Filter>({});
  const [modal, open] = useState<Dialog>(null),
    [error, warn] = useState(""),
    [loading, load] = useState(false);
  const [recent, history] = useState<[string, string][]>([]);
  const [progress, track] = useState<Progress | null>(null),
    [feedback, notify] = useState("");
  const job = useRef<AbortController | null>(null),
    seq = useRef(0);
  const page = (id: number, f: Filter = {}) => {
    go(id);
    filterBy(f);
    open(null);
    window.scrollTo({ top: 0 });
  };
  const drill = (f: Filter) => page(2, f);
  async function change(s: Slice, home = false) {
    const ticket = ++seq.current;
    load(true);
    warn("");
    notify("");
    try {
      const r = await post("view", { key: s.id, product: s.product, rating: s.rating });
      const data: View = await r.json();
      if (ticket !== seq.current) return;
      update(data);
      setSlice({ ...s, id: data.key });
      filterBy({});
      if (home) page(0);
    } catch (e) {
      if (ticket === seq.current) warn(message(e));
    } finally {
      if (ticket === seq.current) load(false);
    }
  }
  useEffect(() => {
    void change(initial);
  }, []);
  function accept(v: View) {
    seq.current++;
    load(false);
    warn("");
    notify("");
    history((old) => [[v.key, v.name] as [string, string], ...old].slice(0, 8));
    update(v);
    setSlice({ ...initial, id: v.key });
    page(0);
  }
  async function run() {
    if (!view || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    open(null);
    warn("");
    notify("");
    track({ done: 0, total: view.pending, failed: 0 });
    let last: Progress = { done: 0, total: view.pending, failed: 0 },
      notice = "";
    try {
      const r = await post("run", { key: view.key }, controller.signal);
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        buf += part.value;
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.error) throw new Error(event.error);
          last = event;
          track(last);
        }
      }
      notice = `本轮完成 ${last.done} 条，成功 ${last.done - last.failed} 条，失败 ${last.failed} 条。`;
    } catch (e) {
      notice = controller.signal.aborted ? "已停止分析，已完成的结果已保留。" : message(e);
    } finally {
      job.current = null;
      await change(slice);
      track(null);
      notify(notice);
    }
  }
  const v = view;
  const demo = v && !recent.some(([k]) => k === v.key);
  const controls = loading || !!progress;
  return (
    <>
      <header>
        <div className="shell navBar">
          <button className="brand" onClick={() => page(0)}>
            <img src="/logo.svg" alt="" />
            Consumer<span>Insight</span>
          </button>
          <nav>
            {sections.map(([title, icon], i) => (
              <button key={title} aria-current={i === tab ? "page" : undefined} onClick={() => page(i)}>
                <I n={icon} s={17} />
                {title}
              </button>
            ))}
          </nav>
          <div className="actions">
            <button className="icon help" aria-label="使用帮助" title="使用帮助" onClick={() => open("help")}>
              <I n="help" s={20} />
            </button>
            <button className="btn" onClick={() => open("upload")} disabled={controls || !v}>
              <I n="upload" s={16} />
              导入<span>数据</span>
            </button>
            <button className="btn primary" onClick={() => open("export")} disabled={controls || !v?.stats.total}>
              <I n="download" s={16} />
              导出<span>报告</span>
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {error && (
          <div className="notice error" role="alert">
            {error}
            <button className="link" onClick={() => change(initial, true)}>
              重新载入
            </button>
          </div>
        )}
        {!v && !error && (
          <div className="panel">
            <Empty>正在读取本地数据…</Empty>
          </div>
        )}
        {v && (
          <>
            <div className={"banner " + (tab ? "compact" : "")}>
              <div className="bannerArt" />
              <div className="title">
                <h1>{tab ? sections[tab][0] : "美妆消费者洞察"}</h1>
                <span className="source">
                  <I n="spark" s={15} />
                  {v.origin}
                </span>
              </div>
              <div className="filters" inert={controls}>
                <Pick
                  aria="选择数据集"
                  icon="db"
                  options={[["demo", v.demoName], ...recent, ["+", "导入新数据…"]]}
                  value={demo ? "demo" : v.key}
                  onChange={(id) => (id === "+" ? open("upload") : change({ ...initial, id }, true))}
                />
                <Pick
                  aria="选择商品"
                  search
                  icon="box"
                  options={[["", "全部商品"], ...v.products.map((p) => [p.id, p.name] as [string, string])]}
                  value={slice.product}
                  onChange={(product) => change({ ...slice, product })}
                />
                <Pick
                  aria="选择评分"
                  icon="star"
                  options={[
                    ["0", "全部评分"],
                    ...["5", "4", "3", "2", "1"].map((i) => [i, i + " 星"] as [string, string]),
                  ]}
                  value={String(slice.rating)}
                  onChange={(rating) => change({ ...slice, rating: Number(rating) })}
                />
                {(slice.product || slice.rating !== 0) && (
                  <button className="reset" onClick={() => change({ ...slice, product: "", rating: 0 })}>
                    <I n="refresh" s={14} />
                    重置
                  </button>
                )}
              </div>
            </div>
            {feedback && (
              <div className="notice" role="status">
                {feedback}
                <button className="icon" aria-label="关闭提示" onClick={() => notify("")}>
                  <I n="close" />
                </button>
              </div>
            )}
            {progress ? (
              <div className="panel running" role="status">
                <div>
                  <strong>
                    {!progress.done
                      ? "正在加载本地模型并处理首条评论…"
                      : `已处理 ${progress.done} / ${progress.total} 条 · 失败 ${progress.failed} 条`}
                  </strong>
                  <progress value={progress.done} max={progress.total} />
                </div>
                <button className="btn" onClick={() => job.current?.abort()}>
                  停止分析
                </button>
              </div>
            ) : (
              v.pending > 0 && (
                <div className="notice">
                  <span>
                    文件中有 {v.pending} 条评论待处理或分析失败。
                    {v.model ? "可使用本地 Qwen3-4B 补充分析。" : "未检测到本地模型，可重新导入并附加分析结果。"}
                  </span>
                  {v.model && (
                    <button className="btn primary" disabled={loading} onClick={() => open("run")}>
                      <I n="spark" s={16} />
                      开始分析
                    </button>
                  )}
                </div>
              )
            )}
            {!v.stats.total ? (
              <section className="panel">
                <Empty>
                  该筛选范围没有评论
                  <button className="link" onClick={() => change({ ...slice, product: "", rating: 0 })}>
                    清除筛选
                  </button>
                </Empty>
              </section>
            ) : (
              <div className="stack" key={[v.key, slice.product, slice.rating, tab].join("/")}>
                {tab === 0 ? (
                  <>
                    <Metrics
                      v={v}
                      show={(i) => (i === 0 ? page(2) : i === 1 || i === 2 ? open("rating") : page(1))}
                    />
                    <div className="charts">
                      <Donut v={v} drill={drill} />
                      <Bars v={v} drill={drill} />
                    </div>
                    <Pain v={v} drill={drill} more={() => page(3)} />
                  </>
                ) : tab === 1 ? (
                  <Aspects v={v} drill={drill} />
                ) : tab === 2 ? (
                  <Reviews v={v} initial={filter} />
                ) : (
                  <Report v={v} drill={drill} save={() => open("export")} />
                )}
              </div>
            )}
            <footer>
              <span>
                <i />
                本地运行　·　数据仅在本机处理
              </span>
              <span>ConsumerInsight　/　Powered by Pi Agent</span>
            </footer>
            {modal === "upload" && <ImportDialog model={v.model} close={() => open(null)} accept={accept} />}
            {modal === "export" && <ExportDialog v={v} close={() => open(null)} />}
            {modal === "run" && (
              <Modal title="使用本地模型分析" close={() => open(null)}>
                <p>
                  将通过 Pi 调用本机 Qwen3-4B，处理当前文件中全部 {v.pending}{" "}
                  条未成功的评论，不受商品和星级筛选影响。已有成功结果会保留。
                </p>
                <p className="note">
                  模型约 2.5 GB，运行时占用本机内存和算力，不会上传评论或产生 API 费用。可随时停止。
                </p>
                <div className="footerBtns">
                  <button className="btn" onClick={() => open(null)}>
                    取消
                  </button>
                  <button className="btn primary" onClick={run}>
                    确认分析
                  </button>
                </div>
              </Modal>
            )}
            {modal === "rating" && (
              <Modal title="商品与星级分布" close={() => open(null)}>
                <p className="note">选择星级或商品，查看匹配的评论。数量以当前筛选为准。</p>
                {[5, 4, 3, 2, 1].map((i) => (
                  <button
                    className="ratingRow"
                    key={i}
                    onClick={() => {
                      void change({ ...slice, rating: i });
                      page(2);
                    }}
                  >
                    {i} 星
                    <span className="track">
                      <i style={{ width: (v.stats.ratingDistribution[i as 1] / v.stats.total) * 100 + "%" }} />
                    </span>
                    {v.stats.ratingDistribution[i as 1]} 条
                  </button>
                ))}
                {v.products
                  .filter((p) => v.reviews.some((r) => r.productId === p.id))
                  .map((p) => (
                    <button
                      key={p.id}
                      className="productLink"
                      onClick={() => {
                        void change({ ...slice, product: p.id });
                        page(2);
                      }}
                    >
                      <span>{p.name}</span>
                      <b>{v.reviews.filter((r) => r.productId === p.id).length} 条</b>
                    </button>
                  ))}
              </Modal>
            )}
          </>
        )}
        {modal === "help" && <Help close={() => open(null)} />}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
