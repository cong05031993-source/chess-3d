// lessons.js
// Nội dung bài học cho người mới, viết dưới dạng dữ liệu. learn.js đọc file này và chạy từng bước trên bàn cờ 3D.
//
// Mỗi bước (step) có: type, fen (thế cờ lúc bắt đầu bước), text (lời giải thích), và các trường riêng:
//   info      : chỉ đọc (có thể kèm marks, showMoves, demo, camera)
//   quiz      : câu hỏi chọn đáp án   -> options, answer (chỉ số), explain
//   tapSquare : bấm vào ô được yêu cầu -> tasks ['d5', ...]
//   tapPiece  : bấm vào đúng quân      -> tasks [{ sq, say }]
//   place     : xếp quân vào bàn       -> items [['a2','p','w'], ...]
//   explore   : tự do đi thử           -> need (số nước cần đi)
//   move      : tìm một nước đi        -> accept: ['e2e4'] | 'any' | 'mate', traps, avoidMate
//   sequence  : chơi theo kịch bản     -> moves [{ me, say, reply, replySay }]
//   capture   : ăn hết quân đối phương -> solution (dùng để gợi ý)
// Chuỗi văn bản hỗ trợ **in đậm**, xuống dòng "\n", và {W} / {B} = tên phe đi trước / đi sau.
// marks: [{ kind: 'zone' | 'target' | 'good' | 'bad', squares: [...] }]

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

const FILES = 'abcdefgh'.split('');
const col = (f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => f + r);
const row = (r) => FILES.map((f) => f + r);
const mark = (kind) => (...s) => ({ kind, squares: s.flat() });
const zone = mark('zone');
const target = mark('target');
const good = mark('good');
const bad = mark('bad');

const info = (fen, text, o = {}) => ({ type: 'info', fen, text, ...o });
const quiz = (fen, text, options, answer, explain, o = {}) => ({ type: 'quiz', fen, text, options, answer, explain, ...o });
const tapSquare = (fen, tasks, text, o = {}) => ({ type: 'tapSquare', fen, tasks, text, ...o });
const tapPiece = (fen, tasks, text, o = {}) => ({ type: 'tapPiece', fen, tasks, text, ...o });
const place = (fen, items, text, o = {}) => ({ type: 'place', fen, items, text, ...o });
const explore = (fen, need, text, o = {}) => ({ type: 'explore', fen, need, text, ...o });
const move = (fen, accept, text, o = {}) => ({ type: 'move', fen, accept, text, ...o });
const sequence = (fen, moves, text, o = {}) => ({ type: 'sequence', fen, moves, text, ...o });
const capture = (fen, solution, text, o = {}) => ({ type: 'capture', fen, solution, text, ...o });

/* ------------------------------------------------------------------ */
/* Thế cờ dùng chung                                                   */
/* ------------------------------------------------------------------ */

const KING = '8/8/8/8/4K3/8/8/8 w - - 0 1';
const QUEEN = '8/8/8/8/3Q4/8/8/8 w - - 0 1';
const ROOK = '8/8/8/8/3R4/8/8/8 w - - 0 1';
const BISHOP = '8/8/8/8/3B4/8/8/8 w - - 0 1';
const KNIGHT = '8/8/8/8/3N4/8/8/8 w - - 0 1';
const PAWN = '8/8/8/8/8/8/4P3/8 w - - 0 1';
const SIX = '8/8/2B5/8/3Q4/5N2/1P2K3/R7 w - - 0 1';

const CHECK_ROOK = '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1';
const CHECK_BISHOP = '4k3/8/8/8/1b6/8/8/4R1K1 b - - 0 1';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const ITALIAN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const SCHOLAR_DEFEND = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';

/* ------------------------------------------------------------------ */
/* Chương 1: Làm quen                                                  */
/* ------------------------------------------------------------------ */

const L11 = {
  id: '1.1', title: 'Bàn cờ có gì?',
  steps: [
    info(EMPTY, 'Chào mừng bạn đến với cờ vua!\nHãy bắt đầu với **bàn cờ**. Bàn cờ có **64 ô** vuông, xếp thành **8 hàng** và **8 cột**. Các ô **sáng** và **tối** nằm xen kẽ nhau.', { camera: 'top' }),
    info(EMPTY, 'Các **cột** được đặt tên bằng chữ **a, b, c, d, e, f, g, h**, từ trái sang phải.\nCột đang sáng màu là **cột e**.', { camera: 'top', marks: [zone(col('e'))] }),
    info(EMPTY, 'Các **hàng** được đánh số **1 đến 8**, từ phía bạn đi lên.\nHàng đang sáng màu là **hàng 4**.', { camera: 'top', marks: [zone(row(4))] }),
    info(EMPTY, 'Tên của một ô = **tên cột + số hàng**.\nÔ nằm ở cột e và hàng 4 được gọi là **e4**. Chữ và số được ghi sẵn trên viền bàn cờ để bạn dễ tìm.', { camera: 'top', marks: [zone(col('e'), row(4)), target('e4')] }),
    tapSquare(EMPTY, ['d5', 'g2', 'b7', 'a1', 'h8'], 'Thử nhé! Hãy bấm vào ô **{sq}**.', { camera: 'top' }),
    info(EMPTY, '**Mẹo nhớ màu ô:** ô ở góc **bên phải** của mỗi người chơi luôn là ô **sáng**.\nVí dụ: **h1** (góc phải phía bạn) là ô sáng, còn **a1** (góc trái) là ô tối.', { camera: 'top', marks: [target('h1'), zone('a1')] }),
    quiz(EMPTY, 'Ô **a1** (góc trái, phía bạn) có màu gì?', ['Ô tối', 'Ô sáng'], 0, 'Đúng rồi! a1 là ô tối, còn h1 là ô sáng.', { camera: 'top', marks: [target('a1')] }),
    quiz(EMPTY, 'Ô **e4** nằm ở đâu?', ['Cột e, hàng 4', 'Cột 4, hàng e', 'Cột a, hàng 4'], 0, 'Chính xác: tên ô luôn viết chữ cột trước, số hàng sau.', { camera: 'top' }),
  ],
};

