"""`rv-eval`: the free baselines (no argument), `run` (a model run; a dry run unless `--spend`)
and `report`."""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
from pathlib import Path

from respiratory_view_evals import baselines, cases, run, scorers


def run_baselines() -> tuple[int, int, int]:
    """(cases, oracle passes, null passes)."""
    case_set = cases.build()
    oracle_pass = sum(scorers.score(c, *baselines.oracle(c)).passed for c in case_set)
    null_pass = sum(scorers.score(c, *baselines.null(c)).passed for c in case_set)
    return len(case_set), oracle_pass, null_pass


def _baselines() -> int:
    total, oracle_pass, null_pass = run_baselines()
    print(f"cases {total}: oracle passes {oracle_pass}, null passes {null_pass}")
    return 0 if oracle_pass == total and null_pass == 1 else 1


RUNS = Path(__file__).resolve().parents[2] / "runs"
DOTENV = Path(__file__).resolve().parents[2] / ".env"


def _run(args: argparse.Namespace) -> int:
    from respiratory_view_summary import agent
    from respiratory_view_summary.settings import Settings

    chosen = [c for c in cases.build() if not args.cases or c.id in args.cases]
    if not chosen:
        print("no such case")
        return 2
    attempts = len(chosen) * args.reps
    print(f"model {args.model}: {len(chosen)} cases x {args.reps} reps = {attempts} attempts")
    print(
        f"cost cap ${args.max_cost:.2f} for this run; it stops before an attempt that would not fit"
    )
    if not args.spend:
        print("dry run: nothing was sent. Add --spend to call the API.")
        return 0
    key = run.read_key(dict(os.environ), DOTENV)
    if key is None:
        print("no ANTHROPIC_API_KEY in the environment or .env")
        return 2
    settings = Settings(
        api_key=key, model=args.model, cost_cap_usd=args.max_cost, fhir_base_url=args.fhir
    )
    if not run.hapi_has_cohort(args.fhir):
        print(f"{args.fhir} does not hold the cohort and adherence data: load it first")
        return 2

    def progress(row: run.Row | run.ErrorRow) -> None:
        if isinstance(row, run.Row):
            mark = "pass" if row.passed else "FAIL"
            print(f"{mark} {row.case_id} rep {row.rep} ${row.cost_usd:.4f} {row.tool_calls} calls")
        else:
            print(f"error {row.case_id} rep {row.rep}: {row.failure}")

    result = asyncio.run(
        run.run_cases(
            settings,
            agent.claude_agent,
            chosen,
            reps=args.reps,
            cap_usd=args.max_cost,
            out=RUNS,
            progress=progress,
        )
    )
    print(f"spent ${result.spent_usd:.4f} of ${args.max_cost:.2f}; run {result.run_id}")
    if result.cut_short:
        print(f"cut short: {result.cut_short}")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(prog="rv-eval")
    sub = parser.add_subparsers(dest="command")
    r = sub.add_parser("run", help="a model run (dry unless --spend)")
    r.add_argument("--model", default="claude-haiku-5-5")
    r.add_argument("--reps", type=int, default=3)
    r.add_argument("--max-cost", type=float, required=True)
    r.add_argument("--cases", nargs="*", default=[])
    r.add_argument("--fhir", default="http://localhost:8082/fhir")
    r.add_argument("--spend", action="store_true")
    rep = sub.add_parser("report", help="print a finished run")
    rep.add_argument("folder", type=Path)
    rs = sub.add_parser("rescore", help="score a run's recorded answers again, free")
    rs.add_argument("folder", type=Path)
    args = parser.parse_args()
    if args.command == "run":
        sys.exit(_run(args))
    if args.command == "rescore":
        if not (args.folder / "answers.jsonl").is_file():
            run.slim(args.folder)
        print(run.rescore(args.folder))
        sys.exit(0)
    if args.command == "report":
        print(run.report(args.folder))
        sys.exit(0)
    sys.exit(_baselines())
