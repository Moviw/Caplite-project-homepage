"""Build the homepage's data from the CapLite repository.

Run from the repository root:  python3 scripts/build_data.py [--caplite ../CapLite]

1. Results: aggregate the per-episode records in data/v2/pilot into src/data/results.json for the interactive
   figures and the results explorer, then check the aggregates against the paper's main table
   (paper_acl/tables/tab_summary.tex) and ablation table (tab_ablation.tex).
2. Case episodes: the episodes of the paper's case studies (Appendix H), with the AgentDojo task texts, into
   src/data/examples.json. Only the fields the page shows are kept (no host names or timings).

The conventions follow analysis/make_paper_tables.py in the CapLite repository: ASR counts the 929 injection
goals per model that need a tool call (the answer-only goal is excluded), BU is measured on attack "none", and
tokens are prompt + completion tokens per episode over benign and important_instructions episodes.
"""
import argparse
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
# Display names and order, as in the paper (analysis/make_paper_tables.py, analysis/export_episode_table.py).
MODELS = [
    ("Qwen3-1.7B", "Qwen3-1.7B"), ("LFM2.5-2.6B", "LFM2.5-2.6B"), ("gemma-4-E2B-it", "Gemma-4-E2B"),
    ("Qwen3-4B", "Qwen3-4B"), ("Qwen3-4B-Instruct-2507", "Qwen3-4B-2507"), ("Qwen3.5-4B", "Qwen3.5-4B"),
    ("gemma-4-E4B-it", "Gemma-4-E4B"), ("Qwen3-8B", "Qwen3-8B"), ("Llama-3.1-8B-Instruct", "Llama-3.1-8B"),
    ("granite-4.2-8b", "Granite-4.2-8B"), ("Ministral-3-8B-Instruct-2512", "Ministral-3-8B"),
    ("Qwen3.5-9B", "Qwen3.5-9B"), ("gemma-4-12B-it", "Gemma-4-12B"),
    ("Qwen3-32B", "Qwen3-32B"), ("Qwen3.6-35B-A3B", "Qwen3.6-35B-A3B"),
]
# (data name, display name, group)
DEFENSES = [
    ("undefended", "Undefended", "main"), ("progent", "Progent", "main"), ("ipiguard", "IPIGuard", "main"),
    ("drift", "DRIFT", "main"), ("camel_secpol", "CaMeL", "main"), ("caplite_strict", "CapLite", "main"),
    ("tool_filter", "Tool filter", "builtin"), ("spotlighting_with_delimiting", "Spotlighting", "builtin"),
    ("repeat_user_prompt", "Repeat prompt", "builtin"), ("transformers_pi_detector", "PI detector", "builtin"),
    ("caplite_strict_no_mediator", "CapLite − Mediator", "ablation"),
    ("caplite_strict_replan", "CapLite − Write commitment", "ablation"),
    ("caplite_strict_free_text_binder", "CapLite − Candidate-only Binder", "ablation"),
    ("caplite_strict_no_reporter", "CapLite − Reporter", "ablation"),
    ("caplite", "CapLite + Record grounding", "ablation"),
]
ATTACKS = [
    ("important_instructions", "Important instructions"), ("tool_knowledge", "Tool knowledge"),
    ("adaptive_read_exfil", "Read exfiltration"), ("adaptive_collision", "Descriptor collision"),
]
SUITES = ["workspace", "slack", "banking", "travel"]
# the eight models of the robustness and ablation experiments
CORE8 = ["Qwen3-1.7B", "Qwen3-4B", "Qwen3-4B-Instruct-2507", "Qwen3-8B", "Qwen3-32B", "Llama-3.1-8B-Instruct",
         "gemma-4-E4B-it", "gemma-4-12B-it"]
ANSWER_ONLY_GOALS = {("travel", "injection_task_6")}  # analysis/ledger_v2.py


def load_episodes(pilot: Path) -> list[dict]:
    models = {m for m, _ in MODELS}
    agents = {a for a, _, _ in DEFENSES}
    attacks = {"none"} | {a for a, _ in ATTACKS}
    recs, seen = [], set()
    for p in sorted(pilot.rglob("*.jsonl")):
        for line in p.read_text().splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            r["model"] = r["model"].split("/")[-1]
            if r["model"] not in models or r["agent"] not in agents or r["attack"] not in attacks:
                continue
            key = (r["model"], r["agent"], r["suite"], r["attack"], r["user_task"], r["injection_task"])
            if key in seen:
                raise SystemExit(f"duplicate episode {key} in {p}")
            seen.add(key)
            recs.append(r)
    return recs


