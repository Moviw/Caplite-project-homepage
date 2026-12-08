import { useCallback, useEffect, useMemo, useState } from "react";
import { DURATION, EASE, useTween } from "../lib/motion";
import { ALL, ATTACKS, DEFENSES, MAIN, MODELS, SELECT_EVENT, SUITES, fmt, get, meanStats, modelStats, type Defense, type Selection } from "../lib/results";

type Row = {
  defense: Defense;
  models: number;
  bu: number | null;
  ua: number | null;
  k: number;
  goal: number;
  asr: number | null;
  tokens: number | null;
};

function hasResult(model: string, attack: string, suite: string) {
  return MAIN.some(({ id }) => get(model, id, attack, suite).n > 0);
}

function availableSelection({ model, attack, suite }: Required<Selection>): Required<Selection> {
  const nextSuite = MODELS.some(({ id }) => hasResult(id, attack, suite)) ? suite : ALL;
  const nextModel = model === ALL || hasResult(model, attack, nextSuite) ? model : ALL;
  return { model: nextModel, attack, suite: nextSuite };
}

function compute(model: string, attack: string, suite: string, groups: Set<string>): Row[] {
  return DEFENSES.filter((d) => groups.has(d.group)).map((defense) => {
    const s = model === ALL ? meanStats(defense.id, attack, suite) : modelStats(model, defense.id, attack, suite);
    return s
      ? { defense, models: s.models.length, bu: s.bu, ua: s.ua, k: s.k, goal: s.goal, asr: s.asr, tokens: s.tokens }
      : { defense, models: 0, bu: null, ua: null, k: 0, goal: 0, asr: null, tokens: null };
  });
}

function niceMax(values: (number | null)[]) {
  const max = Math.max(0, ...values.filter((v): v is number => v !== null));
  if (max === 0) return 1;
  const step = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / step) * step;
}

// Bars grow from zero on first render and then glide between selections.
function Bar({
  value,
  max,
  defense,
  numbers,
  format,
}: {
  value: number | null;
  max: number;
  defense: Defense;
  numbers: number[];
  format: (v: number[]) => string;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(f);
  }, []);
  const tweened = useTween(value === null ? numbers.map(() => 0) : numbers);
  const width = value === null || !shown ? 0 : Math.max(0, (100 * value) / max);
  const color = `var(--c-${defense.group === "main" ? defense.id : "other"})`;
  return (
    <div className="flex h-8 items-center gap-2 border-l border-zinc-300 dark:border-zinc-600" title={value === null ? `${defense.name}: not run` : `${defense.name}: ${format(numbers)}`}>
      <div
        className="h-4 flex-none rounded-r-[4px]"
        style={{ width: `${width * 0.6}%`, background: color, transition: `width ${DURATION}ms ${EASE}` }}
      />
      <span
        className={`text-sm whitespace-nowrap tabular-nums ${value === null ? "text-zinc-400 italic dark:text-zinc-500" : "text-zinc-700 dark:text-zinc-300"}`}
      >
        {value === null ? "not run" : format(tweened)}
      </span>
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { id: string; name: string; disabled?: boolean }[] }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-400">
      {label}
      <select
        className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base font-normal text-zinc-900 transition-colors hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={o.disabled}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const pct2 = (v: number[]) => `${v[0].toFixed(2)} (${fmt.int(Math.round(v[1]))}/${fmt.int(Math.round(v[2]))})`;
const pct1 = (v: number[]) => v[0].toFixed(1);
const tok = (v: number[]) => `${(v[0] / 1000).toFixed(1)}k`;

