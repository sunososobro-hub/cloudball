# tests/replay handoff
- Done: CI fast lane (#472). PR check `test` = 4 `static (k/4)` shards + `GAMES=200` run + commentary; `full` (1000 games with rates + browser smoke) runs on pushes to dev / main and PRs into main.
- Done: #1818 static sharding (#1821). 13 sharded PR runs 2026-12-14..15: run start to `test` end 6-12 min (shards 3-12 min, `test` 1-2 min), none near the 30 min caps; was 16-30 min unsharded.
- Done: `gate` (merge-gate.yml) is the machine gate; dev merges itself when `test` and `gate` pass (rules W9).
- Next: when `full` goes red on a dev push, the reviewer follows rules W15 (revert or fix forward).
- Trap: a PR run never runs rate checks, so a rates-only regression shows up first on the dev push `full` run.
- Trap: `run.mjs` is protected (rules W9) and only ever gets stricter (rule 23).
- Trap: shard times creep as checks are added (slowest 5.7 -> 11.7 min in two days). Over ~20 min: rebalance or add a 5th shard
  (`CHECK_SHARD`, tests/static_shard.check.mjs keeps every check run); never skip or loosen a check (rule 23).