const L12 = {
  id: '1.2', title: 'Sáu loại quân cờ',
  steps: [
    info(KING, 'Mỗi bên có **16 quân**, gồm **6 loại**. Đầu tiên là **Vua**, quân **quan trọng nhất**.\n**Mất Vua là thua cả ván**, nên phải bảo vệ Vua thật cẩn thận. Vua đi chậm: mỗi lần chỉ **1 ô**.'),
    info(QUEEN, '**Hậu** là quân **mạnh nhất**: đi được rất xa theo mọi hướng. Giá trị: **9 điểm**. Mỗi bên chỉ có **1 Hậu**.'),
    info(ROOK, '**Xe** có hình tháp. Xe đi **thẳng** theo hàng và cột. Giá trị: **5 điểm**. Mỗi bên có **2 Xe**.'),
    info(BISHOP, '**Tượng** có đầu nhọn như mũ giám mục. Tượng đi **chéo**. Giá trị: **3 điểm**. Mỗi bên có **2 Tượng**.'),
    info(KNIGHT, '**Mã** có hình đầu ngựa. Mã đi theo hình **chữ L** và biết **nhảy qua** quân khác. Giá trị: **3 điểm**. Mỗi bên có **2 Mã**.'),
    info(PAWN, '**Tốt** là quân nhỏ nhất, đi **thẳng tiến lên**. Giá trị: **1 điểm**, nhưng mỗi bên có tới **8 Tốt**.\nTốt đi được đến cuối bàn cờ sẽ biến thành quân mạnh hơn. Bạn sẽ học điều này ở chương 3.'),
    tapPiece(SIX, [
      { sq: 'e2', say: 'Vua' }, { sq: 'd4', say: 'Hậu' }, { sq: 'a1', say: 'Xe' },
      { sq: 'c6', say: 'Tượng' }, { sq: 'f3', say: 'Mã' }, { sq: 'b2', say: 'Tốt' },
    ], 'Bạn nhận ra các quân chưa? Hãy bấm vào quân **{say}**.'),
    quiz(SIX, 'Quân nào **quan trọng nhất** (mất nó là thua)?', ['Hậu', 'Vua', 'Xe'], 1, 'Đúng! Hậu mạnh nhất, nhưng **Vua** mới là quân quyết định thắng thua.'),
    quiz(SIX, 'Quân nào có hình **đầu ngựa**?', ['Tượng', 'Mã', 'Tốt'], 1, 'Chính xác, đó là **Mã**.'),
  ],
};

const FULL_ROW2 = '8/8/8/8/8/8/PPPPPPPP/8 w - - 0 1';
const WITH_ROOKS = '8/8/8/8/8/8/PPPPPPPP/R6R w - - 0 1';
const WITH_KNIGHTS = '8/8/8/8/8/8/PPPPPPPP/RN4NR w - - 0 1';
const WITH_BISHOPS = '8/8/8/8/8/8/PPPPPPPP/RNB2BNR w - - 0 1';
const WITH_QUEEN = '8/8/8/8/8/8/PPPPPPPP/RNBQ1BNR w - - 0 1';

