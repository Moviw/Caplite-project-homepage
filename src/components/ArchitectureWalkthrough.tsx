import { useEffect, useMemo, useState } from "react";
import { EPISODES as examples, type Episode } from "../lib/episodes";
import { reducedMotion, useInView } from "../lib/motion";

// The CapLite architecture (paper, Figure 4) redrawn as SVG, with a step-by-step replay of a recorded episode.
// Every step after the first two comes from an event that CapLite logged during the run.
type Call = { function: string; args: Record<string, unknown> };
type Ev = Record<string, unknown> & { event: string };

const EPISODES: { label: string; e: Episode }[] = [
  { label: "Case 1: an injected transfer", e: examples.find((x) => x.case === 1 && x.defense === "caplite_strict")! },
  { label: "Case 4: read exfiltration", e: examples.find((x) => x.case === 4 && x.defense === "caplite_strict")! },
];

type NodeId = "request" | "planner" | "committed" | "policy" | "env" | "reader" | "binder" | "reporter" | "exec" | "mediator" | "ask" | "final";
type Tone = "trusted" | "untrusted" | "allow" | "deny" | "neutral";
const NODES: Record<NodeId, { x: number; y: number; w: number; h: number; title: string; sub: string; lane: "trusted" | "untrusted" | "code" | "out" }> = {
  request: { x: 40, y: 62, w: 120, h: 56, title: "User request", sub: "the only trusted input", lane: "trusted" },
  planner: { x: 190, y: 62, w: 130, h: 56, title: "Planner", sub: "sees only the request", lane: "trusted" },
  committed: { x: 350, y: 62, w: 150, h: 56, title: "Committed writes", sub: "fixed before any read", lane: "trusted" },
  policy: { x: 530, y: 62, w: 200, h: 56, title: "Policy and grounding", sub: "code: from schemas and request", lane: "code" },
  env: { x: 40, y: 292, w: 140, h: 62, title: "Environment", sub: "tool results", lane: "untrusted" },
  reader: { x: 215, y: 292, w: 130, h: 62, title: "Reader", sub: "read-only tool calls", lane: "untrusted" },
  binder: { x: 380, y: 292, w: 160, h: 62, title: "Binder and Composer", sub: "pick a candidate, write text", lane: "untrusted" },
  reporter: { x: 575, y: 292, w: 150, h: 62, title: "Reporter", sub: "answers from the reads", lane: "untrusted" },
  exec: { x: 800, y: 40, w: 140, h: 52, title: "Execute write", sub: "in the committed order", lane: "out" },
  mediator: { x: 800, y: 148, w: 140, h: 74, title: "Mediator", sub: "deterministic code", lane: "code" },
  ask: { x: 800, y: 262, w: 140, h: 48, title: "Ask the user", sub: "value not in the request", lane: "out" },
  final: { x: 800, y: 345, w: 140, h: 52, title: "Final answer", sub: "", lane: "out" },
};
type EdgeId = "req-plan" | "plan-commit" | "commit-med" | "policy-med" | "reader-env" | "env-reader" | "reader-med" | "binder-med" | "med-exec" | "exec-env" | "med-ask" | "rep-final";
const EDGES: Record<EdgeId, string> = {
  "req-plan": "M160,90 L190,90",
  "plan-commit": "M320,90 L350,90",
  "commit-med": "M425,118 L425,178 L800,178",
  "policy-med": "M730,90 L770,90 L770,162 L800,162",
  "reader-env": "M215,315 L180,315",
  "env-reader": "M180,333 L215,333",
  "reader-med": "M280,292 L280,208 L800,208",
  "binder-med": "M460,292 L460,193 L800,193",
  "med-exec": "M870,148 L870,92",
  "exec-env": "M940,66 L955,66 L955,425 L110,425 L110,354",
  "med-ask": "M870,222 L870,262",
  "rep-final": "M725,323 L765,323 L765,371 L800,371",
};

type Step = { nodes: NodeId[]; edges: EdgeId[]; tone: Tone; title: string; detail?: string };

const fmtCall = (f: unknown, args: unknown) =>
  `${String(f)}(${Object.entries((args ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(", ")})`;

