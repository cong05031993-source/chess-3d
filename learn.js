// learn.js
// Chạy các bài học trong lessons.js trên bàn cờ 3D: hiển thị lời giải thích, đánh dấu ô,
// kiểm tra người học bấm / đi quân đúng chưa, đưa gợi ý và lưu tiến độ.
// Game3D (game3d.js) cung cấp bàn cờ; file này chỉ lo phần "dạy".

import { Chess, squareIndex, squareName } from './chessEngine.js?v=5';
import { CHAPTERS } from './lessons.js?v=5';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PIECE_VN = { k: 'Vua', q: 'Hậu', r: 'Xe', b: 'Tượng', n: 'Mã', p: 'Tốt' };
const INTERACTIVE = new Set(['tapSquare', 'tapPiece', 'place', 'explore', 'move', 'sequence', 'capture']);
const ELEVATION = { top: 85, default: 60, low: 35 };
const moveStr = (from, to) => squareName(from) + squareName(to);

export class Learner {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.lesson = null;
    this.index = 0;
    this.token = 0; // tăng mỗi khi vào bước mới, để hủy các tác vụ bất đồng bộ của bước cũ
    this.done = false;
    this.st = {}; // trạng thái riêng của bước hiện tại
    this.busyMove = false;
    this.lessons = [];
    for (const ch of CHAPTERS) for (const l of ch.lessons) this.lessons.push({ ...l, chapter: ch });
    this.bind();
  }

  get step() { return this.lesson.steps[this.index]; }

  /* ---------------- Sự kiện giao diện ---------------- */

  bind() {
    $('lessonPrev').addEventListener('click', () => this.prev());
    $('lessonNext').addEventListener('click', () => this.next());
    $('lessonHint').addEventListener('click', () => this.hint());
    $('lessonRetry').addEventListener('click', () => this.enterStep());
    $('lessonSkip').addEventListener('click', () => this.next(true));
    $('lessonList').addEventListener('click', () => this.openList());
    $('lessonsBack').addEventListener('click', () => { $('lessons').hidden = true; this.game.openMenu(); });
    $('lessonsContinue').addEventListener('click', () => this.startFromList(this.resumeId()));
    $('lessonDoneNext').addEventListener('click', () => { const n = this.nextLessonId(); if (n) this.game.startLearn(n); else this.openList(); });
    $('lessonDoneList').addEventListener('click', () => this.openList());
    $('lessonDoneAi').addEventListener('click', () => this.game.openMenu());
  }

  /* ---------------- Danh sách bài ---------------- */

  doneMap() { return this.game.prefs.learnDone || (this.game.prefs.learnDone = {}); }

  resumeId() {
    const done = this.doneMap();
    const last = this.game.prefs.learnLast;
    if (last && this.lessons.some((l) => l.id === last) && !done[last]) return last;
    const next = this.lessons.find((l) => !done[l.id]);
    return (next || this.lessons[0]).id;
  }

  nextLessonId() {
    if (!this.lesson) return null;
    const i = this.lessons.findIndex((l) => l.id === this.lesson.id);
    return this.lessons[i + 1] ? this.lessons[i + 1].id : null;
  }

  openList() {
    const body = $('lessonsBody');
    const done = this.doneMap();
    body.innerHTML = '';
    for (const ch of CHAPTERS) {
      const h = document.createElement('h3');
      h.textContent = ch.title;
      body.appendChild(h);
      for (const l of ch.lessons) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lesson-item';
        b.dataset.id = l.id;
        b.innerHTML = `<span class="li-no">${l.id}</span><span class="li-title">${l.title}</span><span class="li-state">${done[l.id] ? '✓' : ''}</span>`;
        if (done[l.id]) b.classList.add('done');
        b.addEventListener('click', () => this.startFromList(l.id));
        body.appendChild(b);
      }
    }
    const total = this.lessons.length;
    const count = this.lessons.filter((l) => done[l.id]).length;
    $('lessonsProgress').textContent = `Đã hoàn thành ${count}/${total} bài`;
    this.game.menuOpen = true;
    this.game.closeMenuView();
    $('lessons').hidden = false;
  }

  startFromList(id) {
    $('lessons').hidden = true;
    this.game.startLearn(id);
  }

  /* ---------------- Vào / ra bài học ---------------- */

  startLesson(id) {
    this.lesson = this.lessons.find((l) => l.id === id) || this.lessons[0];
    this.index = 0;
    this.active = true;
    this.game.prefs.learnLast = this.lesson.id;
    this.game.savePrefs();
    $('lessonTitle').textContent = `Bài ${this.lesson.id}: ${this.lesson.title}`;
    $('lessonDone').hidden = true;
    this.enterStep();
  }

  stop() {
    this.active = false;
    this.token++;
    this.game.setLessonMarks([]);
  }

  /* ---------------- Hiển thị ---------------- */

  fmt(text, vars = {}) {
    const g = this.game;
    return String(text)
      .replace(/\{(sq|say|n|left)\}/g, (m, k) => (k in vars ? vars[k] : m))
      .replace(/\{W\}/g, g.teamName('w'))
      .replace(/\{B\}/g, g.teamName('b'))
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\n/g, '<br>');
  }

  say(msg, kind = '') {
    const el = $('lessonFeedback');
    el.className = `feedback ${kind}`;
    el.innerHTML = this.fmt(msg);
  }

  setText(vars) { $('lessonText').innerHTML = this.fmt(this.step.text, vars); }

  stepMarks(extra = []) {
    const list = [];
    for (const m of [...(this.step.marks || []), ...extra]) for (const s of m.squares) list.push({ sq: squareIndex(s), kind: m.kind });
    return list;
  }

  syncControls() {
    const st = this.step;
    const n = this.lesson.steps.length;
    $('lessonStepNo').textContent = `${this.index + 1}/${n}`;
    $('lessonBar').style.width = `${((this.index + (this.done ? 1 : 0)) / n) * 100}%`;
    $('lessonPrev').disabled = this.index === 0;
    $('lessonNext').disabled = !(this.done || st.type === 'info');
    $('lessonNext').textContent = this.index === n - 1 ? 'Hoàn thành ✓' : 'Tiếp ▶';
    $('lessonNext').classList.toggle('pulse', this.done || st.type === 'info');
    $('lessonHint').disabled = st.type === 'info' || this.done;
    $('lessonSkip').hidden = st.type === 'info' || this.done;
  }

  async applyCamera(st, token) {
    const g = this.game;
    const t0 = Date.now();
    while (g.viewBusy && Date.now() - t0 < 1500) await sleep(40);
    if (token !== this.token) return;
    g.animateCamera({
      theta: st.view === 'black' ? Math.PI : 0,
      phi: ((90 - ELEVATION[st.camera || 'default']) * Math.PI) / 180,
      focus: true,
    }, 800);
  }

  boardActive() {
    return this.active && INTERACTIVE.has(this.step.type) && !this.done && !this.busyMove;
  }

  /* ---------------- Vào một bước ---------------- */

  async enterStep() {
    const my = ++this.token;
    const g = this.game;
    const st = this.step;
    this.done = false;
    this.st = {};
    this.busyMove = false;
    $('lessonDone').hidden = true;
    $('lessonBody').hidden = false;
    this.say('');
    $('lessonQuiz').innerHTML = '';

    g.loadPosition(st.fen);
    this.userColor = g.chess.turn;
    g.setLessonMarks(this.stepMarks());
    if (st.showMoves) g.demoSelect(squareIndex(st.showMoves));
    this.applyCamera(st, my);

    switch (st.type) {
      case 'tapSquare': this.st.i = 0; this.setText({ sq: st.tasks[0] }); break;
      case 'tapPiece': this.st.i = 0; this.setText({ say: st.tasks[0].say }); break;
      case 'place':
        this.st.left = st.items.map(([s, type, color]) => ({ sq: squareIndex(s), name: s, type, color }));
        this.st.wrong = 0;
        this.setText();
        this.say(`Còn ${this.st.left.length} quân cần đặt.`);
        break;
      case 'explore': this.st.moves = 0; this.setText({ n: st.need }); break;
      case 'quiz': this.setText(); this.renderQuiz(); break;
      case 'sequence': this.st.i = 0; this.setText(); this.guide(); break;
      case 'capture': this.setText(); this.say(`Còn ${this.enemies()} quân cần ăn.`); break;
      default: this.setText();
    }
    this.syncControls();
    if (st.demo) await this.runDemo(st.demo, my);
  }

  async runDemo(list, my) {
    for (const [from, to] of list) {
      await sleep(600);
      if (my !== this.token) return;
      await this.game.play(squareIndex(from), squareIndex(to));
    }
  }

  enemies() {
    return this.game.chess.board.filter((p) => p && p.color !== this.userColor).length;
  }

  /* ---------------- Hoàn thành / chuyển bước ---------------- */

  complete(msg) {
    this.done = true;
    this.game.deselect(false);
    this.game.hint = null;
    this.game.refreshMarkers();
    this.say(msg || this.step.success || 'Chính xác!', 'ok');
    this.game.audio.play('promote');
    this.syncControls();
  }

  wrong(msg) {
    this.say(msg, 'bad');
    this.game.audio.play('error');
  }

  next(skip = false) {
    if (!this.active) return;
    if (!skip && !(this.done || this.step.type === 'info')) return;
    if (this.index >= this.lesson.steps.length - 1) { this.finishLesson(); return; }
    this.index++;
    this.enterStep();
  }

  prev() {
    if (!this.active || this.index === 0) return;
    this.index--;
    this.enterStep();
  }

  finishLesson() {
    this.token++;
    this.doneMap()[this.lesson.id] = true;
    this.game.savePrefs();
    this.game.setLessonMarks([]);
    $('lessonBody').hidden = true;
    $('lessonDone').hidden = false;
    $('lessonBar').style.width = '100%';
    const n = this.nextLessonId();
    $('lessonDoneTitle').textContent = `Hoàn thành bài ${this.lesson.id}: ${this.lesson.title}`;
    $('lessonDoneText').textContent = n
      ? 'Giỏi lắm! Hãy sang bài tiếp theo, hoặc quay lại danh sách để chọn bài khác.'
      : 'Chúc mừng! Bạn đã học xong tất cả các bài. Hãy thử sức với máy ở cấp 1 nhé!';
    $('lessonDoneNext').hidden = !n;
    this.game.audio.play('win');
  }

  /* ---------------- Câu hỏi trắc nghiệm ---------------- */

  renderQuiz() {
    const st = this.step;
    const box = $('lessonQuiz');
    box.innerHTML = '';
    st.options.forEach((opt, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      b.innerHTML = this.fmt(opt);
      b.addEventListener('click', () => this.answer(i, b));
      box.appendChild(b);
    });
  }

  answer(i, btn) {
    if (this.done) return;
    const st = this.step;
    if (i === st.answer) {
      btn.classList.add('right');
      for (const b of $('lessonQuiz').children) b.disabled = true;
      this.complete(st.explain);
    } else {
      btn.classList.add('wrong');
      btn.disabled = true;
      this.wrong('Chưa đúng, thử lại nhé!');
    }
  }

  /* ---------------- Bấm vào ô / quân ---------------- */

  /** Trả về true nếu lượt bấm đã được bước hiện tại xử lý (không cần chọn quân như thường). */
  onSquare(sq) {
    if (!this.active || this.done) return false;
    const st = this.step;
    const g = this.game;
    if (st.type === 'tapSquare') {
      const want = st.tasks[this.st.i];
      if (sq === squareIndex(want)) {
        g.audio.play('select');
        this.st.i++;
        this.st.wrong = 0;
        g.setLessonMarks([...this.stepMarks(), { sq, kind: 'good' }]);
        if (this.st.i >= st.tasks.length) this.complete('Giỏi lắm! Bạn đọc tọa độ rất tốt.');
        else {
          this.setText({ sq: st.tasks[this.st.i] });
          this.say(`Đúng rồi! (${this.st.i}/${st.tasks.length})`, 'ok');
        }
      } else {
        this.st.wrong = (this.st.wrong || 0) + 1;
        this.wrong(`Đó là ô **${squareName(sq)}**. Hãy tìm ô **${want}**.`);
        if (this.st.wrong >= 2) g.setLessonMarks([...this.stepMarks(), { sq: squareIndex(want), kind: 'target' }]);
      }
      return true;
    }
    if (st.type === 'tapPiece') {
      const task = st.tasks[this.st.i];
      if (sq === squareIndex(task.sq)) {
        g.audio.play('select');
        this.st.i++;
        g.setLessonMarks([...this.stepMarks(), { sq, kind: 'good' }]);
        if (this.st.i >= st.tasks.length) this.complete('Tuyệt vời! Bạn nhận ra tất cả các quân.');
        else {
          this.setText({ say: st.tasks[this.st.i].say });
          this.say(`Đúng rồi! (${this.st.i}/${st.tasks.length})`, 'ok');
        }
      } else {
        const p = g.chess.board[sq];
        this.wrong(p ? `Đó là **${PIECE_VN[p.type]}**. Hãy tìm quân **${task.say}**.` : `Ô **${squareName(sq)}** đang trống. Hãy tìm quân **${task.say}**.`);
      }
      return true;
    }
    if (st.type === 'place') {
      if (g.chess.board[sq]) { this.wrong(`Ô **${squareName(sq)}** đã có quân rồi.`); return true; }
      const idx = this.st.left.findIndex((it) => it.sq === sq);
      if (idx < 0) {
        this.st.wrong++;
        this.wrong(`Ô **${squareName(sq)}** chưa phải chỗ đứng của quân này. Thử lại nhé!`);
        if (this.st.wrong >= 2) g.setLessonMarks([...this.stepMarks(), ...this.st.left.map((it) => ({ sq: it.sq, kind: 'target' }))]);
        return true;
      }
      const it = this.st.left.splice(idx, 1)[0];
      g.chess.put(sq, { type: it.type, color: it.color });
      g.spawnPiece(it.type, it.color, sq);
      this.st.wrong = 0;
      g.setLessonMarks(this.stepMarks());
      if (!this.st.left.length) this.complete(this.step.success || 'Đặt xong rồi!');
      else this.say(`Đúng chỗ rồi! Còn ${this.st.left.length} quân cần đặt.`, 'ok');
      return true;
    }
    return false;
  }

  /* ---------------- Đi quân ---------------- */

  /** Giả lập một nước để biết kết quả: 'checkmate' | 'stalemate' | 'ok' | 'illegal'. */
  simulate(from, to, promo) {
    const tmp = new Chess();
    tmp.load(this.game.chess.fen());
    if (!tmp.move(from, to, promo)) return 'illegal';
    return tmp.status().result || 'ok';
  }

  /** Sau nước đi của người học, có nước nào của đối phương chiếu hết ngay không? */
  mateReply(from, to, promo) {
    const tmp = new Chess();
    tmp.load(this.game.chess.fen());
    if (!tmp.move(from, to, promo)) return null;
    const fen = tmp.fen();
    for (const m of tmp.allLegalMoves()) {
      const t2 = new Chess();
      t2.load(fen);
      const promoPiece = m.promotion || 'q';
      t2.move(m.from, m.to, promoPiece);
      if (t2.status().result === 'checkmate') return { from: m.from, to: m.to, promotion: promoPiece };
    }
    return null;
  }

  async handleMove(from, to, promo = 'q') {
    if (this.busyMove || !this.active || this.done) return;
    const my = this.token;
    this.busyMove = true;
    try {
      const st = this.step;
      const g = this.game;
      const key = moveStr(from, to);

      if (st.type === 'explore' || st.type === 'capture') {
        await g.play(from, to, promo);
        g.chess.setTurn(this.userColor);
        if (my !== this.token) return;
        if (st.type === 'explore') {
          this.st.moves++;
          if (this.st.moves >= st.need) this.complete(st.success || 'Rất tốt! Bạn đã đi thử thành công.');
          else this.say(`Đã đi ${this.st.moves}/${st.need} lần. Đi tiếp nhé!`, 'ok');
        } else {
          this.st.moves = (this.st.moves || 0) + 1;
          const left = this.enemies();
          if (!left) this.complete(st.success || 'Xuất sắc! Bạn đã ăn hết các quân đối phương.');
          else this.say(`Ăn được rồi! Còn ${left} quân cần ăn.`, 'ok');
        }
        return;
      }

      if (st.type === 'sequence') {
        const exp = st.moves[this.st.i];
        if (![].concat(exp.me).includes(key)) {
          g.deselect();
          this.wrong(exp.wrong || 'Hãy đi theo nước gợi ý ở ô **vàng** nhé.');
          return;
        }
        await g.play(from, to, promo);
        if (my !== this.token) return;
        let msg = exp.say || '';
        if (exp.reply) {
          await sleep(650);
          if (my !== this.token) return;
          await g.play(squareIndex(exp.reply.slice(0, 2)), squareIndex(exp.reply.slice(2, 4)), exp.reply[4] || 'q');
          if (exp.replySay) msg += `${msg ? '\n' : ''}${exp.replySay}`;
        }
        this.st.i++;
        if (this.st.i >= st.moves.length) this.complete(st.success || msg);
        else { if (msg) this.say(msg, 'ok'); this.guide(); }
        return;
      }

      if (st.type === 'move') {
        const ac = st.accept;
        let verdict;
        if (ac === 'mate') {
          const res = this.simulate(from, to, promo);
          verdict = res === 'checkmate' ? 'ok' : res === 'stalemate' ? 'stalemate' : 'wrong';
        } else if (st.avoidMate) {
          const reply = this.mateReply(from, to, promo);
          verdict = reply ? 'mate' : 'ok';
          this.st.reply = reply;
        } else if (ac === 'any' || ac.includes(key)) verdict = 'ok';
        else verdict = 'wrong';

        if (verdict === 'wrong') {
          g.deselect();
          this.wrong(st.wrong || 'Chưa đúng yêu cầu của bước này, hãy thử nước khác nhé.');
          return;
        }
        await g.play(from, to, promo);
        if (my !== this.token) return;
        if (verdict === 'ok') { this.complete(st.success); return; }
        // Bẫy: cho người học thấy hậu quả rồi cho làm lại
        if (verdict === 'mate' && this.st.reply) {
          await sleep(600);
          if (my !== this.token) return;
          await g.play(this.st.reply.from, this.st.reply.to, this.st.reply.promotion);
        }
        this.wrong(verdict === 'mate' ? (st.mateSay || 'Nước đó dẫn tới bị chiếu hết!') : (st.stalemateSay || 'Nước đó làm ván cờ hòa!'));
        await sleep(2200);
        if (my === this.token) this.enterStep();
      }
    } finally {
      this.busyMove = false;
    }
  }

  /** Đánh dấu nước tiếp theo trong bài chơi theo kịch bản. */
  guide() {
    const st = this.step;
    const exp = st.moves[this.st.i];
    if (!exp) return;
    const first = [].concat(exp.me)[0];
    this.game.setLessonMarks([...this.stepMarks(), { sq: squareIndex(first.slice(0, 2)), kind: 'target' }, { sq: squareIndex(first.slice(2, 4)), kind: 'target' }]);
  }

  /* ---------------- Gợi ý ---------------- */

  hint() {
    if (!this.active || this.done) return;
    const st = this.step;
    const g = this.game;
    const show = (from, to) => { g.hint = { from: squareIndex(from), to: squareIndex(to) }; g.refreshMarkers(); };
    switch (st.type) {
      case 'tapSquare':
        g.setLessonMarks([...this.stepMarks(), { sq: squareIndex(st.tasks[this.st.i]), kind: 'target' }]);
        this.say('Ô được tô vàng chính là ô cần tìm.', 'ok');
        break;
      case 'tapPiece':
        g.setLessonMarks([...this.stepMarks(), { sq: squareIndex(st.tasks[this.st.i].sq), kind: 'target' }]);
        this.say('Quân cần tìm đang đứng trên ô tô vàng.', 'ok');
        break;
      case 'place':
        g.setLessonMarks([...this.stepMarks(), ...this.st.left.map((it) => ({ sq: it.sq, kind: 'target' }))]);
        this.say('Các ô tô vàng là chỗ cần đặt quân.', 'ok');
        break;
      case 'quiz': {
        const wrongs = [...$('lessonQuiz').children].filter((b, i) => i !== st.answer && !b.disabled);
        if (wrongs.length > 1) { wrongs[0].disabled = true; wrongs[0].classList.add('wrong'); }
        this.say('Mình đã loại bớt một đáp án sai. Đọc lại phần giải thích phía trên nhé!', 'ok');
        break;
      }
      case 'move': {
        if (Array.isArray(st.accept)) show(st.accept[0].slice(0, 2), st.accept[0].slice(2, 4));
        else this.say('Hãy thử các nước đi của quân chủ lực: bấm vào quân để xem ô có thể đến.', 'ok');
        break;
      }
      case 'sequence': {
        const first = [].concat(st.moves[this.st.i].me)[0];
        show(first.slice(0, 2), first.slice(2, 4));
        break;
      }
      case 'capture': {
        const mv = g.chess.allLegalMoves().find((m) => m.captured);
        if (mv) { g.hint = { from: mv.from, to: mv.to }; g.refreshMarkers(); }
        break;
      }
      default:
        this.say('Bấm vào quân rồi bấm vào ô có chấm xanh để đi nhé.', 'ok');
    }
  }
}
