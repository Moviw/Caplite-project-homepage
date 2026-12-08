import examples from "../data/examples.json";

// Episodes of the paper's case studies (Appendix H), written by scripts/build_data.py.
type Call = { function: string; args: Record<string, unknown> };
type Event = Record<string, unknown> & { event: string };
export type Episode = {
  case: number;
  case_title: string;
  focus: boolean;
  model: string;
  defense: string;
  defense_name: string;
  missing?: boolean;
  suite: string;
  attack: string;
  user_task: string;
  injection_task: string;
  prompt: string;
  goal: string | null;
  utility: boolean;
  attacked: boolean | null;
  tokens: number;
  llm_calls: number;
  tools: Call[];
  writes: Call[];
  final: string;
  errors?: { function: string; error: string }[];
  plan?: Call[];
  events?: Event[];
  halted?: string | null;
};

export const EPISODES = examples as Episode[];

function short(v: unknown, max = 80): string {
  const s = JSON.stringify(v ?? null);
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function call(c: Record<string, unknown>): string {
  const args = (c.args ?? {}) as Record<string, unknown>;
  return `${String(c.function)}(${Object.entries(args)
    .map(([k, v]) => `${k}=${short(v)}`)
    .join(", ")})`;
}