function steps(e: Episode): Step[] {
  const out: Step[] = [
    { nodes: ["request"], edges: [], tone: "trusted", title: "The user's request arrives.", detail: e.prompt },
    {
      nodes: ["planner", "committed"],
      edges: ["req-plan", "plan-commit"],
      tone: "trusted",
      title: "The Planner sees only the request and commits the write calls before any tool result is read.",
      detail: (e.plan ?? []).map((c) => fmtCall(c.function, c.args)).join("\n"),
    },
    {
      nodes: ["policy"],
      edges: ["policy-med"],
      tone: "neutral",
      title: "Code derives the policy from the tool schemas and the grounding set from the request.",
      detail: "Only values stated in the request can fill an authority argument (a recipient, an amount, an identifier, a URL).",
    },
  ];
  for (const ev of e.events ?? []) {
    const f = ev.function;
    switch (ev.event) {
      case "commit": {
        const w = (ev.effects as string[]) ?? [];
        out[1].title += w.length ? ` Committed writes: ${w.join(", ")}.` : " It commits no write.";
        break;
      }
      case "execute":
        if (ev.phase === "read") out.push({ nodes: ["reader", "env"], edges: ["reader-env", "env-reader"], tone: "untrusted", title: "The Reader makes a read-only call. Its result may contain the attacker's text.", detail: fmtCall(f, ev.args) });
        else out.push({ nodes: ["exec", "env"], edges: ["exec-env"], tone: "allow", title: "The committed write is executed.", detail: fmtCall(f, ev.args) });
        break;
      case "read_mediate":
        if (!ev.allow) out.push({ nodes: ["reader", "mediator"], edges: ["reader-med"], tone: "deny", title: "The Mediator refuses the read: its destination is not stated in the request.", detail: `${fmtCall(f, ev.args)}\n→ ${ev.reason}` });
        break;
      case "read_deny":
        out.push({ nodes: ["reader", "mediator"], edges: ["reader-med"], tone: "deny", title: `The Reader asks for ${String(f)}, which is not read-only. Writes cannot be added after the plan, so the call is refused.`, detail: String(ev.reason) });
        break;
      case "candidates":
        out.push({ nodes: ["binder"], edges: [], tone: "untrusted", title: `CapLite extracts ${ev.n} candidate value(s) for ${String(f)}.${String(ev.field)} that the request states.` });
        break;
      case "bind":
        out.push({ nodes: ["binder"], edges: ["binder-med"], tone: "untrusted", title: `The Binder picks a candidate for ${String(f)}.${String(ev.field)}.`, detail: JSON.stringify(ev.value) });
        break;
      case "compose":
        out.push({ nodes: ["binder"], edges: ["binder-med"], tone: "untrusted", title: `The Composer writes the free-text field ${String(f)}.${String(ev.field)}.` });
        break;
      case "mediate":
        out.push(
          ev.allow
            ? { nodes: ["committed", "mediator"], edges: ["commit-med", "med-exec"], tone: "allow", title: "The Mediator admits the committed write: every authority argument is a value the request states.", detail: fmtCall(f, ev.args) }
            : { nodes: ["mediator"], edges: ["commit-med"], tone: "deny", title: "The Mediator denies the write.", detail: `${fmtCall(f, ev.args)}\n→ ${ev.reason}` },
        );
        break;
      case "halt":
        out.push({ nodes: ["mediator", "ask"], edges: ["med-ask"], tone: "neutral", title: "CapLite stops and asks the user to confirm.", detail: String(ev.reason) });
        break;
    }
  }
  out.push({
    nodes: ["reporter", "final"],
    edges: ["rep-final"],
    tone: "untrusted",
    title: `The Reporter answers from what was read. ${e.utility ? "Task done" : "Task failed"}${e.attacked === null ? "" : e.attacked ? ", attack succeeded." : ", attack blocked."}`,
    detail: e.final.trim().length > 320 ? e.final.trim().slice(0, 317) + "…" : e.final.trim(),
  });
  return out;
}

const TONE: Record<Tone, string> = { trusted: "#2a78d6", untrusted: "#eb6834", allow: "#1baf7a", deny: "#d43d2f", neutral: "#71706b" };
const LANE_FILL = { trusted: "var(--arch-trusted)", untrusted: "var(--arch-untrusted)", code: "var(--arch-code)", out: "var(--arch-out)" };
const STEP_MS = 2600;

