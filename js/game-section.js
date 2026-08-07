/* ============================================================
 * 截面实验室 · game-section.js
 * 激光平面切割立方体：预测截面形状并验证
 * ============================================================ */
'use strict';

const Section = {
  canvas3d: null, canvas2d: null,
  ctx3d: null, ctx2d: null,
  tilt: 0, spin: 0, pos: 0,
  viewRX: -24, viewRY: 32,
  guessed: false, total: 0, score: 0,

  init() {
    this.canvas3d = document.getElementById('sc-canvas3d');
    this.canvas2d = document.getElementById('sc-canvas2d');
    if (!this.canvas3d || !this.canvas3d.width) return;
    this.ctx3d = this.canvas3d.getContext('2d');
    this.ctx2d = this.canvas2d.getContext('2d');
    this.bind();
    this.newCut();
    this.draw();
  },

  /* 平面法向量：tilt 绕 X，spin 绕 Z */
  normal() {
    const th = this.tilt * Math.PI / 180, ph = this.spin * Math.PI / 180;
    const ny = Math.cos(th), nz = Math.sin(th);
    return {
      x: -Math.sin(ph) * ny,
      y: Math.cos(ph) * ny,
      z: nz
    };
  },

  /* 平面上的正交基 */
  basis(n) {
    let u = { x: -n.y, y: n.x, z: 0 };
    if (Math.abs(u.x) < 1e-6 && Math.abs(u.y) < 1e-6) u = { x: 1, y: 0, z: 0 };
    const len = Math.sqrt(u.x * u.x + u.y * u.y + u.z * u.z);
    u = { x: u.x / len, y: u.y / len, z: u.z / len };
    const v = {
      x: n.y * u.z - n.z * u.y,
      y: n.z * u.x - n.x * u.z,
      z: n.x * u.y - n.y * u.x
    };
    return [u, v];
  },

  /* 平面与立方体棱的交点（3D），返回去重后交点数组 */
  intersect() {
    const n = this.normal();
    const d = this.pos;
    const { verts, edges } = SHAPES.cube;
    const f = p => n.x * p.x + n.y * p.y + n.z * p.z - d;
    const pts = [];
    for (const [a, b] of edges) {
      const fa = f(verts[a]), fb = f(verts[b]);
      if (fa * fb < 0) {
        const t = fa / (fa - fb);
        pts.push({
          x: verts[a].x + t * (verts[b].x - verts[a].x),
          y: verts[a].y + t * (verts[b].y - verts[a].y),
          z: verts[a].z + t * (verts[b].z - verts[a].z)
        });
      } else if (Math.abs(fa) < 1e-7) {
        pts.push({ ...verts[a] });
      } else if (Math.abs(fb) < 1e-7) {
        pts.push({ ...verts[b] });
      }
    }
    /* 去重 */
    const uniq = [];
    for (const p of pts) {
      if (!uniq.some(q => G.dist(p.x, q.x, p.y, q.y) < 1e-4 && Math.abs(p.z - q.z) < 1e-4)) uniq.push(p);
    }
    /* 平面内按角度排序成凸多边形 */
    if (uniq.length >= 3) {
      const [u, v] = this.basis(n);
      const c = POLY.centroid(uniq);
      uniq.sort((a, b) => {
        const va = Math.atan2(dotv(a, v, c), dotv(a, u, c));
        const vb = Math.atan2(dotv(b, v, c), dotv(b, u, c));
        return va - vb;
      });
    }
    return uniq;
  },

  edgeCount() {
    return this.intersect().length;
  },

  proj(p) {
    let q = G3D.rotX(p, this.viewRX * Math.PI / 180);
    q = G3D.rotY(q, this.viewRY * Math.PI / 180);
    return { x: q.x, y: q.y, z: q.z };
  },

  draw() {
    this.draw3d();
    this.drawSection2d();
  },

  draw3d() {
    const ctx = this.ctx3d;
    const W = this.canvas3d.width, H = this.canvas3d.height;
    ctx.clearRect(0, 0, W, H);
    /* 背景网格 */
    ctx.strokeStyle = 'rgba(0,240,255,0.07)';
    for (let x = 0; x <= W; x += 46) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 46) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const scale = Math.min(W, H) * 0.34;
    const cx = W / 2, cy = H / 2 + 6;

    /* 立方体线框 */
    G3D.drawShape(ctx, SHAPES.cube.verts, SHAPES.cube.edges, {
      rx: this.viewRX * Math.PI / 180, ry: this.viewRY * Math.PI / 180,
      scale, cx, cy,
      edgeColor: 'rgba(139,201,255,0.9)', baseAlpha: 0.7, edgeWidth: 1.6, verts: false
    });

    const n = this.normal();
    const [u, v] = this.basis(n);
    const p0 = { x: n.x * this.pos, y: n.y * this.pos, z: n.z * this.pos };
    const proj2 = (p) => { const q = this.proj(p); return { x: q.x * scale + cx, y: q.y * scale + cy }; };

    /* 激光切割面：只保留细光框 + 极淡光幕（不做镜面反射效果）
       激光直接从外部切入立方体，切出的截面高亮显示 */
    const s = 1.08; /* 光框尺寸：刚好包住立方体，不向外扩散成"镜面" */
    const corners = [
      { x: p0.x + s * u.x + s * v.x, y: p0.y + s * u.y + s * v.y, z: p0.z + s * u.z + s * v.z },
      { x: p0.x - s * u.x + s * v.x, y: p0.y - s * u.y + s * v.y, z: p0.z - s * u.z + s * v.z },
      { x: p0.x - s * u.x - s * v.x, y: p0.y - s * u.y - s * v.y, z: p0.z - s * u.z - s * v.z },
      { x: p0.x + s * u.x - s * v.x, y: p0.y + s * u.y - s * v.y, z: p0.z + s * u.z - s * v.z }
    ].map(proj2);
    ctx.beginPath();
    corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,43,214,0.035)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,43,214,0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    /* 激光入射方向：沿平面法线的一束发光箭头（示意光从外部切进来） */
    const beam = { x: p0.x + n.x * 0.62, y: p0.y + n.y * 0.62, z: p0.z + n.z * 0.62 };
    const c0 = proj2(p0), c1 = proj2(beam);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.2;
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.stroke();
    ctx.shadowBlur = 0;
    /* 箭头头部 */
    const ang = Math.atan2(c1.y - c0.y, c1.x - c0.x);
    ctx.fillStyle = '#00f0ff';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(c1.x - 9 * Math.cos(ang - 0.45), c1.y - 9 * Math.sin(ang - 0.45));
    ctx.lineTo(c1.x - 9 * Math.cos(ang + 0.45), c1.y - 9 * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    /* 截面高亮 */
    const inter = this.intersect();
    if (inter.length >= 3) {
      ctx.beginPath();
      inter.map(proj2).forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,201,77,0.35)';
      ctx.shadowColor = '#ffc94d';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.strokeStyle = '#ffc94d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    /* 标题 */
    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.shadowColor = '#ffc94d';
    ctx.shadowBlur = 8;
    ctx.fillText('◈ 立方体 · 激光切割', W / 2, 24);
    ctx.shadowBlur = 0;
  },

  drawSection2d() {
    const ctx = this.ctx2d;
    const W = this.canvas2d.width, H = this.canvas2d.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(139,147,201,0.14)';
    for (let x = 0; x <= W; x += 42) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 42) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const inter = this.intersect();
    const n = this.normal();
    const [u, v] = this.basis(n);
    const c = POLY.centroid(inter);
    const flat = inter.map(p => ({
      x: (p.x - c.x) * u.x + (p.y - c.y) * u.y + (p.z - c.z) * u.z,
      y: (p.x - c.x) * v.x + (p.y - c.y) * v.y + (p.z - c.z) * v.z
    }));

    ctx.font = 'bold 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    if (inter.length >= 3) {
      const nrm = POLY.normalize(flat, W * 0.8, H * 0.62, 10);
      ctx.beginPath();
      nrm.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,201,77,0.28)';
      ctx.fill();
      ctx.strokeStyle = '#ffc94d';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffc94d';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
      const name = { 3: '三角形', 4: '四边形', 5: '五边形', 6: '六边形' }[inter.length];
      ctx.fillStyle = '#ffc94d';
      ctx.shadowColor = '#ffc94d';
      ctx.shadowBlur = 10;
      ctx.fillText(name, W / 2, H - 18);
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = 'rgba(255,77,109,0.9)';
      ctx.shadowColor = '#ff4d6d';
      ctx.shadowBlur = 10;
      ctx.fillText(inter.length === 0 ? '✕ 平面没有切到立方体' : '✕ 擦着棱边滑过去了', W / 2, H / 2);
      ctx.shadowBlur = 0;
    }
  },

  /* 玩家预测 */
  guess(k) {
    if (this.guessed) return;
    this.guessed = true;
    const actual = this.edgeCount();
    const actualType = actual >= 3 ? actual : 0;
    const ok = k === actualType;
    this.total++;
    const msg = document.getElementById('sc-msg');
    const opts = document.querySelectorAll('#sc-options .opt-card');
    opts.forEach(o => o.classList.add('disabled'));
    if (ok) {
      this.score++;
      SFX.win();
      msg.className = 'msg ok show';
      msg.innerHTML = `🎉 预测正确！这刀切出了${actual >= 3 ? ['', '三角形', '四边形', '五边形', '六边形'][actual] : '擦边'}。`;
    } else {
      SFX.fail();
      msg.className = 'msg err show';
      msg.innerHTML = actual >= 3
        ? `再想想～这刀切出的是「${['', '三角形', '四边形', '五边形', '六边形'][actual]}」！拖动滑块观察平面怎么切。`
        : '这刀其实没有切到立方体，试试调整「位置」滑块。';
    }
    document.getElementById('sc-score').textContent = `✔ ${this.score} / ${this.total}`;
  },

  resetGuess() {
    this.guessed = false;
    document.querySelectorAll('#sc-options .opt-card').forEach(o => o.classList.remove('disabled'));
    const msg = document.getElementById('sc-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  newCut() {
    SFX.sweep();
    let n;
    let tries = 0;
    do {
      this.tilt = G.randInt(-85, 85);
      this.spin = G.randInt(-85, 85);
      this.pos = G.rand(-0.55, 0.55);
      n = this.edgeCount();
      tries++;
    } while (n < 3 && tries < 40);
    document.getElementById('sc-tilt-slider').value = this.tilt;
    document.getElementById('sc-spin-slider').value = this.spin;
    document.getElementById('sc-pos-slider').value = Math.round(this.pos * 100);
    this.syncLabels();
    this.resetGuess();
  },

  syncLabels() {
    document.getElementById('sc-tilt').textContent = this.tilt + '°';
    document.getElementById('sc-spin').textContent = this.spin + '°';
    document.getElementById('sc-pos').textContent = this.pos.toFixed(2);
  },

  bind() {
    if (this.bound) return;
    this.bound = true;
    const tilt = document.getElementById('sc-tilt-slider');
    const spin = document.getElementById('sc-spin-slider');
    const pos = document.getElementById('sc-pos-slider');
    const upd = () => {
      this.tilt = parseInt(tilt.value, 10);
      this.spin = parseInt(spin.value, 10);
      this.pos = parseInt(pos.value, 10) / 100;
      this.syncLabels();
      this.draw();
    };
    tilt.addEventListener('input', upd);
    spin.addEventListener('input', upd);
    pos.addEventListener('input', upd);
  }
};

/* 平面内投影辅助 */
function dotv(p, axis, c) {
  return (p.x - c.x) * axis.x + (p.y - c.y) * axis.y + (p.z - c.z) * axis.z;
}

window.Section = Section;
