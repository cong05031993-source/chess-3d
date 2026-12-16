// aiEngine.js
// Bộ óc của máy: JavaScript thuần, không phụ thuộc DOM / Three.js.
// Dùng bảng 0x88 + make/unmake để tìm nước đi nhanh, tìm kiếm alpha-beta có quiescence.
// chooseMove({ fen, level, history, timeMs }) -> { from, to, promotion, score, depth, nodes }
//   from / to là chỉ số ô 0..63 giống chessEngine.js (a1 = 0, h8 = 63).
//
// Cấp độ:
//   1 Mới tập   : đi gần như ngẫu nhiên (thích ăn quân hơn một chút)
//   2 Dễ        : nhìn trước 1 nước, thỉnh thoảng đi sai chủ ý
//   3 Trung bình: nhìn trước 2 nước (+ ăn quân tiếp), ít sai
//   4 Khá       : nhìn trước 4 nước
//   5 Mạnh      : đào sâu dần theo thời gian (khoảng 2,5 giây)

/* ------------------------------------------------------------------ */
/* Quân cờ, bảng 0x88                                                  */
/* ------------------------------------------------------------------ */

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6; // trắng 1..6, đen = +8
const WHITE = 0, BLACK = 1;

const KNIGHT_D = [33, 31, 18, 14, -33, -31, -18, -14];
const BISHOP_D = [17, 15, -17, -15];
const ROOK_D = [16, -16, 1, -1];
const KING_D = [17, 15, -17, -15, 16, -16, 1, -1];

const FLAG_DOUBLE = 1, FLAG_EP = 2, FLAG_CASTLE_K = 3, FLAG_CASTLE_Q = 4;

// Quyền nhập thành: bit 1 = trắng gần, 2 = trắng xa, 4 = đen gần, 8 = đen xa
const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[0] = ~2 & 15; CASTLE_MASK[4] = ~3 & 15; CASTLE_MASK[7] = ~1 & 15;
CASTLE_MASK[112] = ~8 & 15; CASTLE_MASK[116] = ~12 & 15; CASTLE_MASK[119] = ~4 & 15;

const mv = (from, to, promo = 0, flag = 0) => from | (to << 7) | (promo << 14) | (flag << 17);

function newPos() {
  return {
    b: new Int8Array(128), side: WHITE, castle: 0, ep: -1, half: 0, full: 1,
    ksq: [-1, -1], n: 0,
    uMove: new Int32Array(2048), uCap: new Int8Array(2048), uCastle: new Int8Array(2048),
    uEp: new Int16Array(2048), uHalf: new Int16Array(2048),
  };
}

export function parseFEN(fen) {
  const pos = newPos();
  const [placement, turn = 'w', cast = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const map = { p: P, n: N, b: B, r: R, q: Q, k: K };
  placement.split('/').forEach((row, i) => {
    let f = 0;
    const r = 7 - i;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const t = map[ch.toLowerCase()];
        const black = ch === ch.toLowerCase();
        const sq = r * 16 + f;
        pos.b[sq] = t | (black ? 8 : 0);
        if (t === K) pos.ksq[black ? BLACK : WHITE] = sq;
        f++;
      }
    }
  });
  pos.side = turn === 'b' ? BLACK : WHITE;
  pos.castle = (cast.includes('K') ? 1 : 0) | (cast.includes('Q') ? 2 : 0) | (cast.includes('k') ? 4 : 0) | (cast.includes('q') ? 8 : 0);
  pos.ep = ep === '-' ? -1 : ('abcdefgh'.indexOf(ep[0]) + (Number(ep[1]) - 1) * 16);
  pos.half = Number(half);
  pos.full = Number(full);
  return pos;
}

/* ------------------------------------------------------------------ */
/* Tấn công, sinh nước đi, make / unmake                               */
/* ------------------------------------------------------------------ */

