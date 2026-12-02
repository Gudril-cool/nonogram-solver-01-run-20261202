// Nonogram solver — entry for make.fun competition nonogram-solver-01-run-20261202.
// Exact solver: forward/backward DP line solving (Batenburg/Kosters style) + probing
// + DFS with first-cell branching. Own implementation, written from the published SPEC.
// Deterministic: fixed node budgets only; no wall clock, no randomness.
// Usage (harness): node /bot/main.ts   (env MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return { width, height, rows: lines.slice(1, 1 + height).map(clue), cols: lines.slice(1 + height, 1 + height + width).map(clue) };
}
function clueOfLine(cells) {
  const out = []; let run = 0;
  for (const c of cells) { if (c === 1) run++; else if (run > 0) { out.push(run); run = 0; } }
  if (run > 0) out.push(run);
  return out;
}
function verifyGrid(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) if (!same(clueOfLine(grid.slice(y * W, (y + 1) * W)), puzzle.rows[y])) return false;
  for (let x = 0; x < W; x++) if (!same(clueOfLine(Array.from({ length: H }, (_, y) => grid[y * W + x])), puzzle.cols[x])) return false;
  return true;
}

// ---- line solver with reused scratch ----
const MAXL = 80, MAXK = 40;
const fwd = new Uint8Array((MAXK + 1) * (MAXL + 1));
const bwd = new Uint8Array((MAXK + 1) * (MAXL + 2));
const canEmpty = new Uint8Array(MAXL);
const fillMark = new Int32Array(MAXL + 1);
const emptyBefore = new Int32Array(MAXL + 1);
const filledBefore = new Int32Array(MAXL + 1);

function solveLine(line, L, clue, out) {
  const k = clue.length;
  const W = L + 1;
  emptyBefore[0] = 0; filledBefore[0] = 0;
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === 2 ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === 1 ? 1 : 0);
  }
  const noEmpty = (a, b) => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a, b) => filledBefore[b] - filledBefore[a] === 0;
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W;
    fwd[base] = 0; // fwd[j][0]: no blocks fit in zero cells
    for (let i = 1; i <= L; i++) {
      let ok = fwd[base + i - 1] === 1 && line[i - 1] !== 1;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== 1 && fwd[(j - 1) * W + s - 1] === 1;
      }
      fwd[base + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W + L] !== 1) return false;
  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    bwd[base + L] = 0; // bwd[j][L]: blocks remain but no cells left
    bwd[base + L + 1] = 0;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== 1 && bwd[base + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== 1 && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[base + i] = ok ? 1 : 0;
    }
  }
  for (let c = 0; c < L; c++) canEmpty[c] = 0;
  for (let c = 0; c < L; c++) {
    if (line[c] === 1) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W + c] === 1 && bwd[j * W2 + c + 1] === 1) { canEmpty[c] = 1; break; }
    }
  }
  for (let c = 0; c <= L; c++) fillMark[c] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== 1 && fwd[j * W + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== 1 && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++; fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? 0 : f ? 1 : 2;
  }
  return true;
}

function lineSolveAll(width, height, rows, cols, grid, dirtyRows = null, dirtyCols = null) {
  const rowDirty = dirtyRows ?? new Uint8Array(height).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(width).fill(1);
  // reused scratch (module-level would clash with recursion; these are small)
  const rowBuf = new Int8Array(width), rowOut = new Int8Array(width);
  const colBuf = new Int8Array(height), colOut = new Int8Array(height);
  let work = 0;
  for (let more = true; more;) {
    more = false;
    for (let y = 0; y < height; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < width; x++) { rowBuf[x] = grid[y * width + x]; if (rowBuf[x] === 0) unknown++; }
      if (unknown === 0) continue;
      work++;
      if (!solveLine(rowBuf, width, rows[y], rowOut)) return { status: 'contradiction', work };
      for (let x = 0; x < width; x++) if (rowOut[x] !== rowBuf[x]) { grid[y * width + x] = rowOut[x]; colDirty[x] = 1; more = true; }
    }
    for (let x = 0; x < width; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < height; y++) { colBuf[y] = grid[y * width + x]; if (colBuf[y] === 0) unknown++; }
      if (unknown === 0) continue;
      work++;
      if (!solveLine(colBuf, height, cols[x], colOut)) return { status: 'contradiction', work };
      for (let y = 0; y < height; y++) if (colOut[y] !== colBuf[y]) { grid[y * width + x] = colOut[y]; rowDirty[y] = 1; more = true; }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === 0) return { status: 'stuck', work };
  return { status: verifyGrid({ width, height, rows, cols }, grid) ? 'solved' : 'contradiction', work };
}

