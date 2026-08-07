/* ============================================================
 * 展开图解码 · game-net.js
 * 判断哪张平面展开图能折成立方体
 * ============================================================ */
'use strict';

const Net = {
  round: 1, total: 6, score: 0,
  correctIdx: -1, options: [], locked: false,

  /* 正方体 11 种展开图（行, 列 坐标） */
  correctNets: [
    { cells: [[0, 1], [1, 0], [1, 1], [1, 2], [1, 3], [2, 1]], type: '1-4-1 型' },
    { cells: [[0, 1], [1, 0], [1, 1], [1, 2], [1, 3], [2, 2]], type: '1-4-1 型' },
    { cells: [[0, 1], [1, 0], [1, 1], [1, 2], [1, 3], [2, 3]], type: '1-4-1 型' },
    { cells: [[0, 2], [1, 0], [1, 1], [1, 2], [1, 3], [2, 2]], type: '1-4-1 型' },
    { cells: [[0, 2], [1, 0], [1, 1], [1, 2], [1, 3], [2, 1]], type: '1-4-1 型' },
    { cells: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [2, 0]], type: '1-4-1 型' },
    { cells: [[0, 0], [0, 1], [1, 0], [1, 1], [1, 2], [2, 2]], type: '2-3-1 型' },
    { cells: [[0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0]], type: '2-3-1 型' },
    { cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 1], [2, 2]], type: '2-2-2 型' },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [1, 3]], type: '3-3 型' },
    { cells: [[0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2]], type: '3-3 型' }
  ],

  /* 不能折成正方体的 6 格图形 */
  wrongNets: [
    { cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], why: '4 格连成"田字"，折不出正方体' },
    { cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [2, 3]], why: '折起来会有两面重叠' },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], why: '2×3 的长条首尾相接会互相压住' },
    { cells: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]], why: '斜阶梯折起来会缺面' },
    { cells: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1], [2, 2]], why: '有两个面会挤在一起' },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 2], [2, 1]], why: '折起来缺了顶面' }
  ],

  init() {
    this.bind();
    this.newRound();
  },

  newRound() {
    const correct = this.correctNets[this.round - 1];
    const wrongs = G.sample(this.wrongNets, 3);
    this.options = G.sample(
      [{ cells: correct.cells, type: correct.type, correct: true, why: '' }]
        .concat(wrongs.map(w => ({ cells: w.cells, type: '✕ 错误', correct: false, why: w.why }))),
      4
    );
    this.correctIdx = this.options.findIndex(o => o.correct);
    this.locked = false;
    this.updateStats();
    this.render();
  },

  updateStats() {
    document.getElementById('nt-round').textContent = `第 ${this.round} / ${this.total} 题`;
    document.getElementById('nt-score').textContent = `✔ ${this.score}`;
  },

  render() {
    const box = document.getElementById('nt-options');
    box.innerHTML = '';
    this.options.forEach((opt, i) => {
      const card = document.createElement('div');
      card.className = 'opt-card';
      card.innerHTML = `<canvas width="150" height="120"></canvas><div class="label">选项 ${String.fromCharCode(65 + i)}</div>`;
      const cv = card.querySelector('canvas');
      this.drawNet(cv, opt.cells, opt.correct);
      card.addEventListener('click', () => this.pick(i, card, opt));
      box.appendChild(card);
    });
    document.getElementById('nt-msg').className = 'msg';
    document.getElementById('nt-msg').innerHTML = '';
  },

  /* 绘制展开图缩略图 */
  drawNet(cv, cells, isCorrect) {
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    let minR = 9, maxR = -9, minC = 9, maxC = -9;
    for (const [r, c] of cells) {
      minR = Math.min(minR, r); maxR = Math.max(maxR, r);
      minC = Math.min(minC, c); maxC = Math.max(maxC, c);
    }
    const nR = maxR - minR + 1, nC = maxC - minC + 1;
    const cell = Math.min((W - 20) / nC, (H - 24) / nR, 30);
    const ox = (W - nC * cell) / 2 - minC * cell;
    const oy = (H - nR * cell) / 2 - minR * cell;
    const color = isCorrect ? '#00f0ff' : '#8b93c9';
    for (const [r, c] of cells) {
      const x = ox + c * cell, y = oy + r * cell;
      ctx.fillStyle = isCorrect ? 'rgba(0,240,255,0.16)' : 'rgba(139,147,201,0.12)';
      ctx.fillRect(x, y, cell, cell);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.strokeRect(x, y, cell, cell);
      ctx.shadowBlur = 0;
    }
  },

  pick(i, card, opt) {
    if (this.locked) return;
    this.locked = true;
    const msg = document.getElementById('nt-msg');
    const cards = document.querySelectorAll('#nt-options .opt-card');
    cards.forEach(c => c.classList.add('disabled'));
    if (opt.correct) {
      this.score++;
      this.updateStats();
      SFX.win();
      card.classList.add('correct');
      msg.className = 'msg ok show';
      msg.innerHTML = `🎉 正确！这是「${opt.type}」展开图，6 个面折叠后正好围成正方体。`;
    } else {
      SFX.fail();
      card.classList.add('wrong');
      const good = this.options[this.correctIdx];
      cards[this.correctIdx].classList.add('correct');
      msg.className = 'msg err show';
      msg.innerHTML = `这不行哦——${opt.why}。<br>看，绿色那张「${good.type}」才能折成正方体。`;
    }
  },

  next() {
    SFX.click();
    if (this.round >= this.total) {
      this.round = 1;
      this.score = 0;
      const msg = document.getElementById('nt-msg');
      msg.className = 'msg info show';
      msg.innerHTML = '🏁 一轮完成！11 种正方体展开图你见过了几种？继续挑战。';
    } else {
      this.round++;
    }
    this.newRound();
  },

  bind() {
    if (this.bound) return;
    this.bound = true;
  }
};

window.Net = Net;
