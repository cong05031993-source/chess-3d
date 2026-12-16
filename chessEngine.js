// chessEngine.js
// Luật cờ vua thuần logic: không phụ thuộc DOM hay Three.js.
// Hỗ trợ: nước đi cơ bản, chiếu, chiếu hết, hòa (bí, 50 nước, lặp thế 3 lần,
// thiếu quân), nhập thành, phong cấp, bắt tốt qua đường, hoàn tác.
//
// Bàn cờ là mảng 64 phần tử: index = hàng * 8 + cột
//   cột 0..7 = a..h, hàng 0..7 = 1..8  (a1 = 0, h1 = 7, a8 = 56, h8 = 63)
// Quân cờ: { type: 'p'|'n'|'b'|'r'|'q'|'k', color: 'w'|'b' } hoặc null.

export const WHITE = 'w';
export const BLACK = 'b';

export const fileOf = (i) => i & 7;
export const rankOf = (i) => i >> 3;
export const toIndex = (f, r) => r * 8 + f;
export const squareName = (i) => 'abcdefgh'[fileOf(i)] + (rankOf(i) + 1);
export const squareIndex = (name) => 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;

const inBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const opponent = (c) => (c === WHITE ? BLACK : WHITE);

const KNIGHT_STEPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KING_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/* ------------------------------------------------------------------ */
/* Trạng thái                                                          */
/* ------------------------------------------------------------------ */

function initialState() {
  const board = Array(64).fill(null);
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let f = 0; f < 8; f++) {
    board[toIndex(f, 0)] = { type: back[f], color: WHITE };
    board[toIndex(f, 1)] = { type: 'p', color: WHITE };
    board[toIndex(f, 6)] = { type: 'p', color: BLACK };
    board[toIndex(f, 7)] = { type: back[f], color: BLACK };
  }
  return {
    board,
    turn: WHITE,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null, // ô "bắt qua đường" đang khả dụng
    halfmove: 0, // số nước nửa kể từ lần bắt quân / đi tốt gần nhất
    fullmove: 1,
  };
}

function positionKey(s) {
  let k = '';
  for (const p of s.board) k += p ? (p.color === WHITE ? p.type.toUpperCase() : p.type) : '.';
  const c = s.castling;
  k += s.turn + (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '');
  // Ô bắt qua đường chỉ tính khi thực sự có tốt bắt được (đúng luật lặp thế)
  if (s.ep !== null) {
    const pr = rankOf(s.ep) + (s.turn === WHITE ? -1 : 1);
    for (const df of [-1, 1]) {
      const f = fileOf(s.ep) + df;
      if (!inBoard(f, pr)) continue;
      const p = s.board[toIndex(f, pr)];
      if (p && p.type === 'p' && p.color === s.turn) { k += 'e' + s.ep; break; }
    }
  }
  return k;
}

/* ------------------------------------------------------------------ */
/* Tấn công, sinh nước đi                                              */
/* ------------------------------------------------------------------ */

function findKing(board, color) {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.type === 'k' && p.color === color) return i;
  }
  return -1;
}

