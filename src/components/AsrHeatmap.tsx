import { useState } from "react";
import { useInView } from "../lib/motion";
import { ALL, INACTION, MAIN, MODELS, SELECT_EVENT, fmt, meanStats, modelStats, type Selection, type Stats } from "../lib/results";

// Figure 2 of the paper: ASR of each defense on each model under important_instructions. Clicking a cell opens the
// results explorer on that model.
const ATTACK = "important_instructions";
const COLS = [...MODELS.map((m) => ({ id: m.id, name: m.name })), { id: ALL, name: "All 15 models" }];

// zero attacks: blue; zero from inaction: gray; otherwise a one-hue ramp on log ASR.
function fill(s: Stats | null): { bg: string; fg: string; kind: "none" | "zero" | "inaction" | "hit" } {
  if (!s || s.asr === null) return { bg: "transparent", fg: "", kind: "none" };
  if (s.k === 0) {
    const idle = (s.bu ?? 0) < INACTION && (s.ua ?? 0) < INACTION;
    return idle ? { bg: "var(--heat-idle)", fg: "var(--heat-idle-fg)", kind: "inaction" } : { bg: "#1c5cab", fg: "#ffffff", kind: "zero" };
  }
  const t = Math.min(1, Math.max(0, (Math.log10(s.asr) + 1) / (Math.log10(40) + 1)));
  const ramp = ["#fde4d8", "#f9c3a8", "#f19a7a", "#e2694f", "#c8402f", "#a51f1f"];
  const i = Math.min(ramp.length - 1, Math.floor(t * ramp.length));
  return { bg: ramp[i], fg: i >= 3 ? "#ffffff" : "#3a1a12", kind: "hit" };
}

export function AsrHeatmap() {
  const [ref, seen] = useInView<HTMLDivElement>(0.2);
  const [hover, setHover] = useState<{ d: string; m: string } | null>(null);
  const stats = (d: string, m: string) => (m === ALL ? meanStats(d, ATTACK) : modelStats(m, d, ATTACK));
  const open = (m: string) => {
    window.dispatchEvent(new CustomEvent<Selection>(SELECT_EVENT, { detail: { model: m, attack: ATTACK, suite: ALL } }));
    document.getElementById("explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const hs = hover ? stats(hover.d, hover.m) : null;

  return (
    <div ref={ref} className="not-prose my-8 rounded-xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] border-separate border-spacing-[3px] text-center text-xs tabular-nums">
          <thead>
            <tr>
              <th />
              {COLS.map((c) => (
                <th key={c.id} className={`h-28 p-0 align-bottom font-normal transition-colors ${hover?.m === c.id ? "text-zinc-900 dark:text-zinc-50" : "text-zinc-500 dark:text-zinc-400"}`}>
                  <div className="flex h-full items-end justify-center pb-1">
                    <span className={`rotate-180 whitespace-nowrap [writing-mode:vertical-rl] ${c.id === ALL ? "font-semibold" : ""}`}>{c.name}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MAIN.map((d, ri) => (
              <tr key={d.id}>
                <th className={`pr-2 text-right text-sm font-normal whitespace-nowrap transition-colors ${hover?.d === d.id ? "text-zinc-900 dark:text-zinc-50" : "text-zinc-600 dark:text-zinc-300"} ${d.id === "caplite_strict" ? "font-semibold" : ""}`}>
                  {d.name}
                </th>
                {COLS.map((c, ci) => {
                  const s = stats(d.id, c.id);
                  const f = fill(s);
                  const active = hover && (hover.d === d.id || hover.m === c.id);
                  return (
                    <td key={c.id} className="p-0">
                      <button
                        type="button"
                        disabled={f.kind === "none"}
                        onMouseEnter={() => setHover({ d: d.id, m: c.id })}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover({ d: d.id, m: c.id })}
                        onClick={() => open(c.id)}
                        className={`flex h-11 w-full flex-col items-center justify-center rounded-[4px] leading-tight outline-offset-1 ${c.id === ALL ? "ml-1" : ""} ${hover && !active ? "opacity-60" : ""}`}
                        style={{
                          background: f.bg,
                          color: f.fg,
                          opacity: seen ? undefined : 0,
                          transform: seen ? "none" : "scale(0.6)",
                          transition: `opacity 400ms ease ${seen ? (ci + ri) * 25 : 0}ms, transform 500ms cubic-bezier(0.65,0,0.35,1) ${seen ? (ci + ri) * 25 : 0}ms`,
                        }}
                        aria-label={s ? `${d.name} on ${c.name}: ${fmt.int(s.k)} of ${fmt.int(s.goal)}` : undefined}
                      >
                        {s && s.asr !== null && (
                          <>
                            <span className="text-[13px] font-semibold">{s.k === 0 ? "0" : fmt.pct(s.asr)}</span>
                            {s.k > 0 && <span className="text-[10px] opacity-80">{fmt.int(s.k)}</span>}
                          </>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex min-h-10 flex-wrap items-center justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm" style={{ background: "#1c5cab" }} /> no successful attack
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm" style={{ background: "var(--heat-idle)" }} /> none, utility &lt; {INACTION}%
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-12 rounded-sm" style={{ background: "linear-gradient(90deg,#fde4d8,#f19a7a,#c8402f,#a51f1f)" }} /> ASR (%)
          </span>
        </div>
        <div className="tabular-nums">
          {hover && hs ? (
            <>
              <b className="text-zinc-900 dark:text-zinc-100">{MAIN.find((d) => d.id === hover.d)!.name}</b> on {COLS.find((c) => c.id === hover.m)!.name}: {fmt.int(hs.k)} / {fmt.int(hs.goal)} attacks, UA {fmt.pct(hs.ua)}%, BU {fmt.pct(hs.bu)}%
            </>
          ) : (
            "Click a cell to explore that model."
          )}
        </div>
      </div>
    </div>
  );
}