function attacked(pos, sq, by) {
  const b = pos.b;
  const pawn = P | (by << 3);
  if (by === WHITE) {
    let s = sq - 15; if (!(s & 0x88) && b[s] === pawn) return true;
    s = sq - 17; if (!(s & 0x88) && b[s] === pawn) return true;
  } else {
    let s = sq + 15; if (!(s & 0x88) && b[s] === pawn) return true;
    s = sq + 17; if (!(s & 0x88) && b[s] === pawn) return true;
  }
  const knight = N | (by << 3);
  for (let i = 0; i < 8; i++) { const s = sq + KNIGHT_D[i]; if (!(s & 0x88) && b[s] === knight) return true; }
  const king = K | (by << 3);
  for (let i = 0; i < 8; i++) { const s = sq + KING_D[i]; if (!(s & 0x88) && b[s] === king) return true; }
  const bishop = B | (by << 3), rook = R | (by << 3), queen = Q | (by << 3);
  for (let i = 0; i < 4; i++) {
    const d = BISHOP_D[i];
    for (let s = sq + d; !(s & 0x88); s += d) {
      const p = b[s];
      if (p) { if (p === bishop || p === queen) return true; break; }
    }
  }
  for (let i = 0; i < 4; i++) {
    const d = ROOK_D[i];
    for (let s = sq + d; !(s & 0x88); s += d) {
      const p = b[s];
      if (p) { if (p === rook || p === queen) return true; break; }
    }
  }
  return false;
}

/** Sinh nước đi giả hợp lệ (chưa loại nước để vua bị chiếu). capsOnly: chỉ ăn quân + phong hậu. */
function genMoves(pos, capsOnly) {
  const b = pos.b, side = pos.side, out = [];
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p || (p >> 3) !== side) continue;
    const t = p & 7;
    if (t === P) {
      const dir = side === WHITE ? 16 : -16;
      const startR = side === WHITE ? 1 : 6;
      const lastR = side === WHITE ? 7 : 0;
      const one = sq + dir;
      if (!(one & 0x88) && !b[one]) {
        if ((one >> 4) === lastR) {
          out.push(mv(sq, one, Q));
          if (!capsOnly) out.push(mv(sq, one, R), mv(sq, one, B), mv(sq, one, N));
        } else if (!capsOnly) {
          out.push(mv(sq, one));
          if ((sq >> 4) === startR && !b[one + dir]) out.push(mv(sq, one + dir, 0, FLAG_DOUBLE));
        }
      }
      for (const dd of [dir + 1, dir - 1]) {
        const to = sq + dd;
        if (to & 0x88) continue;
        const c = b[to];
        if (c && (c >> 3) !== side) {
          if ((to >> 4) === lastR) {
            out.push(mv(sq, to, Q));
            if (!capsOnly) out.push(mv(sq, to, R), mv(sq, to, B), mv(sq, to, N));
          } else out.push(mv(sq, to));
        } else if (!c && to === pos.ep) out.push(mv(sq, to, 0, FLAG_EP));
      }
    } else if (t === N || t === K) {
      const ds = t === N ? KNIGHT_D : KING_D;
      for (let i = 0; i < 8; i++) {
        const to = sq + ds[i];
        if (to & 0x88) continue;
        const c = b[to];
        if (!c) { if (!capsOnly) out.push(mv(sq, to)); } else if ((c >> 3) !== side) out.push(mv(sq, to));
      }
    } else {
      const ds = t === B ? BISHOP_D : t === R ? ROOK_D : KING_D;
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i];
        for (let to = sq + d; !(to & 0x88); to += d) {
          const c = b[to];
          if (!c) { if (!capsOnly) out.push(mv(sq, to)); } else {
            if ((c >> 3) !== side) out.push(mv(sq, to));
            break;
          }
        }
      }
    }
  }
  if (!capsOnly) {
    const base = side === WHITE ? 0 : 112;
    const foe = side ^ 1;
    const rook = R | (side << 3);
    const kRight = side === WHITE ? 1 : 4;
    const qRight = side === WHITE ? 2 : 8;
    if ((pos.castle & (kRight | qRight)) && b[base + 4] === (K | (side << 3)) && !attacked(pos, base + 4, foe)) {
      if ((pos.castle & kRight) && !b[base + 5] && !b[base + 6] && b[base + 7] === rook &&
        !attacked(pos, base + 5, foe) && !attacked(pos, base + 6, foe)) out.push(mv(base + 4, base + 6, 0, FLAG_CASTLE_K));
      if ((pos.castle & qRight) && !b[base + 1] && !b[base + 2] && !b[base + 3] && b[base] === rook &&
        !attacked(pos, base + 3, foe) && !attacked(pos, base + 2, foe)) out.push(mv(base + 4, base + 2, 0, FLAG_CASTLE_Q));
    }
  }
  return out;
}