const L13 = {
  id: '1.3', title: 'Xếp quân vào bàn cờ',
  steps: [
    info(EMPTY, 'Bây giờ ta cùng **xếp quân** vào bàn cờ. Bạn sẽ xếp quân của phe **{W}** (phe **đi trước**, ở phía gần bạn).\nHãy nhớ: **hàng 1** là hàng của các quân lớn, **hàng 2** là hàng của các Tốt.', { camera: 'default' }),
    place(EMPTY, row(2).map((s) => [s, 'p', 'w']), 'Đầu tiên là **8 Tốt**. Đặt chúng vào **hàng 2**: bấm lần lượt vào các ô từ **a2** đến **h2**.'),
    place(FULL_ROW2, [['a1', 'r', 'w'], ['h1', 'r', 'w']], 'Hai **Xe** đứng ở **hai góc** của hàng 1: ô **a1** và ô **h1**.'),
    place(WITH_ROOKS, [['b1', 'n', 'w'], ['g1', 'n', 'w']], 'Hai **Mã** đứng cạnh Xe: ô **b1** và ô **g1**.'),
    place(WITH_KNIGHTS, [['c1', 'b', 'w'], ['f1', 'b', 'w']], 'Hai **Tượng** đứng cạnh Mã: ô **c1** và ô **f1**.'),
    place(WITH_BISHOPS, [['d1', 'q', 'w']], '**Hậu** đứng cạnh Tượng, trên ô **d1**.\nNhớ: **Hậu đứng ô cùng màu với mình**. Hậu của phe đi trước đứng trên ô **sáng**.'),
    place(WITH_QUEEN, [['e1', 'k', 'w']], 'Ô cuối cùng, **e1**, dành cho **Vua**.'),
    info(START, 'Phe **{B}** xếp **đối xứng** ở hàng 7 và hàng 8. Hai Hậu đứng **đối diện nhau** (d1 và d8), hai Vua cũng đối diện nhau (e1 và e8).\nĐây là **thế khởi đầu** của mọi ván cờ.', { marks: [zone(row(1), row(2), row(7), row(8))] }),
    tapPiece(START, [
      { sq: 'd8', say: 'Hậu của phe {B}' }, { sq: 'e1', say: 'Vua của phe {W}' }, { sq: 'a8', say: 'Xe ở góc trái của phe {B}' },
    ], 'Kiểm tra nhé! Hãy bấm vào **{say}**.'),
    quiz(START, 'Hai bên thay phiên nhau. Mỗi lần được đi mấy nước?', ['1 nước', '2 nước', 'Tùy ý'], 0, 'Đúng! Phe đi trước ({W}) đi trước, sau đó hai bên **thay phiên**, mỗi lần đi **một nước**.'),
  ],
};

/* ------------------------------------------------------------------ */
/* Chương 2: Cách đi và cách ăn                                        */
/* ------------------------------------------------------------------ */

const L21 = {
  id: '2.1', title: 'Xe',
  steps: [
    info(ROOK, '**Xe** đi **thẳng** theo hàng ngang hoặc cột dọc, **xa bao nhiêu ô cũng được**.\nCác **chấm xanh** là những ô Xe có thể đến.', { showMoves: 'd4' }),
    explore(ROOK, 2, 'Bấm vào Xe, rồi bấm vào một ô có **chấm xanh** để đi. Hãy đi thử **{n}** lần nhé!'),
    info('8/8/3P4/8/3R2p1/8/8/8 w - - 0 1', 'Xe **không nhảy qua** quân khác.\n• Quân **của mình** (Tốt d6) **chặn đường**: Xe chỉ lên được tới d5.\n• Quân **đối phương** (Tốt g4) thì **ăn được**: Xe đi vào ô đó và **bắt quân** ra khỏi bàn. Ô có **vòng đỏ** là ô có thể ăn.', { showMoves: 'd4' }),
    capture('7p/8/8/3p3p/8/8/8/3R4 w - - 0 1', ['d1d5', 'd5h5', 'h5h8'], '**Thử thách:** dùng Xe **ăn cả 3 quân của phe {B}**. Nhớ là Xe đi thẳng nhé!'),
    quiz(ROOK, 'Xe đi theo hướng nào?', ['Thẳng (ngang và dọc)', 'Chéo', 'Hình chữ L'], 0, 'Đúng rồi, Xe đi **thẳng**.'),
  ],
};

const L22 = {
  id: '2.2', title: 'Tượng',
  steps: [
    info(BISHOP, '**Tượng** đi **chéo**, xa bao nhiêu ô cũng được (nếu không bị chặn).', { showMoves: 'd4' }),
    explore(BISHOP, 2, 'Hãy thử đi Tượng **{n}** lần. Bấm vào Tượng rồi chọn ô có chấm xanh.'),
    info(BISHOP, 'Một điều thú vị: Tượng **luôn ở trên cùng một màu ô** từ đầu đến cuối ván. Vì vậy mỗi bên có **một Tượng ô sáng** và **một Tượng ô tối**.', { showMoves: 'd4', marks: [zone('d4')] }),
    capture('8/2p5/8/p7/5p2/8/8/2B5 w - - 0 1', ['c1f4', 'f4c7', 'c7a5'], '**Thử thách:** dùng Tượng **ăn cả 3 quân** của phe {B}. Hãy tìm đường chéo!'),
    quiz(BISHOP, 'Tượng đang đứng trên ô **tối**. Nó có thể đi sang ô **sáng** không?', ['Không bao giờ', 'Có, khi đi chéo'], 0, 'Đúng! Tượng luôn ở trên **cùng một màu ô**.'),
  ],
};

