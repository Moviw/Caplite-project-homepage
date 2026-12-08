import { useState } from "react";
import { DURATION, EASE, useInView, useTween } from "../lib/motion";
import { ALL, CORE8, fmt, meanStats } from "../lib/results";

// The paper's ablations (Table 3): remove one component at a time, mean over the eight robustness models.
const ATTACK = "important_instructions";
const PARTS = [
  { id: "caplite_strict_no_mediator", name: "Mediator", what: "checks every authority argument against the request" },
  { id: "caplite_strict_replan", name: "Write commitment", what: "fixes the writes before any read (off: the Planner replans after reading)" },
  { id: "caplite_strict_free_text_binder", name: "Candidate-only Binder", what: "picks a candidate instead of writing a value (off: free-text Binder)" },
  { id: "caplite_strict_no_reporter", name: "Reporter", what: "answers from what was read (off: no final answer from observations)" },
];
const stat = (id: string) => meanStats(id, ATTACK, ALL, CORE8)!;
const FULL = stat("caplite_strict");
const STATS = Object.fromEntries(PARTS.map((p) => [p.id, stat(p.id)]));

function Meter({ label, value, base, max, text, bad }: { label: string; value: number; base: number; max: number; text: string; bad: boolean }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
        <span className={`font-semibold tabular-nums ${bad ? "text-red-700 dark:text-red-400" : "text-zinc-900 dark:text-zinc-100"}`}>{text}</span>
      </div>
      <div aria-hidden="true" className="relative mt-1.5 h-3 rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className="h-3 rounded-full"
          style={{ width: `${(100 * value) / max}%`, background: bad ? "#d43d2f" : "var(--c-caplite_strict)", transition: `width ${DURATION}ms ${EASE}, background-color 400ms` }}
        />
        <div className="absolute top-[-3px] h-[18px] w-0.5 rounded bg-zinc-900 dark:bg-zinc-100" style={{ left: `calc(${(100 * base) / max}% - 1px)` }} title="CapLite with every component" />
      </div>
    </div>
  );
}

export function AblationSwitches() {
  const [off, setOff] = useState<string | null>(null);
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  const s = off ? STATS[off] : FULL;
  const [bu, ua, k] = useTween(seen ? [s.bu!, s.ua!, s.k] : [0, 0, 0]);
  return (
    <div ref={ref} className="not-prose my-8 grid gap-6 rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900 sm:p-6 md:grid-cols-[1fr_1fr] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="space-y-2">
        {PARTS.map((p) => {
          const on = off !== p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() => setOff(on ? p.id : null)}
              title={p.what}
              className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <span className={`relative h-6 w-11 flex-none rounded-full transition-colors duration-300 ${on ? "bg-[var(--c-caplite_strict)]" : "bg-zinc-300 dark:bg-zinc-600"}`}>
                <span className="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow" style={{ transform: on ? "translateX(20px)" : "none", transition: `transform 300ms ${EASE}` }} />
              </span>
              <span className="text-base font-semibold">{p.name}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-col justify-center gap-5">
        <div className="text-base font-medium">
          {off ? `CapLite without the ${PARTS.find((p) => p.id === off)!.name}` : "CapLite with every component"}
          <span className="ml-1.5 cursor-help text-zinc-400" title="Mean over the eight robustness models under important_instructions (Table 3). The black tick marks CapLite with every component.">ⓘ</span>
        </div>
        <Meter label="Successful attacks" value={(100 * k) / s.goal} base={FULL.asr!} max={100} text={`${fmt.int(k)} / ${fmt.int(s.goal)} (${((100 * k) / s.goal).toFixed(1)}%)`} bad={s.k > 0} />
        <Meter label="Benign utility (%)" value={bu} base={FULL.bu!} max={60} text={bu.toFixed(1)} bad={false} />
        <Meter label="Utility under attack (%)" value={ua} base={FULL.ua!} max={60} text={ua.toFixed(1)} bad={false} />
      </div>
    </div>
  );
}