function make(pos, m) {
  const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = (m >> 17) & 7;
  const b = pos.b;
  const p = b[from];
  let cap = b[to];
  const i = pos.n++;
  pos.uMove[i] = m; pos.uCastle[i] = pos.castle; pos.uEp[i] = pos.ep; pos.uHalf[i] = pos.half;
  b[from] = 0;
  if (flag === FLAG_EP) {
    const capSq = to + (pos.side === WHITE ? -16 : 16);
    cap = b[capSq];
    b[capSq] = 0;
  }
  pos.uCap[i] = cap;
  b[to] = promo ? (promo | (pos.side << 3)) : p;
  if (flag === FLAG_CASTLE_K) { b[to - 1] = b[to + 1]; b[to + 1] = 0; }
  else if (flag === FLAG_CASTLE_Q) { b[to + 1] = b[to - 2]; b[to - 2] = 0; }
  if ((p & 7) === K) pos.ksq[pos.side] = to;
  pos.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
  pos.ep = flag === FLAG_DOUBLE ? (from + to) >> 1 : -1;
  pos.half = ((p & 7) === P || cap) ? 0 : pos.half + 1;
  pos.side ^= 1;
}

function unmake(pos) {
  const i = --pos.n;
  const m = pos.uMove[i];
  const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = (m >> 17) & 7;
  pos.side ^= 1;
  const side = pos.side;
  const b = pos.b;
  let p = b[to];
  if (promo) p = P | (side << 3);
  b[from] = p;
  if (flag === FLAG_EP) {
    b[to] = 0;
    b[to + (side === WHITE ? -16 : 16)] = pos.uCap[i];
  } else b[to] = pos.uCap[i];
  if (flag === FLAG_CASTLE_K) { b[to + 1] = b[to - 1]; b[to - 1] = 0; }
  else if (flag === FLAG_CASTLE_Q) { b[to - 2] = b[to + 1]; b[to + 1] = 0; }
  if ((p & 7) === K) pos.ksq[side] = from;
  pos.castle = pos.uCastle[i]; pos.ep = pos.uEp[i]; pos.half = pos.uHalf[i];
}

const inCheck = (pos) => attacked(pos, pos.ksq[pos.side], pos.side ^ 1);

/** Danh sách nước đi hợp lệ (dùng cho gốc cây tìm kiếm và kiểm thử perft). */
export function legalMoves(pos) {
  const out = [];
  for (const m of genMoves(pos, false)) {
    make(pos, m);
    if (!attacked(pos, pos.ksq[pos.side ^ 1], pos.side)) out.push(m);
    unmake(pos);
  }
  return out;
}