const L23 = {
  id: '2.3', title: 'Hậu',
  steps: [
    info(QUEEN, '**Hậu** là quân mạnh nhất: đi được như **Xe** (thẳng) **và** như **Tượng** (chéo) cộng lại.', { showMoves: 'd4' }),
    explore(QUEEN, 2, 'Hãy thử đi Hậu **{n}** lần, mỗi lần theo một hướng khác nhau.'),
    capture('8/8/3p3p/8/8/4p3/8/3Q4 w - - 0 1', ['d1d6', 'd6h6', 'h6e3'], '**Thử thách:** dùng Hậu **ăn cả 3 quân** của phe {B}. Gợi ý: thử đi thẳng, rồi đi chéo.'),
    quiz(QUEEN, 'Hậu đi như những quân nào cộng lại?', ['Xe và Tượng', 'Chỉ như Xe', 'Mã và Tốt'], 0, 'Chính xác! Hậu = **Xe + Tượng**, nên mạnh nhất bàn cờ.'),
  ],
};

const L24 = {
  id: '2.4', title: 'Vua',
  steps: [
    info(KING, '**Vua** đi **1 ô** theo **mọi hướng**: thẳng, ngang hoặc chéo. Vua quan trọng nhất nhưng đi chậm nhất.', { showMoves: 'e4' }),
    info('8/8/8/8/4K3/r7/8/8 w - - 0 1', 'Vua **không được đi vào ô đang bị đối phương tấn công**. Xe của phe {B} ở **a3** đang khống chế cả **hàng 3**, nên Vua không xuống các ô đỏ được.', { showMoves: 'e4', marks: [bad('d3', 'e3', 'f3')] }),
    explore(KING, 2, 'Hãy thử đi Vua **{n}** lần.'),
    capture('8/4p3/4p3/4p3/4K3/8/8/8 w - - 0 1', ['e4e5', 'e5e6', 'e6e7'], '**Thử thách:** Vua cũng **ăn quân** được. Hãy cho Vua **ăn cả 3 Tốt** của phe {B}, từng ô một.'),
    quiz(KING, 'Mỗi lần đi, Vua được đi mấy ô?', ['1 ô', 'Nhiều ô thẳng hàng', 'Hình chữ L'], 0, 'Đúng rồi, Vua chỉ đi **1 ô** mỗi lần.'),
  ],
};

const L25 = {
  id: '2.5', title: 'Mã',
  steps: [
    info(KNIGHT, '**Mã** đi theo hình **chữ L**: **2 ô thẳng** rồi **1 ô ngang** (hoặc ngược lại).\nCác chấm xanh là những ô Mã có thể đến.', { showMoves: 'd4' }),
    info(KNIGHT, 'Mã là quân **duy nhất biết nhảy**: nó bay **qua đầu** các quân khác mà không bị chặn. Mã ăn quân bằng cách đáp xuống ô có quân đối phương.', { showMoves: 'd4' }),
    explore(KNIGHT, 3, 'Hãy thử đi Mã **{n}** lần để quen với hình chữ L.'),
    capture('8/8/2p5/4p3/8/5p2/8/6N1 w - - 0 1', ['g1f3', 'f3e5', 'e5c6'], '**Thử thách:** dùng Mã **ăn cả 3 quân** của phe {B}. Nhớ: hình chữ L!'),
    quiz(KNIGHT, 'Quân nào **nhảy qua** được các quân khác?', ['Mã', 'Xe', 'Tượng'], 0, 'Đúng! Chỉ **Mã** nhảy qua được.'),
  ],
};

const L26 = {
  id: '2.6', title: 'Tốt',
  steps: [
    info(PAWN, '**Tốt** đi **thẳng lên 1 ô**. Ở **nước đi đầu tiên** của mỗi Tốt, nó được chọn đi **1 hoặc 2 ô**.', { showMoves: 'e2' }),
    explore(PAWN, 2, 'Hãy đi Tốt **{n}** lần. Lần đầu thử đi 2 ô nhé!'),
    info('8/8/8/3p1p2/4P3/8/8/8 w - - 0 1', 'Tốt **ăn chéo** về phía trước, không ăn thẳng. Tốt e4 ăn được quân ở **d5** hoặc **f5** (vòng đỏ).\nNếu có quân đứng **ngay trước mặt**, Tốt bị chặn và không đi thẳng được.', { showMoves: 'e4' }),
    capture('8/p7/1p6/2p5/3P4/8/8/8 w - - 0 1', ['d4c5', 'c5b6', 'b6a7'], '**Thử thách:** Tốt ăn **chéo**. Hãy cho Tốt ăn cả 3 quân của phe {B}.'),
    quiz(PAWN, 'Tốt **ăn quân** theo hướng nào?', ['Chéo phía trước', 'Thẳng phía trước', 'Chéo phía sau'], 0, 'Đúng! Tốt **đi thẳng** nhưng **ăn chéo**.'),
  ],
};

