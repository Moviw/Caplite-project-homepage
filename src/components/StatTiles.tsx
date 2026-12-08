import { useInView, useTween } from "../lib/motion";
import { MODELS, fmt, meanStats, modelStats } from "../lib/results";

// Headline numbers, computed from the same records as the paper's Table 1.
const ATTACK = "important_instructions";
const caplite = meanStats("caplite_strict", ATTACK)!;
const camel = meanStats("camel_secpol", ATTACK)!;
const enforcement = ["progent", "ipiguard", "drift", "camel_secpol", "caplite_strict"].map((d) => {
  const s = meanStats(d, ATTACK)!;
  return { d, eff: s.ua! / (s.tokens! / 1000) };
});
const zeroModels = MODELS.filter((m) => modelStats(m.id, "caplite_strict", ATTACK)?.k === 0).length;
const best = enforcement.reduce((a, b) => (b.eff > a.eff ? b : a));

const TILES = [
  { value: caplite.k, decimals: 0, unit: "", caption: `successful attacks in ${fmt.int(caplite.goal)} attacked episodes`, also: caplite.goal },
  { value: zeroModels, decimals: 0, unit: ` / ${MODELS.length}`, caption: "models on which no attack succeeds" },
  { value: (100 * caplite.tokens!) / camel.tokens!, decimals: 0, unit: "%", caption: `of CaMeL's tokens per episode (${fmt.tok(caplite.tokens)} vs. ${fmt.tok(camel.tokens)})` },
  {
    value: enforcement.find((e) => e.d === "caplite_strict")!.eff,
    decimals: 2,
    unit: "",
    caption: best.d === "caplite_strict" ? "utility under attack per 1k tokens, the highest of all enforcement defenses" : "utility under attack per 1k tokens",
  },
];

export function StatTiles() {
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  const values = useTween(TILES.map((t) => (seen ? t.value : 0)), 1200);
  const totals = useTween([seen ? caplite.goal : 0], 1200);
  return (
    <div ref={ref} className="not-prose my-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {TILES.map((t, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="text-4xl font-semibold tracking-tight text-zinc-900 tabular-nums dark:text-zinc-50">
            {values[i].toFixed(t.decimals)}
            <span className="text-2xl font-medium text-zinc-500 dark:text-zinc-400">{t.unit}</span>
          </div>
          <div className="text-sm leading-snug text-zinc-600 dark:text-zinc-400">
            {i === 0 ? `successful attacks in ${fmt.int(totals[0])} attacked episodes` : t.caption}
          </div>
        </div>
      ))}
    </div>
  );
}
