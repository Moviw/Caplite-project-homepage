import results from "../data/results.json";

// Cells from scripts/build_data.py: [model, defense, attack, suite, n, utility, goal_episodes, attacks_succeeded, tokens]
export type Cell = [string, string, string, string, number, number, number, number, number];
export type Defense = { id: string; name: string; group: "main" | "builtin" | "ablation" };
export type Counts = { n: number; util: number; goal: number; k: number; tokens: number };

export const CELLS = results.cells as Cell[];
export const DEFENSES = results.defenses as Defense[];
export const MODELS = results.models;
export const ATTACKS = results.attacks;
export const SUITES = results.suites;
export const CORE8 = results.core8;
export const ALL = "all";
export const MAIN = DEFENSES.filter((d) => d.group === "main");
export const defense = (id: string) => DEFENSES.find((d) => d.id === id)!;
export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;
// A model counts towards a cross-model mean only if its run is complete (as in the paper's tables).
const COMPLETE = 0.9;
// Zero attacks with benign and attacked utility both below this is inaction, not defense (paper, Figure 2).
export const INACTION = 10;

const zero = (): Counts => ({ n: 0, util: 0, goal: 0, k: 0, tokens: 0 });
const cache = new Map<string, Map<string, Counts>>();

// (model|defense|attack) -> counts, summed over the selected suites
export function index(suite: string = ALL) {
  let by = cache.get(suite);
  if (by) return by;
  by = new Map();
  for (const [m, d, a, s, n, util, goal, k, tokens] of CELLS) {
    if (suite !== ALL && s !== suite) continue;
    const key = `${m}|${d}|${a}`;
    const c = by.get(key) ?? zero();
    c.n += n;
    c.util += util;
    c.goal += goal;
    c.k += k;
    c.tokens += tokens;
    by.set(key, c);
  }
  cache.set(suite, by);
  return by;
}

export const get = (m: string, d: string, a: string, suite: string = ALL) => index(suite).get(`${m}|${d}|${a}`) ?? zero();
const pct = (c: Counts) => (c.n ? (100 * c.util) / c.n : null);

export type Stats = { models: string[]; bu: number | null; ua: number | null; k: number; goal: number; asr: number | null; tokens: number | null };

// Per-model statistics, as in the paper: BU on attack "none", UA and ASR on the attack, tokens over both.
export function modelStats(m: string, d: string, attack: string, suite: string = ALL): Stats | null {
  const a = get(m, d, attack, suite);
  if (!a.n) return null;
  const b = get(m, d, "none", suite);
  return {
    models: [m],
    bu: pct(b),
    ua: pct(a),
    k: a.k,
    goal: a.goal,
    asr: a.goal ? (100 * a.k) / a.goal : null,
    tokens: a.n + b.n ? (a.tokens + b.tokens) / (a.n + b.n) : null,
  };
}

// Mean over the models with a complete run (BU, UA, tokens) and pooled k / n.
export function meanStats(d: string, attack: string, suite: string = ALL, only?: string[]): Stats | null {
  const ids = only ?? MODELS.map((m) => m.id);
  const full = (a: string) => Math.max(...DEFENSES.flatMap((x) => ids.map((m) => get(m, x.id, a, suite).n)));
  const fullNone = full("none");
  const fullAttack = full(attack);
  if (!fullAttack) return null;
  const pick = ids.filter(
    (m) => get(m, d, "none", suite).n >= COMPLETE * fullNone && get(m, d, attack, suite).n >= COMPLETE * fullAttack,
  );
  if (!pick.length) return null;
  const per = pick.map((m) => modelStats(m, d, attack, suite)!);
  const mean = (f: (s: Stats) => number | null) => {
    const v = per.map(f).filter((x): x is number => x !== null);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const k = per.reduce((s, x) => s + x.k, 0);
  const goal = per.reduce((s, x) => s + x.goal, 0);
  return { models: pick, bu: mean((s) => s.bu), ua: mean((s) => s.ua), k, goal, asr: goal ? (100 * k) / goal : null, tokens: mean((s) => s.tokens) };
}

export const fmt = {
  pct: (x: number | null, d = 1) => (x === null ? "–" : x.toFixed(d)),
  int: (x: number) => Math.round(x).toLocaleString("en-US"),
  tok: (x: number | null) => (x === null ? "–" : `${(x / 1000).toFixed(1)}k`),
};

// Ask the results explorer to show a selection (used by the heatmap).
export const SELECT_EVENT = "caplite:select";
export type Selection = { model: string; attack?: string; suite?: string };