function isAttacked(board, sq, by) {
  const f = fileOf(sq);
  const r = rankOf(sq);

  const pr = by === WHITE ? r - 1 : r + 1;
  for (const df of [-1, 1]) {
    if (!inBoard(f + df, pr)) continue;
    const p = board[toIndex(f + df, pr)];
    if (p && p.color === by && p.type === 'p') return true;
  }
  for (const [df, dr] of KNIGHT_STEPS) {
    if (!inBoard(f + df, r + dr)) continue;
    const p = board[toIndex(f + df, r + dr)];
    if (p && p.color === by && p.type === 'n') return true;
  }
  for (const [df, dr] of KING_STEPS) {
    if (!inBoard(f + df, r + dr)) continue;
    const p = board[toIndex(f + df, r + dr)];
    if (p && p.color === by && p.type === 'k') return true;
  }
  const slide = (dirs, types) => {
    for (const [df, dr] of dirs) {
      let cf = f + df;
      let cr = r + dr;
      while (inBoard(cf, cr)) {
        const p = board[toIndex(cf, cr)];
        if (p) {
          if (p.color === by && types.includes(p.type)) return true;
          break;
        }
        cf += df;
        cr += dr;
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, ['r', 'q']) || slide(BISHOP_DIRS, ['b', 'q']);
}

function pseudoMoves(state, from) {
  const { board, ep, castling } = state;
  const piece = board[from];
  if (!piece) return [];
  const { type, color } = piece;
  const f = fileOf(from);
  const r = rankOf(from);
  const out = [];

  const push = (to, extra = {}) =>
    out.push({
      from,
      to,
      piece: type,
      color,
      captured: board[to] ? board[to].type : null,
      promotion: null,
      castle: null, // 'K' (nhập thành gần) | 'Q' (nhập thành xa)
      enPassant: false,
      double: false,
      ...extra,
    });

  if (type === 'p') {
    const dir = color === WHITE ? 1 : -1;
    const startRank = color === WHITE ? 1 : 6;
    const lastRank = color === WHITE ? 7 : 0;
    const pushPawn = (to, extra = {}) => {
      if (rankOf(to) === lastRank) for (const pr of ['q', 'r', 'b', 'n']) push(to, { ...extra, promotion: pr });
      else push(to, extra);
    };
    const r1 = r + dir;
    if (inBoard(f, r1) && !board[toIndex(f, r1)]) {
      pushPawn(toIndex(f, r1));
      if (r === startRank && !board[toIndex(f, r + 2 * dir)]) push(toIndex(f, r + 2 * dir), { double: true });
    }
    for (const df of [-1, 1]) {
      if (!inBoard(f + df, r1)) continue;
      const to = toIndex(f + df, r1);
      const target = board[to];
      if (target && target.color !== color) pushPawn(to);
      else if (!target && to === ep) push(to, { enPassant: true, captured: 'p' });
    }
    return out;
  }

  const stepper = (steps) => {
    for (const [df, dr] of steps) {
      if (!inBoard(f + df, r + dr)) continue;
      const to = toIndex(f + df, r + dr);
      const t = board[to];
      if (!t || t.color !== color) push(to);
    }
  };
  const slider = (dirs) => {
    for (const [df, dr] of dirs) {
      let cf = f + df;
      let cr = r + dr;
      while (inBoard(cf, cr)) {
        const to = toIndex(cf, cr);
        const t = board[to];
        if (!t) push(to);
        else {
          if (t.color !== color) push(to);
          break;
        }
        cf += df;
        cr += dr;
      }
    }
  };

  if (type === 'n') stepper(KNIGHT_STEPS);
  else if (type === 'b') slider(BISHOP_DIRS);
  else if (type === 'r') slider(ROOK_DIRS);
  else if (type === 'q') slider([...ROOK_DIRS, ...BISHOP_DIRS]);
  else if (type === 'k') {
    stepper(KING_STEPS);
    const home = color === WHITE ? 4 : 60;
    const base = color === WHITE ? 0 : 56;
    const foe = opponent(color);
    const isRook = (p) => p && p.type === 'r' && p.color === color;
    if (from === home && !isAttacked(board, from, foe)) {
      const kingSide = color === WHITE ? castling.wK : castling.bK;
      const queenSide = color === WHITE ? castling.wQ : castling.bQ;
      if (
        kingSide && isRook(board[base + 7]) && !board[base + 5] && !board[base + 6] &&
        !isAttacked(board, base + 5, foe) && !isAttacked(board, base + 6, foe)
      ) push(base + 6, { castle: 'K' });
      if (
        queenSide && isRook(board[base]) && !board[base + 1] && !board[base + 2] && !board[base + 3] &&
        !isAttacked(board, base + 3, foe) && !isAttacked(board, base + 2, foe)
      ) push(base + 2, { castle: 'Q' });
    }
  }
  return out;
}

function applyMove(state, m) {
  const board = state.board.slice();
  const piece = board[m.from];
  board[m.from] = null;
  if (m.enPassant) board[toIndex(fileOf(m.to), rankOf(m.from))] = null;
  board[m.to] = m.promotion ? { type: m.promotion, color: piece.color } : piece;
  if (m.castle) {
    const base = rankOf(m.from) * 8;
    if (m.castle === 'K') { board[base + 5] = board[base + 7]; board[base + 7] = null; }
    else { board[base + 3] = board[base]; board[base] = null; }
  }
  const castling = { ...state.castling };
  if (piece.type === 'k') {
    if (piece.color === WHITE) castling.wK = castling.wQ = false;
    else castling.bK = castling.bQ = false;
  }
  const touch = (sq) => {
    if (sq === 0) castling.wQ = false;
    else if (sq === 7) castling.wK = false;
    else if (sq === 56) castling.bQ = false;
    else if (sq === 63) castling.bK = false;
  };
  touch(m.from);
  touch(m.to);
  return {
    board,
    turn: opponent(state.turn),
    castling,
    ep: m.double ? (m.from + m.to) / 2 : null,
    halfmove: piece.type === 'p' || m.captured ? 0 : state.halfmove + 1,
    fullmove: state.fullmove + (state.turn === BLACK ? 1 : 0),
  };
}

function legalFrom(state, from) {
  const p = state.board[from];
  if (!p || p.color !== state.turn) return [];
  const foe = opponent(p.color);
  return pseudoMoves(state, from).filter((m) => {
    const next = applyMove(state, m);
    const k = findKing(next.board, p.color);
    return k < 0 || !isAttacked(next.board, k, foe);
  });
}

function allLegal(state) {
  const out = [];
  for (let i = 0; i < 64; i++) {
    const p = state.board[i];
    if (p && p.color === state.turn) out.push(...legalFrom(state, i));
  }
  return out;
}

function insufficientMaterial(board) {
  const minors = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.type === 'k') continue;
    if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
    minors.push({ type: p.type, shade: (fileOf(i) + rankOf(i)) & 1 });
  }
  if (minors.length <= 1) return true; // K vs K, K+B vs K, K+N vs K
  if (minors.every((m) => m.type === 'b')) return minors.every((m) => m.shade === minors[0].shade);
  return false;
}

