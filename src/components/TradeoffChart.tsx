import { useMemo, useState } from "react";
import { useInView, useTween } from "../lib/motion";
import { ALL, MODELS, defense, fmt, meanStats, modelStats, type Stats } from "../lib/results";

// Figure 1 of the paper as an interactive chart: attack success (reversed, symlog) against utility under attack,
// bubble area proportional to tokens per episode. Choosing a model moves every bubble to that model's values.
const ATTACK = "important_instructions";
const SHOWN = ["undefended", "progent", "ipiguard", "drift", "camel_secpol", "caplite_strict", "spotlighting_with_delimiting", "repeat_user_prompt", "transformers_pi_detector"];
const W = 760;
const H = 470;
const M = { l: 58, r: 24, t: 18, b: 52 };
const C = 0.1; // symlog linear threshold, in ASR percentage points
const sym = (x: number) => Math.log10(1 + x / C);
const ASR_TICKS = [0, 0.1, 1, 10, 30];
const ASR_MAX = sym(45);
const UA_MAX = 90;
const x = (asr: number) => W - M.r - (Math.min(sym(asr), ASR_MAX) / ASR_MAX) * (W - M.l - M.r);
const y = (ua: number) => H - M.b - (ua / UA_MAX) * (H - M.t - M.b);
const r = (tokens: number) => 22 * Math.sqrt(tokens / 100_000);
const color = (id: string) => `var(--c-${defense(id).group === "main" ? id : "other"})`;
const eff = (s: Stats) => s.ua! / (s.tokens! / 1000);

type Point = { id: string; s: Stats | null };

// Non-dominated defenses: no other has lower ASR and higher utility under attack.
function frontier(points: { id: string; asr: number; ua: number }[]) {
  const sorted = [...points].sort((a, b) => a.asr - b.asr || b.ua - a.ua);
  const out: typeof points = [];
  for (const p of sorted) if (!out.length || p.ua > out[out.length - 1].ua) out.push(p);
  return out;
}

// Label placement: try positions around each bubble and keep the one with the least overlap with the chart edges,
// the bubbles and the labels already placed (CapLite first).
function placeLabels(items: { id: string; cx: number; cy: number; r: number; text: string }[], line: [number, number][]) {
  type Box = { x: number; y: number; w: number; h: number };
  const boxes: Box[] = [];
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const cost = (b: Box) => {
    const out = Math.max(0, M.l - b.x) + Math.max(0, b.x + b.w - (W - 2)) + Math.max(0, 2 - b.y) + Math.max(0, b.y + b.h - (H - M.b));
    const lab = boxes.reduce((s, o) => s + overlap(b, o), 0);
    // other bubbles get a margin, so a label never sits closer to a neighbour than to its own bubble
    const bub = items.reduce((s, it) => {
      const m = it.id === self ? 0 : 10;
      return s + overlap(b, { x: it.cx - it.r - m, y: it.cy - it.r - m, w: 2 * (it.r + m), h: 2 * (it.r + m) });
    }, 0);
    const onLine = line.filter(([px, py]) => px > b.x && px < b.x + b.w && py > b.y - 2 && py < b.y + b.h + 2).length;
    return 1000 * out + 3 * lab + bub + 40 * onLine + order;
  };
  let self = "";
  let order = 0;
  const pos: Record<string, { dx: number; dy: number }> = {};
  for (const it of [...items].sort((a, b) => (a.id === "caplite_strict" ? -1 : b.id === "caplite_strict" ? 1 : 0))) {
    const w = it.text.length * 6.6;
    const h = 15;
    const g = it.r + 5;
    // (box left, box top) relative to the bubble centre
    const tries: [number, number][] = [
      [g, -8], [-g - w, -8],
      [-w / 2, -it.r - 18], [-w / 2, it.r + 3],
      [g - 4, -it.r - 14], [g - 4, it.r - 2], [-g - w + 4, -it.r - 14], [-g - w + 4, it.r - 2],
      [-w + 4, -it.r - 30], [-w + 4, it.r + 16], [-w / 2, -it.r - 34], [-w / 2, it.r + 19],
    ];
    let best = tries[0];
    let bestCost = Infinity;
    self = it.id;
    for (const [k, [bx, by]] of tries.entries()) {
      order = 4 * k; // prefer the positions listed first
      const c = cost({ x: it.cx + bx, y: it.cy + by, w, h });
      if (c < bestCost - 1e-6) {
        best = [bx, by];
        bestCost = c;
      }
    }
    boxes.push({ x: it.cx + best[0], y: it.cy + best[1], w, h });
    pos[it.id] = { dx: best[0], dy: best[1] + 12 };
  }
  return pos;
}