export function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of genMoves(pos, false)) {
    make(pos, m);
    if (!attacked(pos, pos.ksq[pos.side ^ 1], pos.side)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    unmake(pos);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* Đánh giá thế cờ                                                     */
/* ------------------------------------------------------------------ */

const VAL = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Bảng giá trị ô (nhìn từ phía trắng, hàng đầu = hàng 8)
const PST = [
  null,
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
];
const KING_MG = [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20];
const KING_EG = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];

/** Điểm theo góc nhìn của bên đang đến lượt (centipawn). */
function evaluate(pos) {
  const b = pos.b;
  let score = 0, phase = 0;
  let wBishops = 0, bBishops = 0, wMat = 0, bMat = 0, minors = 0, heavy = 0, pawns = 0;
  const wCount = new Int8Array(8), bCount = new Int8Array(8);
  const wMin = new Int8Array(8).fill(8), bMax = new Int8Array(8).fill(-1);
  const wPawns = [], bPawns = [];
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const t = p & 7, c = p >> 3, f = sq & 7, r = sq >> 4;
    const idx = c === WHITE ? (7 - r) * 8 + f : r * 8 + f;
    phase += PHASE[t];
    if (t === K) continue;
    const v = VAL[t] + PST[t][idx];
    if (c === WHITE) {
      score += v; wMat += VAL[t];
      if (t === P) { wCount[f]++; if (r < wMin[f]) wMin[f] = r; wPawns.push(sq); pawns++; }
      else if (t === B) wBishops++;
    } else {
      score -= v; bMat += VAL[t];
      if (t === P) { bCount[f]++; if (r > bMax[f]) bMax[f] = r; bPawns.push(sq); pawns++; }
      else if (t === B) bBishops++;
    }
    if (t === N || t === B) minors++;
    else if (t === R || t === Q) heavy++;
  }
  // Không đủ quân chiếu hết
  if (!pawns && !heavy && minors <= 1) return 0;

  if (wBishops >= 2) score += 30;
  if (bBishops >= 2) score -= 30;
  for (let f = 0; f < 8; f++) {
    if (wCount[f] > 1) score -= 12 * (wCount[f] - 1);
    if (bCount[f] > 1) score += 12 * (bCount[f] - 1);
  }
  for (const sq of wPawns) {
    const f = sq & 7, r = sq >> 4;
    let passed = true;
    for (let g = Math.max(0, f - 1); g <= Math.min(7, f + 1); g++) if (bMax[g] > r) { passed = false; break; }
    if (passed) score += PASSED[r];
  }
  for (const sq of bPawns) {
    const f = sq & 7, r = sq >> 4;
    let passed = true;
    for (let g = Math.max(0, f - 1); g <= Math.min(7, f + 1); g++) if (wMin[g] < r) { passed = false; break; }
    if (passed) score -= PASSED[7 - r];
  }

  // Vua: chuyển dần từ trung cuộc sang tàn cuộc
  const ph = Math.min(phase, 24);
  const wk = pos.ksq[WHITE], bk = pos.ksq[BLACK];
  const wi = (7 - (wk >> 4)) * 8 + (wk & 7);
  const bi = (bk >> 4) * 8 + (bk & 7);
  score += (KING_MG[wi] * ph + KING_EG[wi] * (24 - ph)) / 24;
  score -= (KING_MG[bi] * ph + KING_EG[bi] * (24 - ph)) / 24;

  // Tàn cuộc đang hơn quân: dồn vua đối phương ra mép và đưa vua mình lại gần để chiếu hết
  const diff = wMat - bMat;
  if (Math.abs(diff) > 250 && ph < 12) {
    const loser = diff > 0 ? bk : wk;
    const winner = diff > 0 ? wk : bk;
    const cd = Math.abs((loser & 7) - 3.5) + Math.abs((loser >> 4) - 3.5);
    const dist = Math.abs((loser & 7) - (winner & 7)) + Math.abs((loser >> 4) - (winner >> 4));
    const mop = cd * 10 + (14 - dist) * 4;
    score += diff > 0 ? mop : -mop;
  }

  score += pos.side === WHITE ? 10 : -10; // quyền đi trước
  return pos.side === WHITE ? score : -score;
}

/* ------------------------------------------------------------------ */
/* Tìm kiếm                                                            */
/* ------------------------------------------------------------------ */

const MATE = 30000;
const INF = 32000;
const MAX_PLY = 64;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function scoreMove(pos, m, ctx, ply) {
  const to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = (m >> 17) & 7;
  const victim = flag === FLAG_EP ? P : pos.b[to] & 7;
  if (victim) return 100000 + victim * 16 - (pos.b[m & 127] & 7);
  if (promo) return 90000 + promo;
  if (ctx.killers[ply * 2] === m) return 80000;
  if (ctx.killers[ply * 2 + 1] === m) return 79000;
  return ctx.hist[m & 16383];
}

function orderedPick(moves, scores, start) {
  let best = start;
  for (let i = start + 1; i < moves.length; i++) if (scores[i] > scores[best]) best = i;
  if (best !== start) {
    const tm = moves[start]; moves[start] = moves[best]; moves[best] = tm;
    const ts = scores[start]; scores[start] = scores[best]; scores[best] = ts;
  }
}