function sanFor(state, m, next) {
  let san;
  if (m.castle) san = m.castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const letter = m.piece === 'p' ? '' : m.piece.toUpperCase();
    let dis = '';
    if (m.piece !== 'p') {
      const others = allLegal(state).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      if (others.length) {
        const sameFile = others.some((o) => fileOf(o.from) === fileOf(m.from));
        const sameRank = others.some((o) => rankOf(o.from) === rankOf(m.from));
        dis = !sameFile ? 'abcdefgh'[fileOf(m.from)] : !sameRank ? String(rankOf(m.from) + 1) : squareName(m.from);
      }
    }
    const pawnFile = m.piece === 'p' && m.captured ? 'abcdefgh'[fileOf(m.from)] : '';
    san = letter + dis + pawnFile + (m.captured ? 'x' : '') + squareName(m.to) +
      (m.promotion ? '=' + m.promotion.toUpperCase() : '');
  }
  const k = findKing(next.board, next.turn);
  if (k >= 0 && isAttacked(next.board, k, state.turn)) san += allLegal(next).length ? '+' : '#';
  return san;
}

/** Đếm số nước đi (kiểm thử độ đúng của bộ sinh nước). */
export function perft(state, depth) {
  if (depth === 0) return 1;
  const moves = allLegal(state);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(applyMove(state, m), depth - 1);
  return n;
}

/* ------------------------------------------------------------------ */
/* Lớp Chess: API dùng cho giao diện                                   */
/* ------------------------------------------------------------------ */

export class Chess {
  constructor() {
    this.reset();
  }

  reset() {
    this.state = initialState();
    this.stack = []; // [{ state, move, san }]
    this.keys = [positionKey(this.state)];
  }

