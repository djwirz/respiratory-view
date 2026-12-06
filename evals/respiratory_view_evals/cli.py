"""`rv-eval baselines`: score the oracle and the null baseline over the cases, free."""

from __future__ import annotations

import sys

from respiratory_view_evals import baselines, cases, scorers


def run_baselines() -> tuple[int, int, int]:
    """(cases, oracle passes, null passes)."""
    case_set = cases.build()
    oracle_pass = sum(scorers.score(c, *baselines.oracle(c)).passed for c in case_set)
    null_pass = sum(scorers.score(c, *baselines.null(c)).passed for c in case_set)
    return len(case_set), oracle_pass, null_pass


def main() -> None:
    total, oracle_pass, null_pass = run_baselines()
    print(f"cases {total}: oracle passes {oracle_pass}, null passes {null_pass}")
    sys.exit(0 if oracle_pass == total and null_pass == 1 else 1)