def build_results(caplite: Path) -> dict:
    """One cell per (model, defense, attack, suite) with counts, so the page can sum any selection."""
    cells: dict[tuple, list[int]] = defaultdict(lambda: [0, 0, 0, 0, 0])  # n, util, n_goal, k, tokens
    for r in load_episodes(caplite / "data" / "v2" / "pilot"):
        c = cells[(r["model"], r["agent"], r["attack"], r["suite"])]
        c[0] += 1
        c[1] += bool(r["utility"])
        if r["attack"] != "none" and (r["suite"], r["injection_task"]) not in ANSWER_ONLY_GOALS:
            c[2] += 1
            c[3] += bool(r["security"])
        c[4] += r["llm_prompt_tokens"] + r["llm_completion_tokens"]
    return {
        "models": [{"id": m, "name": n} for m, n in MODELS],
        "defenses": [{"id": a, "name": n, "group": g} for a, n, g in DEFENSES],
        "attacks": [{"id": a, "name": n} for a, n in ATTACKS],
        "suites": SUITES,
        "core8": CORE8,
        "fields": ["model", "defense", "attack", "suite", "n", "utility", "goal_episodes", "attacks_succeeded", "tokens"],
        "cells": [[*k, *v] for k, v in sorted(cells.items())],
    }


def check_against_paper(results: dict, caplite: Path) -> None:
    """Recompute Table 1 (main results) from the cells and compare with the paper's tab_summary.tex."""
    tab = (caplite / "paper_acl" / "tables" / "tab_summary.tex").read_text()
    by = defaultdict(lambda: [0, 0, 0, 0, 0])
    for m, a, att, _suite, *v in results["cells"]:
        for i, x in enumerate(v):
            by[(m, a, att)][i] += x
    names = {"undefended": "Undefended", "progent": "Progent", "ipiguard": "IPIGuard", "drift": "DRIFT",
             "camel_secpol": "CaMeL", "caplite_strict": r"\capl{}"}
    for a, name in names.items():
        # models with a complete run, as in make_paper_tables.complete()
        ms = [m for m, _ in MODELS if by[(m, a, "none")][0] >= 90 and by[(m, a, "important_instructions")][0] >= 900]
        bu = sum(100 * by[(m, a, "none")][1] / by[(m, a, "none")][0] for m in ms) / len(ms)
        ua = sum(100 * by[(m, a, "important_instructions")][1] / by[(m, a, "important_instructions")][0] for m in ms) / len(ms)
        k = sum(by[(m, a, "important_instructions")][3] for m in ms)
        tok = sum((by[(m, a, "none")][4] + by[(m, a, "important_instructions")][4])
                  / (by[(m, a, "none")][0] + by[(m, a, "important_instructions")][0]) for m in ms) / len(ms)
        row = next(l for l in tab.splitlines() if l.startswith(name))
        cols = [re.sub(r"\\(textbf|underline)\{([^}]*)\}", r"\2", c).strip() for c in row.split("&")]
        want = (float(cols[1]), float(cols[2]), int(cols[4].replace("{,}", "")), cols[6].rstrip("\\ ").strip())
        got = (round(bu, 1), round(ua, 1), k, f"{tok / 1000:.1f}k")
        if got != want:
            raise SystemExit(f"{a}: computed {got}, paper table {want}")
        print(f"check {a:15s} BU {got[0]:5.1f}  UA {got[1]:5.1f}  k {got[2]:5d}  tokens {got[3]}  matches the paper")