// ---- placement-count tables for marginal-guided branching ----
// fwdC[j][i]: # placements of first j blocks in [0,i) consistent with the line (unknown = wildcard).
// bwdC[j][i]: # placements of blocks j..k-1 in [i,L) consistent with the line.
const fwdC = new Float64Array((MAXK + 1) * (MAXL + 1));
const bwdC = new Float64Array((MAXK + 1) * (MAXL + 2));
const cntEmpty = new Int32Array(MAXL + 1);
const cntFilled = new Int32Array(MAXL + 1);
function countTables(line, L, clue) {
  const k = clue.length;
  const W = L + 1;
  cntEmpty[0] = 0; cntFilled[0] = 0;
  for (let i = 0; i < L; i++) {
    cntEmpty[i + 1] = cntEmpty[i] + (line[i] === 2 ? 1 : 0);
    cntFilled[i + 1] = cntFilled[i] + (line[i] === 1 ? 1 : 0);
  }
  const noEmpty = (a, b) => cntEmpty[b] - cntEmpty[a] === 0;
  const noFilled = (a, b) => cntFilled[b] - cntFilled[a] === 0;
  // fwdC[0][i] = 1 if no FILLED in [0,i) else 0
  for (let i = 0; i <= L; i++) fwdC[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W, prev = (j - 1) * W;
    fwdC[base] = 0;
    for (let i = 1; i <= L; i++) {
      let v = line[i - 1] !== 1 ? fwdC[base + i - 1] : 0;
      const s = i - len;
      if (s >= 0 && noEmpty(s, i)) {
        if (j === 1) v += fwdC[s];
        else if (s >= 1 && line[s - 1] !== 1) v += fwdC[prev + s - 1];
      }
      fwdC[base + i] = v;
    }
  }
  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwdC[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    bwdC[base + L] = 0;
    bwdC[base + L + 1] = 0;
    for (let i = L - 1; i >= 0; i--) {
      let v = line[i] !== 1 ? bwdC[base + i + 1] : 0;
      const e = i + len;
      if (e <= L && noEmpty(i, e)) {
        if (j === k - 1) v += bwdC[k * W2 + e];
        else if (e < L && line[e] !== 1) v += bwdC[(j + 1) * W2 + e + 1];
      }
      bwdC[base + i] = v;
    }
  }
  return { k, W, W2, total: fwdC[k * W + L] };
}
// marginal P(cell c filled) for an unknown cell, from count tables (O(k))
function marginal(c, tables, L) {
  const { k, W, W2, total } = tables;
  if (total === 0) return 0.5;
  let emptyWays = 0;
  for (let j = 0; j <= k; j++) emptyWays += fwdC[j * W + c] * bwdC[j * W2 + c + 1];
  return 1 - emptyWays / total;
}

