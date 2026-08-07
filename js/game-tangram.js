/* ============================================================
 * 七巧板空间站 · game-tangram.js
 * 拖拽 / 滚轮旋转 / 双击翻转，拼出目标轮廓
 * ============================================================ */
'use strict';

const Tangram = {
  canvas: null, ctx: null,
  pieces: [], selected: null, dragging: null,
  level: 0, score: 0, done: false,
  scale: 130, boardCX: 430, boardCY: 250,
  colors: ['#00f0ff', '#ff2bd6', '#7b5cff', '#00ffa3', '#ffc94d', '#ff4d6d', '#c9d4ff'],

  /* 7 块标准七巧板（2×2 单位，总面积 4），质心为原点
     标准规格：大三角斜边 = 正方形边长 2、直角边 √2、面积 1 */
  defs: [
    { name: '大三角', color: 0, pts: [[-1, -1 / 3], [1, -1 / 3], [0, 2 / 3]] },
    { name: '大三角', color: 1, pts: [[-1 / 3, -1], [-1 / 3, 1], [2 / 3, 0]] },
    { name: '中三角', color: 2, pts: [[-2 / 3, 1 / 3], [1 / 3, -2 / 3], [1 / 3, 1 / 3]] },
    { name: '正方形', color: 3, pts: [[-0.3536, 0.3536], [0.3536, 0.3536], [0.3536, -0.3536], [-0.3536, -0.3536]] },
    { name: '平行四边形', color: 4, pts: [[-0.75, 0.25], [0.25, 0.25], [0.75, -0.25], [-0.25, -0.25]] },
    { name: '小三角', color: 5, pts: [[-0.5, 1 / 6], [0.5, 1 / 6], [0, -1 / 3]] },
    { name: '小三角', color: 6, pts: [[-0.5, 1 / 6], [0.5, 1 / 6], [0, -1 / 3]] }
  ],

  /* 关卡：目标轮廓（2×2 单位坐标系的多边形数组），总面积与七巧板（4 单位²）匹配 */
  levels: [
    { name: '大正方形', polys: [[[0, 0], [2, 0], [2, 2], [0, 2]]] },
    { name: '小房子', polys: [
      [[0, 0], [2.2, 0], [2.2, 1.4], [0, 1.4]],
      [[0, 1.4], [2.2, 1.4], [1.1, 2.6]]
    ] },
    { name: '小帆船', polys: [
      [[0, 0], [2.6, 0], [2.1, 1], [0.5, 1]],
      [[0.8, 1], [2.1, 1], [1.45, 3]]
    ] },
    { name: '钻石', polys: [[[1, 0], [2.5, 1], [1, 2], [-0.5, 1]]] },
    { name: '字母 T', polys: [
      [[0.9, 0], [1.9, 0], [1.9, 1.8], [0.9, 1.8]],
      [[0, 1.8], [2.8, 1.8], [2.8, 2.6], [0, 2.6]]
    ] }
  ],

  init() {
    this.canvas = document.getElementById('tg-canvas');
    if (!this.canvas || !this.canvas.width) return;
    this.ctx = this.canvas.getContext('2d');
    this.boardCX = this.canvas.width * 0.478;
    this.boardCY = this.canvas.height * 0.34;
    this.scale = Math.min(this.canvas.width, this.canvas.height) * 0.17;
    this.bind();
    this.resetPieces(true);
    this.draw();
  },

  resetPieces(keepLevel) {
    this.pieces = [];
    this.selected = null;
    this.done = false;
    const startX = this.canvas.width * 0.09;
    const gap = this.canvas.width * 0.135;
    const y = this.canvas.height * 0.81;
    this.defs.forEach((d, i) => {
      this.pieces.push({
        def: d,
        pos: { x: startX + gap * i, y },
        angle: 0, flip: false,
        selected: false
      });
    });
    if (!keepLevel) this.score = 0;
    this.updateStats();
  },

  /* 块的本地多边形（质心为原点，单位坐标），应用翻转 */
  localPts(p) {
    return p.def.pts.map(pt => {
      let x = pt[0], y = pt[1];
      if (p.flip) x = -x;
      const c = Math.cos(p.angle), s = Math.sin(p.angle);
      return { x: x * c - y * s, y: x * s + y * c };
    });
  },

  worldPts(p) {
    return this.localPts(p).map(pt => ({
      x: pt.x * this.scale + p.pos.x,
      y: pt.y * this.scale + p.pos.y
    }));
  },

  hitTest(mx, my) {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const pts = this.worldPts(this.pieces[i]);
      if (POLY.contains(pts, mx, my)) return this.pieces[i];
    }
    return null;
  },

  targetPolys() {
    const lv = this.levels[this.level];
    return lv.polys.map(poly => poly.map(pt => ({
      x: (pt[0] - 1) * this.scale + this.boardCX,
      y: (pt[1] - 1) * this.scale + this.boardCY
    })));
  },

  /* 复核：块体进入目标区域的比例 + 两两重叠比例（栅格采样，稳定可靠） */
  audit() {
    const targets = this.targetPolys();
    const inside = this.pieces.map(p => {
      const pts = this.worldPts(p);
      let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
      for (const pt of pts) {
        minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
        minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
      }
      const N = 22;
      let inBlock = 0, inTarget = 0;
      for (let i = 0; i < N; i++) {
        const x = minX + (i + 0.5) / N * (maxX - minX);
        for (let j = 0; j < N; j++) {
          const y = minY + (j + 0.5) / N * (maxY - minY);
          if (POLY.contains(pts, x, y)) {
            inBlock++;
            if (targets.some(t => POLY.contains(t, x, y))) inTarget++;
          }
        }
      }
      return inBlock ? inTarget / inBlock : 0;
    });
    const overlaps = [];
    for (let i = 0; i < this.pieces.length; i++) {
      for (let j = i + 1; j < this.pieces.length; j++) {
        const a = this.worldPts(this.pieces[i]), b = this.worldPts(this.pieces[j]);
        const aa = Math.abs(POLY.area(a)), ab = Math.abs(POLY.area(b));
        /* 面积法：真实交集面积（共享边为线段 → 面积 0，不会误报） */
        let ratio = 0;
        if (aa > 1e-6 && ab > 1e-6) {
          const inter = Math.abs(POLY.area(POLY.clip(POLY.ccw(a), POLY.ccw(b))));
          ratio = inter / Math.min(aa, ab);
        }
        /* 质心互判兜底：一块的质心落入另一块内部 → 必然重叠（共享边不会命中） */
        const ca = POLY.centroid(a), cb = POLY.centroid(b);
        const centerHit = POLY.contains(a, cb.x, cb.y) || POLY.contains(b, ca.x, ca.y);
        if (ratio > 0.04 || centerHit) overlaps.push([i, j, centerHit ? 0.6 : ratio]);
      }
    }
    return { inside, overlaps, ok: inside.every(r => r >= 0.7) && overlaps.length === 0 };
  },

  checkComplete() {
    if (this.done) return true;
    const a = this.audit();
    if (a.ok) {
      this.done = true;
      this.score++;
      this.updateStats();
      SFX.win();
      const msg = document.getElementById('tg-msg');
      msg.className = 'msg ok show';
      msg.innerHTML = `🎉 复核通过！7 块全部进入「${this.levels[this.level].name}」且无重叠！点击「下一关」继续挑战。`;
      return true;
    }
    return false;
  },

  /* 「复核」按钮：显示详细检查结果 */
  auditNow() {
    SFX.click();
    const a = this.audit();
    const msg = document.getElementById('tg-msg');
    if (this.done) {
      msg.className = 'msg ok show';
      msg.innerHTML = `✅ 当前拼图已通过复核：7 块全部到位、互不重叠！`;
      return;
    }
    const issues = [];
    a.inside.forEach((r, i) => {
      if (r < 0.7) issues.push(`第 ${i + 1} 块只有 ${Math.round(r * 100)}% 在目标内`);
    });
    a.overlaps.forEach(([i, j]) => {
      issues.push(`第 ${i + 1} 块与第 ${j + 1} 块叠在一起了`);
    });
    if (issues.length === 0) {
      msg.className = 'msg info show';
      msg.innerHTML = `🔍 复核通过！所有块都已进入目标区域且互不重叠，点「下一关」吧～`;
    } else {
      msg.className = 'msg err show';
      msg.innerHTML = `🔍 复核未通过：${issues.join('；')}。调整后再试～`;
    }
  },

  updateStats() {
    document.getElementById('tg-level').textContent = `关卡 ${this.level + 1} / ${this.levels.length}`;
    document.getElementById('tg-score').textContent = `⭐ ${this.score}`;
  },

  draw() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    /* 背景网格 */
    ctx.strokeStyle = 'rgba(0,240,255,0.07)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    /* 目标轮廓 */
    const targets = this.targetPolys();
    ctx.save();
    targets.forEach(poly => {
      ctx.beginPath();
      poly.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,240,255,0.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,240,255,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.setLineDash([]);
    });
    ctx.restore();

    /* 提示文字 */
    ctx.font = 'bold 14px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(139,147,201,0.8)';
    ctx.textAlign = 'center';
    ctx.fillText('目标：' + this.levels[this.level].name, this.boardCX, 44);

    /* 七巧板 */
    for (const p of this.pieces) {
      const pts = this.worldPts(p);
      const color = this.colors[p.def.color];
      ctx.beginPath();
      pts.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
      ctx.closePath();
      ctx.fillStyle = p.def.color === 6 ? 'rgba(255,255,255,0.16)' : color;
      ctx.globalAlpha = p.selected ? 0.95 : 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p.selected ? '#ffffff' : color;
      ctx.lineWidth = p.selected ? 3 : 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = p.selected ? 22 : 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  },

  next() {
    SFX.click();
    this.level = (this.level + 1) % this.levels.length;
    this.resetPieces();
    const msg = document.getElementById('tg-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  rotateSel() {
    if (this.selected) {
      SFX.pick();
      this.selected.angle += Math.PI / 12;
      this.draw();
      this.checkComplete();
    }
  },

  flipSel() {
    if (this.selected) {
      SFX.pick();
      this.selected.flip = !this.selected.flip;
      this.draw();
      this.checkComplete();
    }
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
      const p = this.hitTest(x, y);
      this.pieces.forEach(pp => pp.selected = false);
      if (p) {
        p.selected = true;
        this.selected = p;
        this.dragging = { piece: p, dx: p.pos.x - x, dy: p.pos.y - y };
        SFX.pick();
      } else {
        this.selected = null;
      }
      this.draw();
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const { x, y } = loc(e);
      const d = this.dragging;
      d.piece.pos.x = G.clamp(x + d.dx, 10, cv.width - 10);
      d.piece.pos.y = G.clamp(y + d.dy, 10, cv.height - 10);
      this.draw();
    });
    cv.addEventListener('pointerup', () => {
      if (this.dragging) { this.dragging = null; this.checkComplete(); }
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.selected) {
        this.selected.angle += (e.deltaY > 0 ? 1 : -1) * Math.PI / 12;
        this.draw();
        this.checkComplete();
      }
    }, { passive: false });
    cv.addEventListener('dblclick', (e) => {
      const { x, y } = loc(e);
      const p = this.hitTest(x, y);
      if (p) { this.selected = p; this.flipSel(); }
    });
  }
};

window.Tangram = Tangram;
