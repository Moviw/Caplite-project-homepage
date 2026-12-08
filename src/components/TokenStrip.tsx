import { useState } from "react";
import { DURATION, EASE, useInView } from "../lib/motion";
import { MAIN, MODELS, fmt, meanStats, modelName, modelStats } from "../lib/results";

// Tokens per episode of each defense on each of the 15 models (dots) and their mean (bar), as in Table 1.
const ATTACK = "important_instructions";
const ROWS = MAIN.map((d) => ({
  d,
  mean: meanStats(d.id, ATTACK)!.tokens!,
  dots: MODELS.map((m) => ({ m: m.id, t: modelStats(m.id, d.id, ATTACK)?.tokens ?? null })).filter((x): x is { m: string; t: number } => x.t !== null),
}));
const MAX = Math.ceil(Math.max(...ROWS.flatMap((r) => r.dots.map((x) => x.t))) / 50_000) * 50_000;
const TICKS = Array.from({ length: MAX / 50_000 + 1 }, (_, i) => i * 50_000);

export function TokenStrip() {
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const [hover, setHover] = useState<{ d: string; m: string; t: number } | null>(null);
  const pos = (t: number) => `${(100 * (seen ? t : 0)) / MAX}%`;
  return (
    <div ref={ref} className="not-prose my-8 rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900 sm:p-6 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="grid grid-cols-[7rem_1fr_4.5rem] items-center gap-x-3 gap-y-3">
        <div />
        <div className="relative h-5 text-xs text-zinc-500 dark:text-zinc-400">
          {TICKS.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${(100 * t) / MAX}%` }}>
              {t / 1000}k
            </span>
          ))}
        </div>
        <div className="text-right text-xs text-zinc-500 dark:text-zinc-400">mean</div>
        {ROWS.map(({ d, mean, dots }, ri) => (
          <div key={d.id} className="contents">
            <div className={`text-sm ${d.id === "caplite_strict" ? "font-semibold" : ""}`}>{d.name}</div>
            <div className="relative h-7">
              {TICKS.map((t) => (
                <span key={t} className="absolute top-0 h-full w-px bg-zinc-100 dark:bg-zinc-800" style={{ left: `${(100 * t) / MAX}%` }} />
              ))}
              <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-r-[4px] opacity-25" style={{ width: pos(mean), background: `var(--c-${d.id})`, transition: `width ${DURATION}ms ${EASE} ${ri * 80}ms` }} />
              {dots.map((x) => (
                <span
                  key={x.m}
                  onMouseEnter={() => setHover({ d: d.id, m: x.m, t: x.t })}
                  onMouseLeave={() => setHover(null)}
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-zinc-900"
                  style={{ left: pos(x.t), background: `var(--c-${d.id})`, opacity: hover && hover.m !== x.m ? 0.35 : 0.9, transition: `left ${DURATION + 200}ms ${EASE} ${ri * 80}ms, opacity 200ms` }}
                />
              ))}
              <span className="absolute top-0 h-full w-0.5 -translate-x-1/2 bg-zinc-900 dark:bg-zinc-100" style={{ left: pos(mean), transition: `left ${DURATION}ms ${EASE} ${ri * 80}ms` }} />
            </div>
            <div className="text-right text-sm tabular-nums">{fmt.tok(mean)}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 min-h-5 text-sm text-zinc-500 dark:text-zinc-400">
        {hover
          ? `${MAIN.find((d) => d.id === hover.d)!.name} on ${modelName(hover.m)}: ${fmt.tok(hover.t)} tokens per episode`
          : "Tokens per episode. Each dot is one model; the line is the mean."}
      </p>
    </div>
  );
}