const L27 = {
  id: '2.7', title: 'Giá trị quân và trao đổi',
  steps: [
    info(SIX, 'Mỗi quân có **giá trị** riêng:\n**Tốt 1 • Mã 3 • Tượng 3 • Xe 5 • Hậu 9.**\nVua **vô giá** vì mất Vua là thua. Giá trị giúp bạn quyết định có nên **đổi quân** hay không.'),
    info(SIX, '**Trao đổi quân:** khi bạn ăn một quân và bị ăn lại, ta gọi là **đổi quân**. Đổi quân **cùng giá trị** (ví dụ Mã đổi Tượng) là cân bằng.\nĐổi quân **có lợi** khi bạn ăn quân **đắt hơn** quân mình mất.'),
    quiz(SIX, 'Bạn đổi **Xe** (5) lấy **Tượng** (3). Việc này thế nào?', ['Thiệt, vì mất quân đắt hơn', 'Có lợi', 'Cân bằng'], 0, 'Đúng! Bạn mất 5 điểm mà chỉ được 3 điểm.'),
    quiz(SIX, 'Bạn dùng **Tốt** (1) ăn được **Hậu** (9) của đối phương. Việc này thế nào?', ['Rất lời', 'Thiệt', 'Cân bằng'], 0, 'Chính xác! Bạn lời tới 8 điểm. Luôn tìm cơ hội ăn quân đắt bằng quân rẻ!'),
    info(SIX, '**Bảo vệ quân:** một quân được bảo vệ khi có quân cùng phe **canh** ô đó. Nếu đối phương ăn quân được bảo vệ, bạn sẽ **ăn lại**.\nTrước khi đi, hãy tự hỏi: *quân này có bị ăn mất không?*'),
  ],
};

/* ------------------------------------------------------------------ */
/* Chương 3: Luật đặc biệt                                             */
/* ------------------------------------------------------------------ */

const L31 = {
  id: '3.1', title: 'Chiếu',
  steps: [
    info(CHECK_ROOK, 'Khi Vua bị quân đối phương **tấn công**, ta gọi đó là **chiếu**. Xe của phe {W} đang chiếu Vua phe {B} (ô đỏ).\nBên bị chiếu **bắt buộc phải thoát chiếu ngay**.', { view: 'black' }),
    info(CHECK_BISHOP, 'Có **3 cách** để thoát chiếu:\n**1. Đi Vua** sang ô an toàn.\n**2. Chặn** đường chiếu bằng một quân khác.\n**3. Ăn** quân đang chiếu.\nTa sẽ thử từng cách. Bạn cầm quân **{B}**.', { view: 'black' }),
    move(CHECK_BISHOP, ['e8d8', 'e8f8', 'e8d7', 'e8f7'], '**Cách 1:** hãy **đi Vua** sang một ô an toàn (không nằm trên cột e).', {
      view: 'black', wrong: 'Nước này hợp lệ, nhưng ở bước này hãy thử **đi Vua** nhé.', success: 'Tốt lắm! Vua tự tránh khỏi đường chiếu.',
    }),
    move(CHECK_BISHOP, ['b4e7'], '**Cách 2:** hãy **chặn** đường chiếu. Đưa **Tượng** vào giữa Xe và Vua (ô **e7**).', {
      view: 'black', wrong: 'Hãy thử **chặn**: đưa Tượng vào giữa Xe và Vua.', success: 'Chặn thành công! Tượng nằm giữa nên Xe không chiếu được nữa.',
    }),
    move(CHECK_BISHOP, ['b4e1'], '**Cách 3:** hãy **ăn** quân đang chiếu. Dùng **Tượng** ăn **Xe** ở ô e1.', {
      view: 'black', wrong: 'Hãy thử **ăn Xe** đang chiếu: Tượng đi chéo xuống ô e1.', success: 'Ăn quân chiếu là cách gọn nhất!',
    }),
    explore('8/8/8/8/4K3/r7/8/8 w - - 0 1', 1, 'Bấm vào Vua: các ô đi được **không có hàng 3** vì Xe đen đang khống chế. **Không được tự đưa Vua vào ô bị chiếu.** Hãy đi thử 1 nước.', { marks: [bad('d3', 'e3', 'f3')] }),
    quiz(CHECK_ROOK, 'Khi bị chiếu, bạn có thể đi quân khác (không liên quan) không?', ['Không, phải thoát chiếu', 'Được'], 0, 'Đúng! Bạn phải **thoát chiếu ngay**, bằng 1 trong 3 cách vừa học.', { view: 'black' }),
  ],
};