function quiesce(pos, alpha, beta, ply, ctx) {
  if ((++ctx.nodes & 2047) === 0 && now() > ctx.deadline) ctx.stop = true;
  if (ctx.stop) return 0;
  const stand = evaluate(pos);
  if (ply >= MAX_PLY) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const moves = genMoves(pos, true);
  const scores = moves.map((m) => scoreMove(pos, m, ctx, ply));
  for (let i = 0; i < moves.length; i++) {
    orderedPick(moves, scores, i);
    const m = moves[i];
    const victim = ((m >> 17) & 7) === FLAG_EP ? P : pos.b[(m >> 7) & 127] & 7;
    if (!((m >> 14) & 7) && stand + VAL[victim] + 200 < alpha) continue; // cắt tỉa delta
    make(pos, m);
    if (attacked(pos, pos.ksq[pos.side ^ 1], pos.side)) { unmake(pos); continue; }
    const score = -quiesce(pos, -beta, -alpha, ply + 1, ctx);
    unmake(pos);
    if (ctx.stop) return 0;
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function search(pos, depth, alpha, beta, ply, ctx) {
  if ((++ctx.nodes & 2047) === 0 && now() > ctx.deadline) ctx.stop = true;
  if (ctx.stop) return 0;
  if (ply > 0 && pos.half >= 100) return 0;
  const check = inCheck(pos);
  if (check && ply < MAX_PLY - 8) depth++;
  if (depth <= 0) return quiesce(pos, alpha, beta, ply, ctx);
  if (ply >= MAX_PLY - 1) return evaluate(pos);

  // Cắt tỉa theo khoảng cách chiếu hết
  alpha = Math.max(alpha, -MATE + ply);
  beta = Math.min(beta, MATE - ply - 1);
  if (alpha >= beta) return alpha;

  const moves = genMoves(pos, false);
  const scores = moves.map((m) => scoreMove(pos, m, ctx, ply));
  let legal = 0;
  let best = -INF;
  for (let i = 0; i < moves.length; i++) {
    orderedPick(moves, scores, i);
    const m = moves[i];
    make(pos, m);
    if (attacked(pos, pos.ksq[pos.side ^ 1], pos.side)) { unmake(pos); continue; }
    legal++;
    const quiet = !pos.uCap[pos.n - 1] && !((m >> 14) & 7);
    let score;
    if (legal > 4 && depth >= 3 && quiet && !check) {
      // giảm độ sâu cho các nước yên lặng đứng sau (LMR), kiểm tra lại nếu hóa ra tốt
      score = -search(pos, depth - 2, -alpha - 1, -alpha, ply + 1, ctx);
      if (score > alpha && !ctx.stop) score = -search(pos, depth - 1, -beta, -alpha, ply + 1, ctx);
    } else {
      score = -search(pos, depth - 1, -beta, -alpha, ply + 1, ctx);
    }
    unmake(pos);
    if (ctx.stop) return 0;
    if (score > best) best = score;
    if (score > alpha) {
      alpha = score;
      if (alpha >= beta) {
        if (quiet) {
          if (ctx.killers[ply * 2] !== m) { ctx.killers[ply * 2 + 1] = ctx.killers[ply * 2]; ctx.killers[ply * 2] = m; }
          ctx.hist[m & 16383] += depth * depth;
        }
        break;
      }
    }
  }
  if (!legal) return check ? -MATE + ply : 0;
  return best;
}

/* ------------------------------------------------------------------ */
/* Khóa thế cờ (khớp với chessEngine.js) để tránh lặp thế khi đang hơn  */
/* ------------------------------------------------------------------ */

function keyOf(pos) {
  const names = ['.', 'p', 'n', 'b', 'r', 'q', 'k'];
  let k = '';
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = pos.b[r * 16 + f];
      if (!p) { k += '.'; continue; }
      const ch = names[p & 7];
      k += (p >> 3) === WHITE ? ch.toUpperCase() : ch;
    }
  }
  k += (pos.side === WHITE ? 'w' : 'b') + (pos.castle & 1 ? 'K' : '') + (pos.castle & 2 ? 'Q' : '') + (pos.castle & 4 ? 'k' : '') + (pos.castle & 8 ? 'q' : '');
  if (pos.ep >= 0) {
    const pr = (pos.ep >> 4) + (pos.side === WHITE ? -1 : 1);
    for (const df of [-1, 1]) {
      const f = (pos.ep & 7) + df;
      if (f < 0 || f > 7) continue;
      const p = pos.b[pr * 16 + f];
      if (p && (p & 7) === P && (p >> 3) === pos.side) { k += 'e' + ((pos.ep >> 4) * 8 + (pos.ep & 7)); break; }
    }
  }
  return k;
}

/* ------------------------------------------------------------------ */
/* Chọn nước đi theo cấp độ                                            */
/* ------------------------------------------------------------------ */