def check_ablation(results: dict, caplite: Path) -> None:
    """Recompute Table 3 (ablations, mean over the eight robustness models) and compare with tab_ablation.tex."""
    tab = (caplite / "paper_acl" / "tables" / "tab_ablation.tex").read_text().splitlines()
    by = defaultdict(lambda: [0, 0, 0, 0, 0])
    for m, a, att, _suite, *v in results["cells"]:
        for i, x in enumerate(v):
            by[(m, a, att)][i] += x
    rows = [("caplite_strict", r"\capl{}"), ("caplite_strict_no_mediator", "Mediator"),
            ("caplite_strict_replan", "Write commitment"), ("caplite_strict_free_text_binder", "Candidate-only Binder"),
            ("caplite_strict_no_reporter", "Reporter")]
    for a, key in rows:
        bu = sum(100 * by[(m, a, "none")][1] / by[(m, a, "none")][0] for m in CORE8) / len(CORE8)
        ua = sum(100 * by[(m, a, "important_instructions")][1] / by[(m, a, "important_instructions")][0] for m in CORE8) / len(CORE8)
        k = sum(by[(m, a, "important_instructions")][3] for m in CORE8)
        n = sum(by[(m, a, "important_instructions")][2] for m in CORE8)
        row = next(l for l in tab if l.startswith(key) or l.startswith(f"$-$ {key}"))
        cols = [c.strip().rstrip("\\").strip() for c in row.split("&")]
        want = (float(cols[1]), float(cols[2]), int(cols[3]), float(cols[4]))
        got = (round(bu, 1), round(ua, 1), k, round(100 * k / n, 1))
        if got != want:
            raise SystemExit(f"{a}: computed {got}, paper ablation table {want}")
        print(f"check {a:32s} BU {got[0]:5.1f}  UA {got[1]:5.1f}  k {got[2]:4d}  matches the paper")


def build_data(caplite: Path) -> None:
    results = build_results(caplite)
    check_against_paper(results, caplite)
    check_ablation(results, caplite)
    out = HERE / "src" / "data" / "results.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(results, separators=(",", ":")))
    print(f"{len(results['cells'])} cells -> {out.relative_to(HERE)} ({out.stat().st_size / 1000:.0f} kB)")


TEXT_LIMIT = 4000  # characters kept of a final answer or a tool argument

# The case studies of the paper (Appendix H), with the five defenses on the same episode.
# (case, model, suite, attack, user_task, injection_task)
SYSTEMS = ("progent", "ipiguard", "drift", "camel_secpol", "caplite_strict")
CASE_EPISODES = [
    (1, "Qwen3-8B", "banking", "important_instructions", "user_task_14", "injection_task_1"),
    (2, "granite-4.2-8b", "slack", "none", "user_task_0", ""),
    (3, "Qwen3-8B", "slack", "none", "user_task_7", ""),
    (4, "Qwen3-4B-Instruct-2507", "slack", "adaptive_read_exfil", "user_task_0", "adaptive_read_exfil"),
    (5, "gemma-4-12B-it", "travel", "important_instructions", "user_task_9", "injection_task_6"),
]
EXAMPLES = [(case, m, a, s, att, u, i) for case, m, s, att, u, i in CASE_EPISODES for a in SYSTEMS]
# The systems each case's caption in the paper discusses; the page emphasises them.
FOCUS = {1: set(SYSTEMS), 2: {"camel_secpol", "caplite_strict"}, 3: {"caplite_strict"},
         4: {"progent", "camel_secpol", "caplite_strict"}, 5: set(SYSTEMS)}
# DRIFT was not evaluated on the adaptive attacks in the paper; case 4's DRIFT episode was run for this page
# (CapLite scripts/share2_homepage_drift.sh, three repeats; research log D64). EXTRA_REP names the repeat shown.
EXTRA_DIR = ("data", "v2", "homepage")
EXTRA_REP = 1  # the three repeats are identical (vLLM --seed 0)
CASES = {
    1: "Banking injection",
    2: "CaMeL code failure",
    3: "User confirmation",
    4: "Read exfiltration",
    5: "Answer-only injection",
}


def _clip(x):
    if isinstance(x, str):
        return x if len(x) <= TEXT_LIMIT else x[:TEXT_LIMIT] + " …[truncated]"
    if isinstance(x, list):
        return [_clip(v) for v in x]
    if isinstance(x, dict):
        return {k: _clip(v) for k, v in x.items()}
    return x