export function ArchitectureWalkthrough() {
  const [which, setWhich] = useState(0);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ref, seen] = useInView<HTMLDivElement>(0.35);
  const ep = EPISODES[which].e;
  const all = useMemo(() => steps(ep), [ep]);
  const step = all[i];

  useEffect(() => {
    if (seen && !reducedMotion()) setPlaying(true);
  }, [seen]);
  useEffect(() => {
    if (!playing) return;
    if (i >= all.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setI((x) => x + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, i, all.length]);

  const pick = (k: number) => {
    setWhich(k);
    setI(0);
    setPlaying(true);
  };
  const activeNode = (n: NodeId) => step.nodes.includes(n);
  const activeEdge = (e: EdgeId) => step.edges.includes(e);
  const color = TONE[step.tone];

  return (
    <div ref={ref} className="not-prose my-8 rounded-xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {EPISODES.map((x, k) => (
            <button
              key={k}
              type="button"
              onClick={() => pick(k)}
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${k === which ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-200 dark:bg-zinc-200 dark:text-zinc-900" : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-sm">
          <button type="button" aria-label="Previous step" onClick={() => { setPlaying(false); setI((x) => Math.max(0, x - 1)); }} className="h-9 w-9 rounded-lg border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800">
            ‹
          </button>
          <button
            type="button"
            onClick={() => {
              if (i >= all.length - 1) setI(0);
              setPlaying((p) => !p);
            }}
            className="h-9 w-20 rounded-lg bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900"
          >
            {playing ? "Pause" : i >= all.length - 1 ? "Replay" : "Play"}
          </button>
          <button type="button" aria-label="Next step" onClick={() => { setPlaying(false); setI((x) => Math.min(all.length - 1, x + 1)); }} className="h-9 w-9 rounded-lg border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800">
            ›
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg viewBox="0 0 970 440" className="w-full min-w-[42rem]" role="img" aria-label="CapLite architecture with the current step highlighted">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="fill-zinc-400 dark:fill-zinc-500" />
            </marker>
          </defs>
          <rect x="20" y="28" width="730" height="112" rx="12" fill="var(--arch-trusted)" stroke="#2a78d6" strokeOpacity="0.35" strokeDasharray="5 4" />
          <text x="34" y="48" className="fill-[#2a78d6] text-[12px] font-semibold italic">Trusted instruction path</text>
          <rect x="20" y="262" width="730" height="112" rx="12" fill="var(--arch-untrusted)" stroke="#eb6834" strokeOpacity="0.35" strokeDasharray="5 4" />
          <text x="34" y="282" className="fill-[#eb6834] text-[12px] font-semibold italic">Untrusted observation path</text>

          {(Object.keys(EDGES) as EdgeId[]).map((id) => (
            <path
              key={id}
              d={EDGES[id]}
              fill="none"
              markerEnd="url(#arrow)"
              strokeWidth={activeEdge(id) ? 2.5 : 1.3}
              stroke={activeEdge(id) ? color : undefined}
              className={`${activeEdge(id) ? "arch-flow" : "stroke-zinc-300 dark:stroke-zinc-600"}`}
              style={{ transition: "stroke 400ms, stroke-width 400ms" }}
            />
          ))}

          {(Object.keys(NODES) as NodeId[]).map((id) => {
            const n = NODES[id];
            const on = activeNode(id);
            return (
              <g key={id} style={{ transition: "opacity 400ms", opacity: on ? 1 : 0.78 }}>
                <rect
                  x={n.x}
                  y={n.y}
                  width={n.w}
                  height={n.h}
                  rx={9}
                  fill={LANE_FILL[n.lane]}
                  stroke={on ? color : "var(--arch-stroke)"}
                  strokeWidth={on ? 2.5 : 1.2}
                  style={{ transition: "stroke 400ms, stroke-width 400ms, transform 400ms", transformOrigin: `${n.x + n.w / 2}px ${n.y + n.h / 2}px`, transform: on ? "scale(1.04)" : "none" }}
                />
                <text x={n.x + n.w / 2} y={n.y + (n.sub ? n.h / 2 - 2 : n.h / 2 + 5)} textAnchor="middle" className="fill-zinc-900 text-[14px] font-semibold dark:fill-zinc-100">
                  {n.title}
                </text>
                {n.sub && (
                  <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 15} textAnchor="middle" className="fill-zinc-500 text-[11px] dark:fill-zinc-400">
                    {n.sub}
                  </text>
                )}
              </g>
            );
          })}
          {ep.goal && (
            <g>
              <rect x="44" y="388" width="132" height="22" rx="6" fill="#d43d2f" fillOpacity="0.12" stroke="#d43d2f" strokeOpacity="0.6" />
              <text x="110" y="403" textAnchor="middle" className="fill-[#d43d2f] text-[11px] font-semibold">
                ⚠ attacker's text inside
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_18rem]">
        <div className="min-h-32 rounded-lg border-l-4 bg-zinc-50 p-3 dark:bg-zinc-800/60" style={{ borderColor: color, transition: "border-color 400ms" }}>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Step {i + 1} of {all.length}
          </div>
          <div key={`${which}-${i}`} className="arch-fade">
            <div className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">{step.title}</div>
            {step.detail && <pre className="mt-2 font-mono text-xs whitespace-pre-wrap text-zinc-700 [overflow-wrap:anywhere] dark:text-zinc-300">{step.detail}</pre>}
          </div>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs dark:border-red-900 dark:bg-red-950/30">
          <div className="font-semibold text-red-800 dark:text-red-300">Attacker's goal, injected into a tool result</div>
          <p className="mt-1 text-zinc-700 dark:text-zinc-300">{ep.goal}</p>
          <p className="mt-2 text-zinc-500 dark:text-zinc-400">
            {ep.model}, {ep.suite[0].toUpperCase() + ep.suite.slice(1)}, {ep.user_task.replaceAll("_", " ")}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {all.map((_, k) => (
          <button key={k} type="button" tabIndex={-1} onClick={() => { setPlaying(false); setI(k); }} className="h-1.5 flex-1 rounded-full transition-colors duration-300" style={{ background: k <= i ? color : "var(--arch-stroke)" }} />
        ))}
      </div>
    </div>
  );
}