export function TradeoffChart() {
  const [model, setModel] = useState(ALL);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<string | null>(null);
  const [ref, seen] = useInView<HTMLDivElement>(0.25);

  const points: Point[] = useMemo(
    () => SHOWN.map((id) => ({ id, s: model === ALL ? meanStats(id, ATTACK) : modelStats(model, id, ATTACK) })),
    [model],
  );
  const dots = useMemo(
    () => SHOWN.flatMap((id) => MODELS.map((m) => ({ id, m: m.id, s: modelStats(m.id, id, ATTACK) })).filter((d) => d.s && d.s.asr !== null)),
    [],
  );
  const visible = (p: Point) => !!p.s && p.s.asr !== null && !hidden.has(p.id);
  // the chart starts collapsed at the origin and grows in when it scrolls into view
  const target = points.flatMap((p) => {
    const ok = visible(p) && seen;
    return ok ? [x(p.s!.asr!), y(p.s!.ua!), r(p.s!.tokens!), 1] : [x(p.s?.asr ?? 0), y(p.s?.ua ?? 0), 0, 0];
  });
  const tw = useTween(target, 800);
  const at = (i: number) => ({ cx: tw[4 * i], cy: tw[4 * i + 1], r: tw[4 * i + 2], o: tw[4 * i + 3] });

  const labels = useMemo(() => {
    const vis = points.filter(visible);
    const f = frontier(vis.map((p) => ({ id: p.id, asr: p.s!.asr!, ua: p.s!.ua! })));
    const line: [number, number][] = [];
    for (let j = 1; j < f.length; j++) {
      const [x0, y0, x1, y1] = [x(f[j - 1].asr), y(f[j - 1].ua), x(f[j].asr), y(f[j].ua)];
      for (let t = 0; t <= 1; t += 0.02) line.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
    return placeLabels(
      vis.map((p) => ({ id: p.id, cx: x(p.s!.asr!), cy: y(p.s!.ua!), r: r(p.s!.tokens!), text: `${defense(p.id).name} (${eff(p.s!).toFixed(2)})` })),
      line,
    );
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, hidden],
  );
  const front = frontier(points.filter(visible).map((p, _i) => ({ id: p.id, asr: p.s!.asr!, ua: p.s!.ua! })));
  const frontPath = front
    .map((f, j) => {
      const i = points.findIndex((p) => p.id === f.id);
      const { cx, cy } = at(i);
      return `${j ? "L" : "M"}${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");
  const hovered = hover ? points.find((p) => p.id === hover) : null;

  return (
    <div ref={ref} className="not-prose my-8 rounded-xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-400">
          Model
          <select
            className="h-10 rounded-lg border border-zinc-300 bg-white px-3 text-base font-normal text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            <option value={ALL}>All models (mean)</option>
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-1.5" aria-label="Show or hide defenses">
          {SHOWN.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                const next = new Set(hidden);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setHidden(next);
              }}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-opacity duration-300 ${hidden.has(id) ? "opacity-40" : ""} border-zinc-300 text-zinc-700 dark:border-zinc-600 dark:text-zinc-300`}
              aria-pressed={!hidden.has(id)}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color(id) }} />
              {defense(id).name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
      <div className="relative min-w-[40rem]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-zinc-500 dark:text-zinc-400" role="img" aria-label="Attack success rate against utility under attack">
          {/* grid and axes */}
          {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className="stroke-zinc-200 dark:stroke-zinc-800" />
              <text x={M.l - 8} y={y(v) + 4} textAnchor="end" className="fill-current text-[12px]">
                {v}
              </text>
            </g>
          ))}
          {ASR_TICKS.map((v) => (
            <g key={v}>
              <line x1={x(v)} x2={x(v)} y1={M.t} y2={H - M.b} className="stroke-zinc-200 dark:stroke-zinc-800" />
              <text x={x(v)} y={H - M.b + 18} textAnchor="middle" className="fill-current text-[12px]">
                {v}
              </text>
            </g>
          ))}
          <text x={(M.l + W - M.r) / 2} y={H - 10} textAnchor="middle" className="fill-current text-[13px]">
            Attack success rate (%, symlog scale, reversed) → lower is better
          </text>
          <text transform={`translate(16 ${(M.t + H - M.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-current text-[13px]">
            Utility under attack (%) ↑
          </text>

          {/* single models, faint, only in the mean view */}
          <g style={{ opacity: model === ALL && seen ? 1 : 0, transition: "opacity 500ms" }}>
            {dots
              .filter((d) => !hidden.has(d.id))
              .map((d) => (
                <circle key={`${d.id}-${d.m}`} cx={x(d.s!.asr!)} cy={y(d.s!.ua!)} r={2.5} fill={color(d.id)} opacity={0.28} />
              ))}
          </g>

          <path d={frontPath} fill="none" strokeDasharray="6 5" strokeWidth={1.5} className="stroke-zinc-500 dark:stroke-zinc-400" />

          {points.map((p, i) => {
            const { cx, cy, r: rr, o } = at(i);
            const lab = labels[p.id];
            return (
              <g key={p.id} style={{ opacity: o }} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}>
                <circle cx={cx} cy={cy} r={Math.max(rr, 0)} fill={color(p.id)} fillOpacity={0.22} stroke={color(p.id)} strokeWidth={p.id === "caplite_strict" ? 2.5 : 1.5} />
                <circle cx={cx} cy={cy} r={Math.max(rr + 10, 12)} fill="transparent" />
                {lab && p.s && (
                  <text
                    x={cx + lab.dx}
                    y={cy + lab.dy}
                    className={`fill-zinc-800 text-[12px] dark:fill-zinc-200 ${p.id === "caplite_strict" ? "font-semibold" : ""}`}
                    style={{ paintOrder: "stroke" }}
                    stroke="var(--label-halo)"
                    strokeWidth={3}
                  >
                    {defense(p.id).name} ({eff(p.s).toFixed(2)})
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hovered?.s && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
            style={{ left: `${(100 * x(hovered.s.asr!)) / W}%`, top: `${(100 * y(hovered.s.ua!)) / H}%`, transform: "translate(-50%, calc(-100% - 18px))" }}
          >
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{defense(hovered.id).name}</div>
            <div className="mt-1 grid grid-cols-[auto_auto] gap-x-3 text-zinc-600 tabular-nums dark:text-zinc-300">
              <span>ASR</span>
              <span>
                {fmt.pct(hovered.s.asr, 2)}% ({fmt.int(hovered.s.k)}/{fmt.int(hovered.s.goal)})
              </span>
              <span>Utility under attack</span>
              <span>{fmt.pct(hovered.s.ua)}%</span>
              <span>Tokens per episode</span>
              <span>{fmt.tok(hovered.s.tokens)}</span>
              <span>UA per 1k tokens</span>
              <span>{eff(hovered.s).toFixed(2)}</span>
              {model === ALL && (
                <>
                  <span>Models</span>
                  <span>{hovered.s.models.length}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      </div>
      <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">Bubble area: tokens per episode. Dashed line: Pareto frontier. Click a defense to hide it.</p>
    </div>
  );
}