// branch cell: first unknown of the line (row or col) with fewest unknowns
function branchCell(puzzle, grid, rand, variant) {
  const { width: W, height: H } = puzzle;
  let best = -1, bestCount = Infinity;
  const consider = (first, n) => { if (n > 0 && n < bestCount) { bestCount = n; best = first; } };
  if (variant === 'random-cell') {
    const unk = [];
    for (let i = 0; i < grid.length; i++) if (grid[i] === 0) unk.push(i);
    return unk.length ? unk[(rand() * unk.length) | 0] : -1;
  }
  if (variant === 'marginal') {
    // pick the line with fewest unknowns; branch on its unknown cell whose fill
    // marginal is closest to 0.5 (most balanced split). Returns {cell, p}.
    let bestLine = null, bestCount = Infinity, isRow = true;
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) if (grid[y * W + x] === 0) n++;
      if (n > 0 && n < bestCount) { bestCount = n; bestLine = y; isRow = true; }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (let y = 0; y < H; y++) if (grid[y * W + x] === 0) n++;
      if (n > 0 && n < bestCount) { bestCount = n; bestLine = x; isRow = false; }
    }
    if (bestLine === null) return { cell: -1, p: 0.5 };
    const L = isRow ? W : H;
    const line = new Int8Array(L);
    if (isRow) for (let x = 0; x < W; x++) line[x] = grid[bestLine * W + x];
    else for (let y = 0; y < H; y++) line[y] = grid[y * W + bestLine];
    const clue = isRow ? puzzle.rows[bestLine] : puzzle.cols[bestLine];
    const tables = countTables(line, L, clue);
    let bestCell = -1, bestBal = Infinity, bestP = 0.5;
    for (let c = 0; c < L; c++) {
      if (line[c] !== 0) continue;
      const p = marginal(c, tables, L);
      const bal = Math.abs(p - 0.5);
      if (bal < bestBal) { bestBal = bal; bestP = p; bestCell = isRow ? bestLine * W + c : c * W + bestLine; }
    }
    return { cell: bestCell, p: bestP };
  }
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === 0) { n++; if (first < 0) first = y * W + x; }
    consider(first, n);
  }
  for (let x = 0; x < W; x++) {
    let n = 0, first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === 0) { n++; if (first < 0) first = y * W + x; }
    consider(first, n);
  }
  if (variant === 'last-cell' && best >= 0) {
    // last unknown of that same line instead of first
    const y = (best / W) | 0, x = best % W;
    let last = best;
    for (let xx = x; xx < W; xx++) if (grid[y * W + xx] === 0) last = y * W + xx;
    return last;
  }
  return best;
}

function dfsSolve(puzzle, { nodeBudget = 100000, variant = 'first-cell', valueFirst = 1, seed = 1, start = null } = {}) {
  const { width: W, height: H } = puzzle;
  const rand = mulberry32(seed);
  let nodes = 0, work = 0, aborted = false;
  const visit = (grid, dRow = -1, dCol = -1) => {
    if (aborted) return null;
    if (++nodes > nodeBudget) { aborted = true; return null; }
    let dr = null, dc = null;
    if (dRow >= 0) { dr = new Uint8Array(H); dc = new Uint8Array(W); dr[dRow] = 1; dc[dCol] = 1; }
    const r = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid, dr, dc);
    work += r.work;
    if (r.status === 'contradiction') return null;
    if (r.status === 'solved') return grid;
    let cell, p = 0.5;
    if (variant === 'marginal') {
      const b = branchCell(puzzle, grid, rand, variant);
      cell = b.cell; p = b.p;
    } else {
      cell = branchCell(puzzle, grid, rand, variant);
    }
    if (cell < 0) return null;
    const order = variant === 'marginal'
      ? (p >= 0.5 ? [1, 2] : [2, 1])
      : (valueFirst === 1 ? [1, 2] : [2, 1]);
    for (const v of order) {
      const g = grid.slice();
      g[cell] = v;
      const s = visit(g, (cell / W) | 0, cell % W);
      if (s) return s;
      if (aborted) return null;
    }
    return null;
  };
  const sol = visit(start ? start.slice() : new Int8Array(W * H));
  return { solution: sol, nodes, work, aborted, solved: !!sol };
}

// ---- probing: line solving + single-cell trials (standard probing, own implementation) ----
function trialSolve(puzzle, grid, cell, value, workBudget) {
  const { width: W, height: H } = puzzle;
  const g = grid.slice();
  g[cell] = value;
  const dr = new Uint8Array(H), dc = new Uint8Array(W);
  dr[(cell / W) | 0] = 1; dc[cell % W] = 1;
  const r = lineSolveAll(W, H, puzzle.rows, puzzle.cols, g, dr, dc);
  return { grid: g, status: r.status, work: r.work };
}