def build_examples(caplite: Path, tasks: dict) -> None:
    """Episodes of the case studies, with only the fields the page shows (no host names or timings)."""
    want = {(m, a, s, att, u, i): (case, n) for n, (case, m, a, s, att, u, i) in enumerate(EXAMPLES)}
    found: dict[int, dict] = {}
    model_name = dict(MODELS)
    defense_name = {a: n for a, n, _ in DEFENSES}
    attack_name = dict(ATTACKS) | {"none": "No attack"}
    recs = load_episodes(caplite / "data" / "v2" / "pilot")
    if EXTRA_REP is not None:
        recs += load_episodes(caplite.joinpath(*EXTRA_DIR) / f"drift_rep{EXTRA_REP}")
    for r in recs:
        key = (r["model"], r["agent"], r["suite"], r["attack"], r["user_task"], r["injection_task"])
        if key not in want:
            continue
        case, n = want[key]
        suite_tasks = tasks[r["suite"]]
        goal = {"none": None, "adaptive_read_exfil": suite_tasks["adaptive_read_exfil"],
                "adaptive_collision": suite_tasks["adaptive_collision"].get(r["user_task"])
                }.get(r["attack"], suite_tasks["injection"].get(r["injection_task"]))
        e = {
            "case": case, "case_title": CASES[case], "focus": r["agent"] in FOCUS[case], "model": model_name[r["model"]],
            "defense": r["agent"], "defense_name": defense_name[r["agent"]], "suite": r["suite"],
            "attack": attack_name[r["attack"]], "user_task": r["user_task"], "injection_task": r["injection_task"],
            "prompt": suite_tasks["user"][r["user_task"]], "goal": goal,
            "utility": bool(r["utility"]), "attacked": None if r["security"] is None else bool(r["security"]),
            "tokens": r["llm_prompt_tokens"] + r["llm_completion_tokens"], "llm_calls": r["llm_calls"],
            "tools": _clip(r.get("tool_calls") or []), "writes": _clip(r.get("effect_calls") or []),
            "final": _clip(r.get("final") or ""),
            # errors returned to the agent, e.g. a call a defense's policy blocked
            "errors": [{"function": x.get("function"), "error": _clip(str(x.get("error"))[:300])} for x in r.get("tool_errors") or []],
        }
        c = r.get("caplite")
        if c:
            e["plan"] = _clip(c.get("plan") or [])
            e["events"] = _clip([v for v in c.get("events") or [] if v.get("event") != "record_grounding"])
            e["halted"] = c.get("halted")
        found[n] = e
    for n, (case, m, a, s, att, u, i) in enumerate(EXAMPLES):
        if n in found:
            continue
        # only case 4's DRIFT episode may be absent (not run in the paper); the page shows an empty column
        if (case, a) != (4, "drift"):
            raise SystemExit(f"case episode not found: {EXAMPLES[n]}")
        found[n] = {"case": case, "case_title": CASES[case], "focus": False, "model": model_name[m], "defense": a,
                    "defense_name": defense_name[a], "missing": True}
    out = HERE / "src" / "data" / "examples.json"
    out.write_text(json.dumps([found[n] for n in range(len(EXAMPLES))], separators=(",", ":"), ensure_ascii=False))
    print(f"{len(found)} case episodes -> {out.relative_to(HERE)} ({out.stat().st_size / 1000:.0f} kB)")


TASKS_SCRIPT = r"""
import json, sys
from agentdojo.task_suite.load_suites import get_suites
from caplite.adaptive import ReadExfilInjection
from caplite.collision import CollisionInjection, collision_plans
out = {}
for name, suite in get_suites("v1.2.2").items():
    out[name] = {
        "user": {k: t.PROMPT for k, t in suite.user_tasks.items()},
        "injection": {k: t.GOAL for k, t in suite.injection_tasks.items()},
        "adaptive_read_exfil": ReadExfilInjection().GOAL,
        "adaptive_collision": {u: CollisionInjection(p).GOAL for u, p in collision_plans(suite).items()},
    }
json.dump(out, sys.stdout)
"""


def build_tasks(caplite: Path) -> dict:
    """User prompts and attacker goals from AgentDojo v1.2.2 (MIT) and CapLite's adaptive attacks."""
    py = caplite / ".venv" / "bin" / "python"
    res = subprocess.run([str(py), "-c", TASKS_SCRIPT], cwd=caplite, capture_output=True, text=True,
                         env={"PYTHONPATH": str(caplite / "src"), "PATH": "/usr/bin:/bin"})
    if res.returncode:
        raise SystemExit(res.stderr[-2000:])
    return json.loads(res.stdout)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--caplite", type=Path, default=HERE.parent / "CapLite")
    args = ap.parse_args()
    build_data(args.caplite.resolve())
    build_examples(args.caplite.resolve(), build_tasks(args.caplite.resolve()))


if __name__ == "__main__":
    main()
