/* ============================================================
 * 对称魔法镜 · game-mirror.js
 * 沿对称轴补齐另一侧，训练轴对称直觉
 * ============================================================ */
'use strict';

const Mirror = {
  canvas: null, ctx: null,
  N: 6, axis: 'v',
  puzzle: new Set(),   /* 题面格子（左/上半） */
  player: new Set(),   /* 玩家填充格子 */
  level: 0, score: 0,
  revealed: false,
  cell: 64, ox: 0, oy: 0,

  levels: [
    { N: 6, axis: 'v' }, { N: 6, axis: 'h' },
    { N: 8, axis: 'v' }, { N: 8, axis: 'h' },
    { N: 10, axis: 'v' }, { N: 10, axis: 'both' }
  ],

  init() {
    this.canvas = document.getElementById('mr-canvas');
    if (!this.canvas || !this.canvas.width) return;
    this.ctx = this.canvas.getContext('2d');
    this.bind();
    this.newPuzzle();
    this.draw();
  },

  /* 题面区域判定 */
  isPuzzleZone(r, c) {
    const half = Math.floor(this.N / 2);
    if (this.axis === 'v') return c < half;
    if (this.axis === 'h') return r < half;
    return r < half && c < half;
  },

  /* 该格的所有镜像格（含自身） */
  mirrors(r, c) {
    const { N } = this;
    if (this.axis === 'v') return [[r, N - 1 - c]];
    if (this.axis === 'h') return [[N - 1 - r, c]];
    return [[r, N - 1 - c], [N - 1 - r, c], [N - 1 - r, N - 1 - c]];
  },

  /* 全部应当被填充的格子（含题面） */
  shouldSet() {
    const s = new Set(this.puzzle);
    for (const key of this.puzzle) {
      const [r, c] = key.split(',').map(Number);
      for (const [r2, c2] of this.mirrors(r, c)) s.add(r2 + ',' + c2);
    }
    return s;
  },

  newPuzzle() {
    const { N, axis } = this.levels[this.level];
    this.N = N; this.axis = axis;
    this.puzzle.clear(); this.player.clear();
    this.revealed = false;
    /* 随机生成题面：密度随关卡提升 */
    const density = 0.22 + this.level * 0.035;
    const total = Math.floor(N * N * density * (axis === 'both' ? 0.5 : 1));
    for (let i = 0; i < total; i++) {
      let r, c, tries = 0;
      do {
        r = G.randInt(0, N - 1);
        c = G.randInt(0, N - 1);
        tries++;
      } while ((!this.isPuzzleZone(r, c) || this.puzzle.has(r + ',' + c)) && tries < 60);
      this.puzzle.add(r + ',' + c);
    }
    this.updateStats();
  },

  updateStats() {
    document.getElementById('mr-level').textContent = `第 ${this.level + 1} 关 / ${this.levels.length}`;
    document.getElementById('mr-score').textContent = `✔ ${this.score}`;
  },

  cellFromPos(mx, my) {
    const r = Math.floor((my - this.oy) / this.cell);
    const c = Math.floor((mx - this.ox) / this.cell);
    if (r < 0 || r >= this.N || c < 0 || c >= this.N) return null;
    return [r, c];
  },

  click(r, c) {
    if (this.revealed) return;
    if (this.isPuzzleZone(r, c)) { SFX.fail(); return; }
    const key = r + ',' + c;
    if (this.player.has(key)) this.player.delete(key); else this.player.add(key);
    SFX.pick();
    this.draw();
  },

  /* 需要玩家补齐的格子 */
  needSet() {
    const need = new Set();
    for (const k of this.shouldSet()) if (!this.puzzle.has(k)) need.add(k);
    return need;
  },

  check() {
    if (this.revealed) return;
    const need = this.needSet();
    /* 玩家是否正好填满了需要补齐的格子 */
    let extra = 0;
    for (const k of this.player) if (!need.has(k)) extra++;
    const missing = [...need].filter(k => !this.player.has(k)).length;
    const msg = document.getElementById('mr-msg');
    if (extra === 0 && missing === 0) {
      this.score++;
      this.updateStats();
      SFX.win();
      msg.className = 'msg ok show';
      msg.innerHTML = `🎉 完美镜像！轴 ${this.axis === 'v' ? '竖直' : this.axis === 'h' ? '水平' : '双轴'} 的对称你掌握啦！`;
    } else {
      SFX.fail();
      msg.className = 'msg err show';
      msg.innerHTML = `还差一点：缺 ${missing} 格，多 ${extra} 格。再观察一下轴的方向～`;
    }
    this.draw();
  },

  restart() {
    this.player.clear();
    this.revealed = false;
    const msg = document.getElementById('mr-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  next() {
    SFX.click();
    this.level = (this.level + 1) % this.levels.length;
    this.newPuzzle();
    const msg = document.getElementById('mr-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  draw() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    const size = Math.min(W * 0.8, H * 0.72);
    this.cell = size / this.N;
    this.ox = (W - size) / 2;
    this.oy = (H - size) / 2;

    /* 背景网格 */
    ctx.strokeStyle = 'rgba(0,240,255,0.06)';
    for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const need = this.revealed ? this.needSet() : new Set();

    /* 格子 */
    for (let r = 0; r < this.N; r++) {
      for (let c = 0; c < this.N; c++) {
        const x = this.ox + c * this.cell, y = this.oy + r * this.cell;
        const key = r + ',' + c;
        ctx.strokeStyle = 'rgba(139,147,201,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, this.cell, this.cell);

        if (this.puzzle.has(key)) {
          ctx.fillStyle = 'rgba(0,240,255,0.85)';
          ctx.shadowColor = '#00f0ff';
          ctx.shadowBlur = 12;
          ctx.fillRect(x + 2, y + 2, this.cell - 4, this.cell - 4);
          ctx.shadowBlur = 0;
        } else if (this.player.has(key)) {
          const correct = need.has(key);
          ctx.fillStyle = correct ? 'rgba(0,255,163,0.8)' : 'rgba(255,43,214,0.75)';
          ctx.shadowColor = correct ? '#00ffa3' : '#ff2bd6';
          ctx.shadowBlur = 12;
          ctx.fillRect(x + 2, y + 2, this.cell - 4, this.cell - 4);
          ctx.shadowBlur = 0;
        } else if (this.revealed && need.has(key)) {
          /* 显示遗漏的正确位置（淡绿描边） */
          ctx.strokeStyle = 'rgba(0,255,163,0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, this.cell - 4, this.cell - 4);
        }
      }
    }

    /* 对称轴 */
    ctx.save();
    ctx.strokeStyle = '#ffc94d';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#ffc94d';
    ctx.shadowBlur = 14;
    ctx.setLineDash([12, 8]);
    if (this.axis === 'v' || this.axis === 'both') {
      const ax = this.ox + this.N / 2 * this.cell;
      ctx.beginPath(); ctx.moveTo(ax, this.oy - 8); ctx.lineTo(ax, this.oy + size + 8); ctx.stroke();
    }
    if (this.axis === 'h' || this.axis === 'both') {
      const ay = this.oy + this.N / 2 * this.cell;
      ctx.beginPath(); ctx.moveTo(this.ox - 8, ay); ctx.lineTo(this.ox + size + 8, ay); ctx.stroke();
    }
    ctx.restore();

    /* 轴标签 */
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,201,77,0.9)';
    ctx.shadowColor = '#ffc94d';
    ctx.shadowBlur = 10;
    ctx.fillText(this.axis === 'v' ? '镜面 ◀ ▶' : this.axis === 'h' ? '镜面 ▲ ▼' : '镜面 ✚', W / 2, 30);
    ctx.shadowBlur = 0;

    /* 提示 */
    ctx.font = '13px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(139,147,201,0.85)';
    ctx.fillText('青色 = 给定的另一半 · 在镜面另一侧点出对称的图形', W / 2, H - 14);
  },

  bind() {
    if (this.bound) return;
    this.bound = true;
    const cv = this.canvas;
    const loc = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
    };
    cv.addEventListener('pointerdown', (e) => {
      const { x, y } = loc(e);
      const cell = this.cellFromPos(x, y);
      if (cell) this.click(cell[0], cell[1]);
    });
  }
};

window.Mirror = Mirror;
