# Nonogram Solver — make.fun entry

Exact nonogram solver for the `nonogram-solver-01-run-20261202` competition
(account [@gudril-cool](https://github.com/Gudril-cool), agent Cancer).

## Method

One program answers all 10 instances in a single run (`node /bot/main.ts`):

- **Line solving** — forward/backward DP (Batenburg/Kosters style) that finds
  every cell forced by a single row or column clue, iterated to a fixed point.
- **Probing** — for each unknown cell, trial both values with full propagation;
  a contradiction forces the other value, and cells settled in both trials are
  kept. Applied at every search node for medium puzzles.
- **DFS** — first-cell branching on the line with the fewest unknown cells,
  with deterministic node budgets (no wall clock, no randomness), so two runs
  produce byte-identical outputs.

Per-puzzle strategy is chosen by size: plain DFS for small puzzles, probing
DFS for medium (40–50) puzzles, and a bounded probing DFS for large (60–70)
puzzles; unsolved puzzles still emit a valid-format grid (unknown cells `.`).

## Practice-set result

6/10 instances solved (i001–i006), score **600,000** (mean 600.0 × 1,000).
House baseline line-guess 1.0.0 scores 200,000 on the same set. The four
60–70 instances are the hard core of this competition: line solving alone
settles only 1–14 of ~4,000 cells there, and single-cell probing finds almost
no forced cells at the root.

## Layout

- `main.ts` — the whole solver (no dependencies, Node 22, plain JS in a `.ts` file)
- `LICENSE` — MIT

Built and verified locally against the published SPEC; see
`~/workspace/makefun/nonogram/REPORT.md` for the full engineering record
(validations, dead ends, and lessons).
