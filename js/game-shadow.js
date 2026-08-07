/* ============================================================
 * 光影投射站 · game-shadow.js
 * 旋转 3D 立体图形，让它的影子与目标轮廓重合
 * ============================================================ */
'use strict';

const Shadow = {
  round: 1, total: 5, score: 0,
  shape: null, shapeName: '',
  tx: 0, ty: 0, rx: 0, ry: 0,
  done: false,
  order: ['cube', 'pyramid', 'prism', 'octa', 'tetra'],

  init() {
    this.canvas3d = document.getElementById('sh-canvas3d');
    this.canvas2d = document.getElementById('sh-canvas2d');
    this.canvasTarget = document.getElementById('sh-canvas-target');
    if (!this.canvas3d || !this.canvas3d.width) return;
    this.ctx3d = this.canvas3d.getContext('2d');
    this.ctx2d = this.canvas2d.getContext('2d');
    this.ctxTarget = this.canvasTarget.getContext('2d');
    this.bind();
    this.newRound();
    this.draw();
  },

  newRound() {
    const key = this.order[(this.round - 1) % this.order.length];
    this.shape = SHAPES[key];
    this.shapeName = this.shape.name;
    this.tx = G.randInt(0, 359);
    this.ty = G.randInt(0, 359);
    /* 初始角度与目标不同 */
    this.rx = (this.tx + G.randInt(40, 120)) % 360;
    this.ry = (this.ty + G.randInt(40, 120)) % 360;
    this.done = false;
    document.getElementById('sh-rx').value = this.rx;
    document.getElementById('sh-ry').value = this.ry;
    document.getElementById('sh-ax').textContent = this.rx + '°';
    document.getElementById('sh-ay').textContent = this.ry + '°';
    document.getElementById('sh-round').textContent = `第 ${this.round} / ${this.total} 关`;
    const msg = document.getElementById('sh-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  /* 形状在给定旋转下的投影凸包 */
  hullAt(rx, ry) {
    const pts = G3D.projectFlat(this.shape.verts, rx * Math.PI / 180, ry * Math.PI / 180, 0);
    return POLY.hull(pts);
  },

  currentHull() { return this.hullAt(this.rx, this.ry); },
  targetHull() { return this.hullAt(this.tx, this.ty); },

  match() {
    return POLY.iou(this.currentHull(), this.targetHull());
  },

  draw() {
    this.draw3d();
    this.drawShadow();
    this.drawTarget();
    this.checkWin();
  },

  draw3d() {
    const ctx = this.ctx3d;
    const W = this.canvas3d.width, H = this.canvas3d.height;
    ctx.clearRect(0, 0, W, H);
    /* 地面网格 */
    ctx.strokeStyle = 'rgba(0,240,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 46) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 46) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const scale = Math.min(W, H) * 0.36;
    G3D.drawShape(ctx, this.shape.verts, this.shape.edges, {
      rx: this.rx * Math.PI / 180, ry: this.ry * Math.PI / 180,
      scale, cx: W / 2, cy: H / 2,
      edgeColor: '#00f0ff', baseAlpha: 0.85, edgeWidth: 2,
      faces: this.shape.faces, faceFill: 'rgba(0,240,255,0.12)', faceStroke: 'rgba(0,240,255,0.35)'
    });
    /* 形状名 */
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 8;
    ctx.fillText(this.shapeName, W / 2, 26);
    ctx.shadowBlur = 0;
  },

  drawShadow() {
    const ctx = this.ctx2d;
    const W = this.canvas2d.width, H = this.canvas2d.height;
    ctx.clearRect(0, 0, W, H);
    this.drawFloor(ctx, W, H);
    const hull = this.currentHull();
    const n = POLY.normalize(hull, W * 0.86, H * 0.78, 10);
    ctx.beginPath();
    n.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,240,255,0.30)';
    ctx.fill();
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  },

  drawTarget() {
    const ctx = this.ctxTarget;
    const W = this.canvasTarget.width, H = this.canvasTarget.height;
    ctx.clearRect(0, 0, W, H);
    this.drawFloor(ctx, W, H);
    const hull = this.targetHull();
    const n = POLY.normalize(hull, W * 0.86, H * 0.78, 10);
    ctx.beginPath();
    n.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,201,77,0.10)';
    ctx.fill();
    ctx.setLineDash([10, 7]);
    ctx.strokeStyle = '#ffc94d';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#ffc94d';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
  },

  drawFloor(ctx, W, H) {
    ctx.strokeStyle = 'rgba(139,147,201,0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 42) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 42) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  },

  checkWin() {
    const m = this.match();
    const pct = Math.round(m * 100);
    document.getElementById('sh-match').textContent = `匹配 ${pct}%`;
    if (m >= 0.95 && !this.done) {
      this.done = true;
      this.score++;
      SFX.win();
      const msg = document.getElementById('sh-msg');
      msg.className = 'msg ok show';
      msg.innerHTML = `🎉 影子重合了！匹配度 ${pct}% —— 你找到了「${this.shapeName}」的正确朝向！`;
    }
  },

  next() {
    SFX.click();
    if (this.round >= this.total) {
      this.round = 1;
      this.score = 0;
      const msg = document.getElementById('sh-msg');
      msg.className = 'msg info show';
      msg.innerHTML = '🏁 一轮完成！你旋转过正方体、四棱锥、三棱柱、正八面体、正四面体——都是空间旋转的好朋友。';
    } else {
      this.round++;
    }
    this.newRound();
  },

  bind() {
    if (this.bound) return;
    this.bound = true;
    const rx = document.getElementById('sh-rx');
    const ry = document.getElementById('sh-ry');
    const upd = () => {
      this.rx = parseInt(rx.value, 10);
      this.ry = parseInt(ry.value, 10);
      document.getElementById('sh-ax').textContent = this.rx + '°';
      document.getElementById('sh-ay').textContent = this.ry + '°';
      this.draw();
    };
    rx.addEventListener('input', upd);
    ry.addEventListener('input', upd);
  }
};

window.Shadow = Shadow;
