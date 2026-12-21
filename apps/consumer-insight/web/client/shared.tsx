import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Summary } from "../server/data.ts";
export type View = Summary & { model: boolean; pending: number; demoName: string };
export type Review = View["reviews"][number];
export type Row = View["rows"][number];
export type RecordItem = Extract<Row, { status: "ok" }>["aspects"][number];
export type Tone = RecordItem["sentiment"];
export type Filter = { aspect?: string; tone?: Tone; status?: string };
export type Slice = { id: string; product: string; rating: number };
export const tones: Tone[] = ["positive", "neutral", "negative"];
export const label = { positive: "正面", neutral: "中性", negative: "负面" };
export const color = { positive: "#36b59a", neutral: "#f2bc62", negative: "#ef7188" };
export const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + "%" : "—");
export const allRecords = (v: View) => v.rows.flatMap((r) => (r.status === "ok" ? r.aspects : []));
export const shortName = (n: string) => n.split(/,| \| /)[0];
export const csvTemplate =
  "id,productId,productName,content,rating\nR1,P1,丝绒唇釉,颜色很自然，但是喝水容易掉色。,4\nR2,P1,丝绒唇釉,很滋润，包装也很精致。,5\nR3,P2,雾面口红,质地偏干，有点显唇纹。,2";
export async function post(path: string, body: object, signal?: AbortSignal) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Consumer-Insight": "1" },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok) throw new Error((await r.json()).error || "服务暂不可用。");
  return r;
}
export function download(name: string, text: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export const message = (e: unknown) =>
  e instanceof TypeError
    ? "无法连接本地服务，请确认启动窗口仍在运行。"
    : e instanceof Error
      ? e.message
      : "操作未完成。";
const icons = {
  grid: "M3 4a1 1 0 0 1 1-1h6v7H3zM14 3h6a1 1 0 0 1 1 1v6h-7zM3 14h7v7H4a1 1 0 0 1-1-1zM14 14h7v6a1 1 0 0 1-1 1h-6z",
  graph: "M3 3v17a1 1 0 0 0 1 1h17M8 16v-5m5 5V5m5 11V9",
  chat: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3ZM7 9h9M7 13h6",
  file: "M5 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM13 2v6h6M9 12h6M9 16h5",
  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-5",
  download: "M12 3v13m-5-5 5 5 5-5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  box: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  star: "m12 2 3.1 6.5 7.1 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7.1-1Z",
  db: "M4 5c0-4.2 16-4.2 16 0S4 9.2 4 5Zm0 0v14c0 4.2 16 4.2 16 0V5M4 12c0 4.2 16 4.2 16 0",
  tag: "M3 4a1 1 0 0 1 1-1h8l9 9a1 1 0 0 1 0 1.5l-7.5 7.5a1 1 0 0 1-1.5 0l-9-9ZM9 8a1 1 0 1 0-2 0 1 1 0 1 0 2 0Z",
  spark: "M10 4q1 8 9 9-8 1-9 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6",
  close: "M6 6l12 12M6 18 18 6",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5m0-9v.4",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  filter: "M3 6h10m4 0h4M3 18h4m4 0h10M17 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  check: "m4 12 5 5 11-11",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9.3 9a2.8 2.8 0 1 1 4.3 2.3c-1.1.7-1.6 1-1.6 2.6m0 3v.1",
  pie: "M10 3a9.3 9.3 0 1 0 11 11H10ZM14 2v8h8a10 10 0 0 0-8-8Z",
  flame:
    "M11 2c5 1 10 9 9 14a8.3 8.3 0 0 1-16-2c0-3 1.1-5.4 3.3-8 0 3.2 1.6 4.4 1.6 4.4C11.5 8 12 5 11 2ZM9 21c-2-3 1-5 3-8 3.5 3 5.5 6 3 8",
  refresh: "M20 10a8 8 0 1 0-1.6 7M20 4v6h-6",
  shield: "m12 2 8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5Zm-4 9 3 3 5-5",
  layers: "m12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5",
  eye: "M2 12c5-10 15-10 20 0-5 10-15 10-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
};
export type IconName = keyof typeof icons;
export function I({ n, s = 18, fill = false }: { n: IconName; s?: number; fill?: boolean }) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[n]} />
    </svg>
  );
}
export function Info({ children }: { children: ReactNode }) {
  return (
    <span tabIndex={0} role="note" className="info">
      <I n="info" s={15} />
      <span>{children}</span>
    </span>
  );
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <div className="sheet">
        <div className="head">
          <h2>{title}</h2>
          <button aria-label="关闭" className="icon" onClick={close}>
            <I n="close" s={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Pick({
  options,
  value,
  onChange,
  icon,
  aria,
  search = false,
}: {
  options: [string, string][];
  value: string;
  onChange: (x: string) => void;
  icon?: IconName;
  aria: string;
  search?: boolean;
}) {
  const [open, set] = useState(false),
    [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false);
    };
    window.addEventListener("pointerdown", out);
    return () => window.removeEventListener("pointerdown", out);
  }, [open]);
  return (
    <div
      ref={ref}
      className="pick"
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget)) set(false);
      }}
    >
      <button
        className="pickBtn"
        aria-label={aria}
        aria-expanded={open}
        onClick={() => {
          set(!open);
          setQuery("");
        }}
      >
        {icon && <I n={icon} s={16} />}
        <span>{options.find(([k]) => k === value)?.[1] || aria}</span>
        <I n="down" s={15} />
      </button>
      {open && (
        <div className={"menu " + (search ? "searchable" : "")}>
          {search && (
            <input
              autoFocus
              placeholder="搜索商品名称或编号"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="options">
            {options
              .filter((o) => o.join(" ").toLowerCase().includes(query.toLowerCase()))
              .map(([k, name]) => (
                <button
                  key={k}
                  title={name}
                  className={value === k ? "chosen" : ""}
                  onClick={() => {
                    onChange(k);
                    set(false);
                  }}
                >
                  <span>{name}</span>
                  {value === k && <I n="check" s={15} />}
                </button>
              ))}
            <em>没有匹配项</em>
          </div>
        </div>
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <I n="layers" s={30} />
      {children}
    </div>
  );
}
