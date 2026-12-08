# Worker routine: slots A, B (Sonnet) and C (Opus)

Read after `common.md`. One worker kind for every area: render, ui, engine, league, commentary, assets, tests.

## Pick
- Level and focus: `gh api repos/$R/issues/275 --jq .body | head -2` (rules W1). Level 0 -> end.
  Level 1: every slot works, but only `P0` / `P1` items are candidates (slot C includes `model:opus` ones).
- Candidates: `gh api -X GET search/issues -f q="repo:$R is:issue is:open author:sunososobro-hub label:status:todo -label:needs-owner -label:needs-opus -label:status:frozen -label:status:blocked" -f per_page=100`.
  Sonnet slots drop `model:opus` items; slot C takes `model:opus` first, then the rest. Order per rules W3 (P, focus, number).
- Skip an item with an open PR whose body says `Closes/Refs #N`, unless its last comment is a `requeue:` (fix round, below).
- How many: 1 (level 3: up to 3, one after another). Nothing left -> `搞定`, post nothing.

## Claim
- Clone / fetch and set the identity (common.md). `git fetch origin dev && D=$(git rev-parse origin/dev)`.
- `B=fix/N`. If a `fix/N*` branch exists with no open PR (closed PR or orphan), `B` = the next free `fix/N-rK` (K 2..5)
  and the base is that old branch's tip, not `$D` (go on from its work). `bash scripts/claim_branch.sh $B <base> N <session>`;
  exit 1 -> next item; exit 3 -> `卡住`. Then remove `status:todo`, add `status:doing`, comment `doing (<slot>)`.
- Fix round on an open PR: `git fetch origin pull/<PR>/head`, claim `claim/N-<head sha7>` on that head, check out
  the PR branch (not the claim branch), fix what the newest `requeue:` / `Opus review: CHANGES` names, push to the PR branch.

## Work
1. `git checkout -B $B origin/$B`. Read the issue and ALL comments; later owner comments win, "don't" wins.
   Read the `HANDOFF.md` of the folders you touch.
2. Find the cause by reading code, fix it, add or extend a check under `tests/` when the change has behaviour a check
   can see. A check runs the code; grepping source is not a check. Changed constants need their data source in the PR.
3. Budget: at 25 minutes, or when it clearly will not fit, stop adding. Make what you have pass and ship it as a part
   (`Refs #N`, first PR line `半張：做完 …／還沒做 …`, the rest as one comment on the issue).
4. Just before the last check run: `git fetch origin dev && git merge --no-edit origin/dev`, resolve conflicts keeping
   both sides (rules W6). Then the three checks (common.md); all must pass.
5. Hard stops (rules W12) -> `needs-owner` + one-line question with your recommendation, `status:blocked`, no PR.
   Cannot proceed without data, a real device or an owner action: no PR, release the claim to `status:blocked` (never back to
   `status:todo`), one comment `blocked: <what is missing, who provides it>`. Only the owner or product window unblocks.

## Open the PR
- `git push origin HEAD:refs/heads/$B`; PR base `dev`, head `$B`, title `fix #N: …`.
  A part (`Refs #N`): PR title and every commit message say `#N part K: …`, never `fix #N` / `closes #N` / `resolves #N`
  (GitHub closes the issue on merge); K = 1 + earlier merged parts of #N.
- Body: 1-3 lines of what changed; `run.mjs` numbers; for picture changes the URL to open (`?prop=…`, `?q=max`);
  anything the owner must look at, in plain Traditional Chinese at the top; `Closes #N` or `Refs #N`;
  last line `cb-usage: window=<worker A|B|C> model=<sonnet|opus> minutes=<claim to PR>`.
- Auto-merge (rules W9): PR files touch no protected path, or only `engine/` -> turn auto-merge on (common.md) right
  after opening; it merges itself when the checks `test` and `gate` pass. A PR touching `.agent/`, `.github/` or
  `tests/replay/run.mjs` never gets it from the worker: the reviewer turns it on with its PASS. (Trap: comment-triggered
  `merge-gate` runs use the copy on `main`, which until the next release passes every protected path pre-season.)
- Issue: `status:doing` -> `status:review`; a part (`Refs #N`) -> `status:todo` (W3 skips it while its PR is open). Open the rest that can run in parallel as own `status:todo` tickets (`Refs #N`, one part each, owner decisions copied in); dependent ones `status:blocked`, and the part they wait for unblocks them when it merges. End the run (never wait for CI or the merge). Fix round: PR comment
  whose last line is the `cb-usage:` line, issue back to `status:review`.

## Side findings (max 2 per run, search duplicates first)
- Title `[bug]` / `[feat]` / `[test]` + a short English line; body `Found while fixing #N.`, `Goal:`, `Acceptance:`,
  `Verify:`; labels one `area:*`, `P2` or `P3`, and `status:todo` only for a bug with evidence. Ideas get no status.