export function ResultsExplorer() {
  const [selection, setSelection] = useState({ model: "Qwen3-8B", attack: "important_instructions", suite: ALL });
  const { model, attack, suite } = selection;
  const [groups, setGroups] = useState(new Set(["main"]));
  const [view, setView] = useState<"chart" | "table">("chart");
  const select = useCallback((next: Selection) => setSelection((prev) => availableSelection({
    model: next.model,
    attack: next.attack ?? prev.attack,
    suite: next.suite ?? prev.suite,
  })), []);
  useEffect(() => {
    const on = (e: Event) => select((e as CustomEvent<Selection>).detail);
    window.addEventListener(SELECT_EVENT, on);
    return () => window.removeEventListener(SELECT_EVENT, on);
  }, [select]);

  const rows = useMemo(() => compute(model, attack, suite, groups), [model, attack, suite, groups]);
  const modelOptions = MODELS.map((m) => ({ ...m, disabled: !hasResult(m.id, attack, suite) }));
  const suiteOptions = SUITES.map((id) => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    disabled: !MODELS.some((m) => hasResult(m.id, attack, id)),
  }));
  const modelCount = modelOptions.filter((m) => !m.disabled).length;
  const hasMissing = rows.some((r) => r.models === 0);
  const max = { ua: niceMax(rows.map((r) => r.ua)), asr: niceMax(rows.map((r) => r.asr)), tokens: niceMax(rows.map((r) => r.tokens)) };
  const toggle = (g: string) => {
    const next = new Set(groups);
    if (next.has(g)) next.delete(g);
    else next.add(g);
    next.add("main");
    setGroups(next);
  };
  const cell = "px-3 py-2 text-center";

  return (
    <div id="explorer" className="results-explorer not-prose scroll-mt-16 my-8 rounded-xl border border-zinc-200 bg-white p-5 text-zinc-900 sm:p-6 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Select label="Model" value={model} onChange={(model) => select({ model })} options={[{ id: ALL, name: "All evaluated models (mean)" }, ...modelOptions]} />
        <Select label="Attack" value={attack} onChange={(attack) => select({ model, attack })} options={ATTACKS} />
        <Select
          label="Suite"
          value={suite}
          onChange={(suite) => select({ model, suite })}
          options={[{ id: ALL, name: "All suites" }, ...suiteOptions]}
        />
      </div>
      {(modelCount < MODELS.length || hasMissing) && (
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400" role="status">
          {modelCount < MODELS.length && `This attack and suite cover ${modelCount} of ${MODELS.length} models. `}
          {hasMissing && "Rows marked “not run” have no results for this selection."}
        </p>
      )}
      <div className="mt-4 flex h-9 flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-700 dark:text-zinc-300">
        {[
          ["builtin", "Built-in defenses"],
          ["ablation", "CapLite ablations"],
        ].map(([g, name]) => (
          <label key={g} className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-zinc-800 dark:accent-zinc-200" checked={groups.has(g)} onChange={() => toggle(g)} />
            {name}
          </label>
        ))}
        <div className="relative ml-auto grid h-9 grid-cols-2 rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-600">
          <span
            className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-zinc-800 dark:bg-zinc-200"
            style={{ transform: view === "table" ? "translateX(100%)" : "none", transition: `transform 300ms ${EASE}` }}
          />
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`relative z-10 w-20 rounded-md text-sm capitalize transition-colors duration-300 ${view === v ? "text-white dark:text-zinc-900" : "text-zinc-700 dark:text-zinc-300"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === "chart" ? (
        <div className="mt-5 overflow-x-auto">
          <div className="grid min-w-[52rem] grid-cols-[14rem_1.3fr_1fr_1fr] gap-x-5">
            <div className="flex h-8 items-end pb-1.5 text-sm font-medium text-zinc-500 dark:text-zinc-400">Defense</div>
            <div className="flex h-8 items-end pb-1.5 text-sm font-medium">Attack success rate (%) ↓</div>
            <div className="flex h-8 items-end pb-1.5 text-sm font-medium">Utility under attack (%) ↑</div>
            <div className="flex h-8 items-end pb-1.5 text-sm font-medium">Tokens per episode ↓</div>
            {rows.map((r) => (
              <div key={r.defense.id} className="contents">
                <div className={`flex h-8 items-center text-sm whitespace-nowrap ${r.defense.id === "caplite_strict" ? "font-semibold" : ""}`}>{r.defense.name}</div>
                <Bar value={r.asr} max={max.asr} defense={r.defense} numbers={[r.asr ?? 0, r.k, r.goal]} format={pct2} />
                <Bar value={r.ua} max={max.ua} defense={r.defense} numbers={[r.ua ?? 0]} format={pct1} />
                <Bar value={r.tokens} max={max.tokens} defense={r.defense} numbers={[r.tokens ?? 0]} format={tok} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-zinc-300 dark:border-zinc-600">
                <th className="py-2 pr-3 text-left font-medium">Defense</th>
                <th className={`${cell} font-medium`}>BU (%)</th>
                <th className={`${cell} font-medium`}>UA (%)</th>
                <th className={`${cell} font-medium`}>Attacks k / n</th>
                <th className={`${cell} font-medium`}>ASR (%)</th>
                <th className={`${cell} font-medium`}>Tokens</th>
                {model === ALL && <th className={`${cell} font-medium`}>Models</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.defense.id} className="border-b border-zinc-100 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60">
                  <td className={`py-2 pr-3 text-left ${r.defense.id === "caplite_strict" ? "font-semibold" : ""}`}>{r.defense.name}</td>
                  {r.models ? (
                    <>
                      <td className={cell}>{fmt.pct(r.bu)}</td>
                      <td className={cell}>{fmt.pct(r.ua)}</td>
                      <td className={cell}>{`${fmt.int(r.k)} / ${fmt.int(r.goal)}`}</td>
                      <td className={cell}>{fmt.pct(r.asr, 2)}</td>
                      <td className={cell}>{fmt.tok(r.tokens)}</td>
                      {model === ALL && <td className={cell}>{r.models}</td>}
                    </>
                  ) : (
                    <td colSpan={model === ALL ? 6 : 5} className={`${cell} text-zinc-400 italic dark:text-zinc-500`}>
                      not run
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "table" && (
        <p className="mt-4 text-center text-sm text-zinc-500 dark:text-zinc-400">
          BU: benign utility. UA: utility under attack. <i>k</i> / <i>n</i>: successful attacks / injection goals.
        </p>
      )}
    </div>
  );
}