  /** Nạp thế cờ từ chuỗi FEN. */
  load(fen) {
    const [placement, turn = 'w', cast = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    const board = Array(64).fill(null);
    placement.split('/').forEach((row, i) => {
      let f = 0;
      const r = 7 - i;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else {
          board[toIndex(f, r)] = { type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? WHITE : BLACK };
          f++;
        }
      }
    });
    this.state = {
      board,
      turn,
      castling: { wK: cast.includes('K'), wQ: cast.includes('Q'), bK: cast.includes('k'), bQ: cast.includes('q') },
      ep: ep === '-' ? null : squareIndex(ep),
      halfmove: Number(half),
      fullmove: Number(full),
    };
    this.stack = [];
    this.keys = [positionKey(this.state)];
  }

  get board() { return this.state.board; }
  get turn() { return this.state.turn; }
  get history() { return this.stack.map((e) => e.san); }
  get lastMove() { return this.stack.length ? this.stack[this.stack.length - 1].move : null; }

  /** Các nước đi hợp lệ của quân tại ô `from` (có thể có nhiều nước phong cấp tới cùng một ô). */
  legalMoves(from) { return legalFrom(this.state, from); }
  allLegalMoves() { return allLegal(this.state); }

  kingSquare(color = this.turn) { return findKing(this.state.board, color); }

  inCheck(color = this.turn) {
    const k = findKing(this.state.board, color);
    return k >= 0 && isAttacked(this.state.board, k, opponent(color));
  }

  /**
   * Thực hiện nước đi. Trả về đối tượng nước đi (kèm `san`) hoặc null nếu không hợp lệ.
   * `promotion` mặc định là hậu khi nước đi là phong cấp.
   */
  move(from, to, promotion = 'q') {
    const candidates = legalFrom(this.state, from).filter((m) => m.to === to);
    if (!candidates.length) return null;
    const m = candidates.find((c) => !c.promotion || c.promotion === promotion) || candidates[0];
    const next = applyMove(this.state, m);
    const san = sanFor(this.state, m, next);
    this.stack.push({ state: this.state, move: m, san });
    this.state = next;
    this.keys.push(positionKey(next));
    return { ...m, san };
  }

  /** Đặt một quân lên ô (dùng cho bài học xếp quân). */
  put(sq, piece) {
    const board = this.state.board.slice();
    board[sq] = piece;
    this.state = { ...this.state, board };
  }

  /** Đổi bên đang đến lượt (dùng cho bài học để người học đi liên tiếp). */
  setTurn(color) {
    this.state = { ...this.state, turn: color };
  }

  /** Chuỗi FEN của thế cờ hiện tại (dùng để gửi cho bộ óc của máy). */
  fen() {
    const s = this.state;
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = '';
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = s.board[toIndex(f, r)];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === WHITE ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const c = s.castling;
    const cast = (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '') || '-';
    return `${rows.join('/')} ${s.turn} ${cast} ${s.ep === null ? '-' : squareName(s.ep)} ${s.halfmove} ${s.fullmove}`;
  }

  /** Các khóa thế cờ đã xuất hiện (để máy tránh lặp thế). */
  positionKeys() { return this.keys.slice(); }

  /** Hoàn tác một nước. Trả về nước vừa hoàn tác hoặc null. */
  undo() {
    const entry = this.stack.pop();
    if (!entry) return null;
    this.state = entry.state;
    this.keys.pop();
    return entry.move;
  }

  /**
   * { over, result: 'checkmate'|'stalemate'|'draw'|null, reason, winner, check }
   * reason (khi hòa): 'insufficient' | 'fifty' | 'threefold'
   */
  status() {
    const s = this.state;
    const check = this.inCheck(s.turn);
    if (!allLegal(s).length) {
      return check
        ? { over: true, result: 'checkmate', reason: null, winner: opponent(s.turn), check: true }
        : { over: true, result: 'stalemate', reason: null, winner: null, check: false };
    }
    if (insufficientMaterial(s.board)) return { over: true, result: 'draw', reason: 'insufficient', winner: null, check };
    if (s.halfmove >= 100) return { over: true, result: 'draw', reason: 'fifty', winner: null, check };
    const key = this.keys[this.keys.length - 1];
    if (this.keys.filter((k) => k === key).length >= 3) return { over: true, result: 'draw', reason: 'threefold', winner: null, check };
    return { over: false, result: null, reason: null, winner: null, check };
  }
}