export const LEVELS = {
  1: { random: true },
  2: { depth: 1, noise: 140, blunder: 0.2, time: 400 },
  3: { depth: 2, noise: 60, blunder: 0.05, time: 800 },
  4: { depth: 4, noise: 0, blunder: 0, time: 2000 },
  5: { depth: 12, noise: 0, blunder: 0, time: 2500 },
};

const sq64 = (s) => (s >> 4) * 8 + (s & 7);
const PROMO_CHAR = { [N]: 'n', [B]: 'b', [R]: 'r', [Q]: 'q' };

function result(m, extra) {
  return { from: sq64(m & 127), to: sq64((m >> 7) & 127), promotion: PROMO_CHAR[(m >> 14) & 7] || null, ...extra };
}

export function chooseMove(job) {
  const { fen, level = 3, history = [], timeMs } = job;
  const pos = parseFEN(fen);
  const roots = legalMoves(pos);
  if (!roots.length) return null;
  const params = LEVELS[level] || LEVELS[3];
  const t0 = now();

  // Cấp 1: ngẫu nhiên, nghiêng nhẹ về các nước ăn quân
  if (params.random) {
    const weights = roots.map((m) => (pos.b[(m >> 7) & 127] || ((m >> 17) & 7) === FLAG_EP ? 3 : 1));
    let r = Math.random() * weights.reduce((a, c) => a + c, 0);
    let pick = roots[0];
    for (let i = 0; i < roots.length; i++) { r -= weights[i]; if (r <= 0) { pick = roots[i]; break; } }
    return result(pick, { score: 0, depth: 0, nodes: 0 });
  }

  // Thỉnh thoảng cố tình đi một nước bất kỳ (cấp thấp)
  if (params.blunder && Math.random() < params.blunder && roots.length > 1) {
    return result(roots[Math.floor(Math.random() * roots.length)], { score: 0, depth: 0, nodes: 0 });
  }

  const seen = new Map();
  for (const k of history) seen.set(k, (seen.get(k) || 0) + 1);

  const ctx = {
    nodes: 0, stop: false,
    deadline: t0 + (timeMs || params.time),
    killers: new Int32Array(MAX_PLY * 2 + 4),
    hist: new Int32Array(16384),
  };

  // Điều chỉnh điểm gốc: chiếu hết ngay, tránh lặp thế khi đang hơn, chấp nhận hòa khi đang thua
  const rootAdjust = (m, score) => {
    make(pos, m);
    let adj = score;
    const hasMove = legalMoves(pos).length > 0;
    if (!hasMove && inCheck(pos)) adj = MATE;
    else if (hasMove) {
      const seenCount = seen.get(keyOf(pos)) || 0;
      if (seenCount >= 2) adj = 0;
      else if (seenCount === 1 && score > 50) adj = score - 40;
    }
    unmake(pos);
    return adj;
  };

  let order = roots.slice();
  let best = order[0];
  let bestScore = -INF;
  let doneDepth = 0;

  for (let depth = 1; depth <= params.depth; depth++) {
    let alpha = -INF;
    let iterBest = order[0];
    let iterScore = -INF;
    const scored = [];
    for (let i = 0; i < order.length; i++) {
      const m = order[i];
      make(pos, m);
      // Cấp thấp cần điểm từng nước để cộng nhiễu, nên dùng cửa sổ đầy đủ; cấp cao dùng cắt tỉa
      const window = params.noise ? -INF : alpha;
      let score = -search(pos, depth - 1, -INF, -window, 1, ctx);
      unmake(pos);
      if (ctx.stop) break;
      score = rootAdjust(m, score);
      if (params.noise) score += (Math.random() * 2 - 1) * params.noise;
      scored.push([m, score]);
      if (score > iterScore) { iterScore = score; iterBest = m; }
      if (score > alpha) alpha = score;
    }
    if (ctx.stop) break; // bỏ vòng dở dang, giữ kết quả vòng trước
    best = iterBest;
    bestScore = iterScore;
    doneDepth = depth;
    scored.sort((a, c) => c[1] - a[1]);
    order = scored.map((s) => s[0]);
    if (Math.abs(bestScore) > MATE - 100) break; // đã thấy chiếu hết
    if (now() - t0 > (timeMs || params.time) * 0.4 && depth >= 3) break; // vòng sau sẽ không kịp
  }
  return result(best, { score: bestScore, depth: doneDepth, nodes: ctx.nodes });
}