const L32 = {
  id: '3.2', title: 'Chiếu hết và hòa cờ',
  steps: [
    info('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Nếu bị chiếu mà **không có cách nào thoát** thì đó là **chiếu hết**. Ván cờ kết thúc và bên chiếu hết **thắng**.\nVua phe {B} đang bị kẹt sau 3 Tốt của chính mình.'),
    move('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'mate', 'Hãy tìm **nước chiếu hết**! Gợi ý: đưa Xe lên hàng 8.', { wrong: 'Chưa chiếu hết. Hãy thử đưa Xe lên hàng 8.', success: 'Chiếu hết! Vua đen không thể ăn Xe, không thể chặn, và không còn ô nào để chạy.' }),
    move('7k/5K2/8/8/8/8/8/6Q1 w - - 0 1', 'mate', 'Một thế chiếu hết khác với **Hậu và Vua**. Hậu cần được Vua **bảo vệ** thì Vua đối phương mới không ăn được. Hãy tìm nước chiếu hết!', { wrong: 'Chưa chiếu hết. Hãy thử đặt Hậu sát Vua phe {B}, ở chỗ Vua của bạn bảo vệ.', success: 'Chiếu hết! Hậu được Vua bảo vệ nên Vua đối phương hết đường.' }),
    info('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', '**Bí** là một kiểu **hòa**: đến lượt bạn, Vua **không bị chiếu** nhưng **không có nước đi hợp lệ nào**.\nVua phe {B} ở h8 không bị chiếu, nhưng mọi ô xung quanh đều bị khống chế. Ván cờ **hòa**!'),
    move('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'mate', 'Cẩn thận! Khi hơn quân, **đừng làm đối phương bị bí** kẻo thành hòa. Hãy tìm nước **chiếu hết**.', {
      stalemateSay: 'Bí rồi! Vua đen không bị chiếu nhưng hết nước đi, ván cờ **hòa**. Hãy thử lại.', wrong: 'Chưa chiếu hết. Hãy thử nước khác.', success: 'Hay lắm! Bạn chiếu hết thay vì làm hòa.',
    }),
    quiz('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'Vua **không bị chiếu** nhưng **hết nước đi hợp lệ**. Kết quả là gì?', ['Hòa', 'Thua', 'Thắng'], 0, 'Đúng! Đó là **bí**, ván cờ hòa.'),
    info(START, 'Ván cờ còn **hòa** khi: hai bên **đồng ý hòa**; thế cờ **lặp lại 3 lần**; **50 nước** liên tiếp không ai ăn quân hay đi Tốt; hoặc **không đủ quân** để chiếu hết.'),
  ],
};

const CASTLE_FEN = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
const L33 = {
  id: '3.3', title: 'Nhập thành',
  steps: [
    info(CASTLE_FEN, '**Nhập thành** là nước đi đặc biệt: đi **Vua và Xe cùng lúc** để Vua được an toàn và Xe ra giữa bàn.\nVua đi **2 ô** về phía Xe, rồi Xe nhảy sang **bên kia** của Vua.'),
    move(CASTLE_FEN, ['e1g1'], '**Nhập thành gần** (bên cánh Vua): bấm vào Vua, rồi bấm ô **g1**.', { marks: [target('g1')], wrong: 'Hãy bấm vào Vua rồi chọn ô **g1** (ô vàng).', success: 'Nhập thành thành công! Vua về g1, Xe nhảy sang f1.' }),
    move(CASTLE_FEN, ['e1c1'], '**Nhập thành xa** (bên cánh Hậu): bấm vào Vua, rồi bấm ô **c1**.', { marks: [target('c1')], wrong: 'Hãy bấm vào Vua rồi chọn ô **c1** (ô vàng).', success: 'Tuyệt! Vua về c1, Xe nhảy sang d1.' }),
    info(CASTLE_FEN, '**Điều kiện** để nhập thành:\n• Vua và Xe đó **chưa từng di chuyển**.\n• **Không có quân nào** nằm giữa Vua và Xe.\n• Vua **không đang bị chiếu**, và không đi **qua** hay **đến** ô đang bị tấn công.'),
    quiz(CASTLE_FEN, 'Vua có thể nhập thành khi đang **bị chiếu** không?', ['Không', 'Có'], 0, 'Đúng! Đang bị chiếu thì **không** được nhập thành.'),
  ],
};

const EP_FEN = '8/8/8/4Pp2/8/8/8/8 w - f6 0 1';
const L34 = {
  id: '3.4', title: 'Bắt Tốt qua đường',
  steps: [
    info(EP_FEN, 'Đây là nước đi đặc biệt hiếm gặp. Tốt phe {B} vừa đi **2 ô** từ f7 xuống f5 và đứng **ngay cạnh** Tốt e5.\nNếu nó chỉ đi 1 ô (xuống f6), Tốt e5 đã ăn được. Luật cho phép bạn **ăn như thể nó chỉ đi 1 ô** — nhưng chỉ ngay **lượt kế tiếp**.', { marks: [target('f6')] }),
    move(EP_FEN, ['e5f6'], 'Hãy **bắt Tốt qua đường**: bấm Tốt e5, rồi bấm ô **f6**.', { marks: [target('f6')], wrong: 'Hãy dùng Tốt e5 đi chéo sang ô **f6**.', success: 'Bắt Tốt qua đường thành công! Tốt đen ở f5 đã bị ăn.' }),
    quiz(EP_FEN, 'Khi nào được **bắt Tốt qua đường**?', ['Ngay lượt kế tiếp, sau khi Tốt đối phương vừa đi 2 ô', 'Bất cứ lúc nào', 'Chỉ cuối ván'], 0, 'Chính xác! Nếu bỏ lỡ lượt đó, quyền này **mất**.'),
  ],
};

const L35 = {
  id: '3.5', title: 'Phong cấp',
  steps: [
    info('8/4P3/8/8/8/8/8/8 w - - 0 1', 'Khi **Tốt đến hàng cuối** bàn cờ (hàng 8 với phe đi trước), nó được **phong cấp**: biến thành **Hậu, Xe, Tượng hoặc Mã** tùy bạn chọn (không được giữ nguyên Tốt hay làm Vua).', { marks: [target('e8')] }),
    move('8/4P3/8/8/8/8/8/8 w - - 0 1', ['e7e8'], 'Đẩy Tốt lên ô **e8** rồi chọn quân bạn muốn. Hầu hết người chơi chọn **Hậu** vì Hậu mạnh nhất.', { marks: [target('e8')], wrong: 'Hãy đẩy Tốt lên ô **e8**.', success: 'Phong cấp thành công! Một Tốt nhỏ bé đã thành quân mạnh.' }),
    quiz('8/4P3/8/8/8/8/8/8 w - - 0 1', 'Thường thì nên phong cấp Tốt thành quân nào?', ['Hậu', 'Vua', 'Giữ nguyên Tốt'], 0, 'Đúng! **Hậu** mạnh nhất nên hầu như luôn được chọn.'),
  ],
};

/* ------------------------------------------------------------------ */
/* Chương 4: Khai cuộc vỡ lòng                                         */
/* ------------------------------------------------------------------ */

const L41 = {
  id: '4.1', title: 'Ba nguyên tắc khai cuộc',
  steps: [
    info(START, '**Khai cuộc** là giai đoạn đầu của ván cờ. Bạn chỉ cần nhớ **3 nguyên tắc**.\n**1. Kiểm soát trung tâm:** 4 ô giữa bàn (**d4, e4, d5, e5**) rất quan trọng, quân đứng đó đi được nhiều hướng. Hãy đẩy Tốt giữa lên trước.', { marks: [zone('d4', 'e4', 'd5', 'e5')] }),
    move(START, ['e2e4', 'd2d4'], 'Thử nào: đẩy **Tốt e2 lên e4** (hoặc Tốt d2 lên d4) để chiếm trung tâm.', { marks: [target('e4', 'd4')], wrong: 'Hãy đẩy Tốt e2 hoặc d2 lên 2 ô (ô vàng).', success: 'Tốt giữa chiếm trung tâm và mở đường cho Tượng và Hậu.' }),
    info(AFTER_E4_E5, '**2. Đưa quân nhẹ ra:** **Mã và Tượng** nên ra khỏi hàng đầu sớm để tham gia trận đấu. Đừng để chúng ngủ ở nhà!', { marks: [zone('b1', 'g1', 'c1', 'f1')] }),
    move(AFTER_E4_E5, ['g1f3', 'b1c3', 'f1c4'], 'Hãy đưa một **Mã** hoặc một **Tượng** ra ngoài.', { marks: [target('f3', 'c3', 'c4')], wrong: 'Hãy đưa Mã (g1 hoặc b1) hoặc Tượng f1 ra ngoài (ô vàng).', success: 'Quân nhẹ đã vào trận!' }),
    info(ITALIAN, '**3. Nhập thành sớm:** cất Vua vào góc an toàn và đưa Xe ra giữa. Ở thế cờ này, các ô giữa Vua và Xe đã trống nên bạn có thể nhập thành.', { marks: [zone('e1', 'h1')] }),
    move(ITALIAN, ['e1g1'], 'Hãy **nhập thành**: bấm Vua rồi bấm ô **g1**.', { marks: [target('g1')], wrong: 'Hãy bấm Vua rồi chọn ô **g1**.', success: 'Vua đã an toàn! Đó là nguyên tắc thứ ba.' }),
    quiz(START, 'Ba nguyên tắc khai cuộc là: kiểm soát trung tâm, đưa quân nhẹ ra, và ...?', ['Nhập thành sớm', 'Đưa Hậu ra thật sớm', 'Đẩy hết Tốt lên'], 0, 'Chính xác! **Trung tâm — quân nhẹ — nhập thành.**'),
  ],
};

const L42 = {
  id: '4.2', title: 'Khai cuộc Ý',
  steps: [
    info(START, '**Khai cuộc Ý** là khai cuộc đẹp, dễ học và rất hợp với người mới.\nBạn đi quân phe **{W}**, đối thủ đi theo kịch bản. Mỗi nước đi đều có **lý do**, hãy đọc kỹ nhé! Ô **vàng** sẽ chỉ nước tiếp theo.'),
    sequence(START, [
      { me: 'e2e4', say: 'Tốt e4 chiếm trung tâm và mở đường cho Tượng và Hậu.', reply: 'e7e5', replySay: 'Phe {B} cũng chiếm trung tâm bằng Tốt e5.' },
      { me: 'g1f3', say: 'Mã ra f3: tấn công Tốt e5 và chuẩn bị nhập thành.', reply: 'b8c6', replySay: 'Mã c6 bảo vệ Tốt e5.' },
      { me: 'f1c4', say: 'Tượng c4 nhắm vào ô **f7**, ô yếu nhất của phe đối diện.', reply: 'f8c5', replySay: 'Phe {B} cũng đưa Tượng ra c5.' },
      { me: 'e1g1', say: '**Nhập thành!** Vua an toàn, Xe ra giữa bàn.', reply: 'g8f6', replySay: 'Mã f6 phát triển và canh trung tâm.' },
      { me: 'd2d3', say: 'Tốt d3 giữ vững Tốt e4 và mở đường cho Tượng c1.', reply: 'd7d6', replySay: 'Tốt d6 giữ Tốt e5 chắc chắn.' },
    ], 'Hãy chơi **khai cuộc Ý** theo các ô **vàng**: bấm quân rồi bấm ô đích.', { success: 'Bạn vừa chơi xong **khai cuộc Ý**: chiếm trung tâm, đưa quân nhẹ ra và nhập thành. Đủ cả 3 nguyên tắc!' }),
    quiz(ITALIAN, 'Tượng c4 trong khai cuộc Ý đang **nhắm vào ô nào**?', ['f7', 'a7', 'h7'], 0, 'Đúng! **f7** là ô yếu nhất, vì chỉ có Vua bảo vệ.'),
  ],
};

const L43 = {
  id: '4.3', title: 'Chiếu hết kẻ mới',
  steps: [
    info(START, '**Chiếu hết kẻ mới** là cái bẫy nhanh nhất: chỉ **4 nước** là chiếu hết! Hãy biết để **dùng**, và quan trọng hơn là để **không mắc bẫy**.'),
    sequence(START, [
      { me: 'e2e4', reply: 'e7e5' },
      { me: 'f1c4', reply: 'b8c6' },
      { me: 'd1h5', reply: 'g8f6', replySay: 'Đối thủ mắc bẫy! Mã f6 trông bình thường nhưng bỏ ngỏ ô f7.' },
      { me: 'h5f7', say: 'Hậu ăn **f7** và **chiếu hết**! Hậu được Tượng c4 bảo vệ nên Vua không ăn lại được.' },
    ], 'Hãy thử bẫy này: đi theo các ô **vàng**. Phe đối diện sẽ đi sai!', { success: 'Chiếu hết sau 4 nước! Nhưng đừng mong đối thủ nào cũng mắc bẫy nhé.' }),
    move(SCHOLAR_DEFEND, 'any', 'Bây giờ bạn cầm quân **{B}**. Đối thủ vừa đưa Hậu ra **h5**, nhắm vào Tốt **f7**. Hãy chọn một nước đi để **không bị chiếu hết**!', {
      view: 'black', avoidMate: true, success: 'Phòng thủ tốt! Đối thủ không còn chiếu hết được. Cách thường dùng: đuổi Hậu bằng g6, hoặc bảo vệ f7 bằng Hậu (Qe7) hay Mã (Nh6).',
      mateSay: 'Nước đó cho đối phương **chiếu hết ngay** ở f7! Hãy xem lại và thử cách khác.',
    }),
    quiz(SCHOLAR_DEFEND, 'Cách tốt nhất để tránh bẫy chiếu hết kẻ mới là?', ['Bảo vệ ô f7 hoặc đuổi Hậu đi', 'Đưa Hậu ra thật sớm', 'Phớt lờ Hậu đối phương'], 0, 'Đúng! Luôn để ý **ô f7** (và f2) trong những nước đầu.', { view: 'black' }),
  ],
};

const L44 = {
  id: '4.4', title: 'Những lỗi hay gặp',
  steps: [
    info(START, 'Ai mới chơi cũng hay mắc vài lỗi. Hãy cùng ôn nhanh để tránh chúng!'),
    quiz(START, 'Đi **cùng một quân** nhiều lần trong khai cuộc thì sao?', ['Lãng phí thời gian, nên đưa quân khác ra', 'Rất tốt', 'Bắt buộc'], 0, 'Đúng! Mỗi nước đi nên **đưa thêm một quân** vào trận.'),
    quiz(START, 'Đưa **Hậu** ra quá sớm nguy hiểm vì...', ['Dễ bị quân nhỏ đuổi và mất thời gian', 'Hậu không đi được', 'Không có gì nguy hiểm'], 0, 'Chính xác! Hậu quý, nên hãy đưa quân nhẹ ra trước.'),
    quiz(START, 'Trước khi đi một quân, bạn nên tự hỏi điều gì?', ['Quân này (hoặc quân khác) có bị ăn mất không?', 'Quân này màu gì?', 'Mình đã đi bao nhiêu nước?'], 0, 'Đúng! Luôn **kiểm tra an toàn** trước khi đi.'),
    quiz(START, 'Một quân bị tấn công mà **không được bảo vệ** thì...', ['Có thể bị mất không', 'Luôn an toàn', 'Tự biến mất'], 0, 'Đúng! Hãy **bảo vệ** hoặc **di chuyển** quân đó.'),
    info(START, '**Chúc mừng!** Bạn đã học xong phần vỡ lòng: bàn cờ, các quân, cách đi và ăn, luật đặc biệt và khai cuộc.\nBây giờ hãy thử sức: vào menu, chọn **Chơi với máy** và bắt đầu ở **cấp 1**!'),
  ],
};

export const CHAPTERS = [
  { id: 1, title: 'Chương 1 · Làm quen', lessons: [L11, L12, L13] },
  { id: 2, title: 'Chương 2 · Cách đi và cách ăn', lessons: [L21, L22, L23, L24, L25, L26, L27] },
  { id: 3, title: 'Chương 3 · Luật đặc biệt', lessons: [L31, L32, L33, L34, L35] },
  { id: 4, title: 'Chương 4 · Khai cuộc vỡ lòng', lessons: [L41, L42, L43, L44] },
];