function probe(puzzle, grid, workBudget = Infinity) {
  const { width: W, height: H } = puzzle;
  let work = 0;
  let r = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid);
  work += r.work;
  if (r.status !== 'stuck' || work > workBudget) return { status: r.status, work, settled: 0 };
  const before = grid.filter((c) => c !== 0).length;
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== 0) continue;
      const a = trialSolve(puzzle, grid, cell, 1, workBudget - work);
      work += a.work;
      if (a.status === 'solved') { grid.set(a.grid); return { status: 'solved', work, settled: grid.filter((c) => c !== 0).length - before }; }
      const b = trialSolve(puzzle, grid, cell, 2, workBudget - work);
      work += b.work;
      if (work > workBudget) return { status: 'stuck', work, settled: grid.filter((c) => c !== 0).length - before };
      if (b.status === 'solved' && a.status === 'contradiction') { grid.set(b.grid); return { status: 'solved', work, settled: grid.filter((c) => c !== 0).length - before }; }
      if (a.status === 'contradiction' && b.status === 'contradiction') return { status: 'contradiction', work, settled: 0 };
      let changed = false;
      if (a.status === 'contradiction') { grid.set(b.grid); changed = true; }
      else if (b.status === 'contradiction') { grid.set(a.grid); changed = true; }
      else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === 0 && a.grid[i] !== 0 && a.grid[i] === b.grid[i]) { grid[i] = a.grid[i]; changed = true; }
        }
        if (changed) {
          const r2 = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid);
          work += r2.work;
          if (r2.status !== 'stuck') return { status: r2.status, work, settled: grid.filter((c) => c !== 0).length - before };
        }
      }
      if (changed) moved = true;
    }
  }
  return { status: 'stuck', work, settled: grid.filter((c) => c !== 0).length - before };
}

// ---- fast feasibility DP (single line) + contradiction-only probing ----
// lineFeasible: some completion of the partial line (0=unset,1=filled,2=empty) matches the clue.
// Uses the shared fwd scratch (sequential use only).
const feasFwd = new Uint8Array((MAXK + 1) * (MAXL + 1));
function lineFeasible(line, L, clue) {
  const k = clue.length;
  const W = L + 1;
  for (let i = 0; i < L; i++) { emptyBefore[i + 1] = emptyBefore[i] + (line[i] === 2 ? 1 : 0); filledBefore[i + 1] = filledBefore[i] + (line[i] === 1 ? 1 : 0); }
  emptyBefore[0] = 0; filledBefore[0] = 0;
  const noEmpty = (a, b) => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a, b) => filledBefore[b] - filledBefore[a] === 0;
  for (let i = 0; i <= L; i++) feasFwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W, prev = (j - 1) * W;
    feasFwd[base] = 0;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      if (line[i - 1] !== 1 && feasFwd[base + i - 1]) ok = 1;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = feasFwd[s] ? 1 : 0;
        else if (s >= 1 && line[s - 1] !== 1 && feasFwd[prev + s - 1]) ok = 1;
      }
      feasFwd[base + i] = ok;
    }
  }
  return feasFwd[k * W + L] === 1;
}

// Contradiction-only probing with cheap feasibility trials: for each unknown cell, if
// setting it one way makes its row or column infeasible, set it the other way.
// Returns {status, work, settled} where work counts feasibility DPs.
function probeFast(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  let work = 0;
  let r = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid);
  work += r.work;
  if (r.status !== 'stuck') return { status: r.status, work, settled: 0 };
  const before = grid.filter((c) => c !== 0).length;
  const rowBuf = new Int8Array(W);
  const colBuf = new Int8Array(H);
  const rowOk = (y) => { for (let x = 0; x < W; x++) rowBuf[x] = grid[y * W + x]; work++; return lineFeasible(rowBuf, W, puzzle.rows[y]); };
  const colOk = (x) => { for (let y = 0; y < H; y++) colBuf[y] = grid[y * W + x]; work++; return lineFeasible(colBuf, H, puzzle.cols[x]); };
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== 0) continue;
      const y = (cell / W) | 0, x = cell % W;
      grid[cell] = 1;
      const fillOk = rowOk(y) && colOk(x);
      grid[cell] = 2;
      const emptyOk = rowOk(y) && colOk(x);
      grid[cell] = 0;
      if (!fillOk && !emptyOk) return { status: 'contradiction', work, settled: 0 };
      if (!fillOk) { grid[cell] = 2; moved = true; }
      else if (!emptyOk) { grid[cell] = 1; moved = true; }
    }
    if (moved) {
      const r2 = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid);
      work += r2.work;
      if (r2.status !== 'stuck') return { status: r2.status, work, settled: grid.filter((c) => c !== 0).length - before };
    }
  }
  return { status: 'stuck', work, settled: grid.filter((c) => c !== 0).length - before };
}

// DFS with probing at every node (settle = 'probe') or lineSolve only (settle = 'line')
function dfsSolve2(puzzle, { nodeBudget = 100000, variant = 'first-cell', valueFirst = 1, seed = 1, settle = 'line', start = null } = {}) {
  const { width: W, height: H } = puzzle;
  const rand = mulberry32(seed);
  let nodes = 0, work = 0, aborted = false;
  const settleFn = (grid, dRow, dCol) => {
    if (settle === 'probe') {
      const pr = probe(puzzle, grid);
      work += pr.work;
      return pr.status;
    }
    if (settle === 'probeFast') {
      const pr = probeFast(puzzle, grid);
      work += pr.work;
      return pr.status;
    }
    let dr = null, dc = null;
    if (dRow >= 0) { dr = new Uint8Array(H); dc = new Uint8Array(W); dr[dRow] = 1; dc[dCol] = 1; }
    const r = lineSolveAll(W, H, puzzle.rows, puzzle.cols, grid, dr, dc);
    work += r.work;
    return r.status;
  };
  const visit = (grid, dRow = -1, dCol = -1) => {
    if (aborted) return null;
    if (++nodes > nodeBudget) { aborted = true; return null; }
    const status = settleFn(grid, dRow, dCol);
    if (status === 'contradiction') return null;
    if (status === 'solved') return grid;
    let cell, p = 0.5;
    if (variant === 'marginal') { const b = branchCell(puzzle, grid, rand, variant); cell = b.cell; p = b.p; }
    else cell = branchCell(puzzle, grid, rand, variant);
    if (cell < 0) return null;
    const order = variant === 'marginal' ? (p >= 0.5 ? [1, 2] : [2, 1]) : (valueFirst === 1 ? [1, 2] : [2, 1]);
    for (const v of order) {
      const g = grid.slice();
      g[cell] = v;
      const s = visit(g, (cell / W) | 0, cell % W);
      if (s) return s;
      if (aborted) return null;
    }
    return null;
  };
  const sol = visit(start ? start.slice() : new Int8Array(W * H));
  return { solution: sol, nodes, work, aborted, solved: !!sol };
}


// ---- driver: solve every puzzle in the input dir, write solution.txt per id ----
// Strategy by size (deterministic node budgets only; no wall clock, no randomness):
//   small (<=900 cells): plain DFS, line solving + first-cell branching.
//   medium (width <= 50): probing DFS (full probe at every node).
//   large (60-70): probing DFS, small node budget (lottery ticket; a partial grid
//   is written when unsolved so the format is always valid).
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const { width: W, height: H } = puzzle;
  let solution = null;
  if (W * H <= 900) {
    solution = dfsSolve(puzzle, { nodeBudget: 20000, variant: 'first-cell', seed: 1 }).solution;
  } else if (W <= 50) {
    solution = dfsSolve2(puzzle, { nodeBudget: 200, variant: 'first-cell', seed: 1, settle: 'probe' }).solution;
  } else {
    solution = dfsSolve2(puzzle, { nodeBudget: 2, variant: 'first-cell', seed: 1, settle: 'probe' }).solution;
  }
  let grid = solution;
  if (!grid) {
    // Unsolved: write the best-effort partial grid (line solving + one full probe).
    grid = new Int8Array(W * H);
    probe(puzzle, grid);
  }
  let out = '';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) out += grid[y * W + x] === 1 ? '#' : '.';
    out += '\n';
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), out, 'utf8');
}
