/* ============================================================
 * 几何空间站 · 核心引擎 geom-core.js
 * 3D 投影引擎 / 多边形工具 / 音效 / 粒子背景 / SPA 导航
 * ============================================================ */
'use strict';

/* ---------- 通用工具 ---------- */
const G = {
  clamp(v, a, b) { return v < a ? a : (v > b ? b : v); },
  rand(a, b) { return a + Math.random() * (b - a); },
  randInt(a, b) { return Math.floor(G.rand(a, b + 1)); },
  lerp(a, b, t) { return a + (b - a) * t; },
  dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); },
  /* 角度差到 [-180,180] */
  angDiff(a, b) {
    let d = (a - b) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  },
  /* 随机整数数组（不重复） */
  sample(arr, n) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = G.randInt(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, n);
  }
};

/* ---------- 音效（WebAudio 合成） ---------- */
const SFX = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol || 0.12, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },
  click() { this.ensure(); this.tone(660, 0.06, 'triangle', 0.08); },
  pick() { this.ensure(); this.tone(880, 0.08, 'triangle', 0.1); },
  ok() { this.ensure(); this.tone(523, 0.12, 'sine', 0.14); setTimeout(() => this.tone(784, 0.16, 'sine', 0.14), 90); },
  win() {
    this.ensure();
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'sine', 0.15), i * 110));
  },
  fail() { this.ensure(); this.tone(220, 0.22, 'sawtooth', 0.09, 140); },
  sweep() { this.ensure(); this.tone(320, 0.3, 'sawtooth', 0.05, 900); }
};

/* ---------- 多边形 / 几何工具 ---------- */
const POLY = {
  /* 鞋带公式：有符号面积（顺时针为负） */
  area(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      s += p.x * q.y - q.x * p.y;
    }
    return s / 2;
  },
  /* 归一化为逆时针 */
  ccw(pts) { return this.area(pts) < 0 ? pts.slice().reverse() : pts.slice(); },
  /* 点在多边形内（射线法） */
  contains(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  },
  /* 凸包：Andrew 单调链，返回逆时针凸包 */
  hull(pts) {
    if (pts.length < 3) return pts.slice();
    const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const pt of p) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
      lower.push(pt);
    }
    const upper = [];
    for (let i = p.length - 1; i >= 0; i--) {
      const pt = p[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
      upper.push(pt);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  },
  /* 线段求交（返回交点或 null） */
  segIntersect(a, b, c, d) {
    const d1x = b.x - a.x, d1y = b.y - a.y, d2x = d.x - c.x, d2y = d.y - c.y;
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c.x - a.x) * d2y - (c.y - a.y) * d2x) / den;
    const u = ((c.x - a.x) * d1y - (c.y - a.y) * d1x) / den;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return { x: a.x + t * d1x, y: a.y + t * d1y };
  },
  /* 凸多边形 A 被凸多边形 B 裁剪（Sutherland–Hodgman），返回裁剪后多边形 */
  clip(subject, clipPoly) {
    let out = subject;
    for (let i = 0; i < clipPoly.length; i++) {
      const a = clipPoly[i], b = clipPoly[(i + 1) % clipPoly.length];
      const inp = out;
      out = [];
      if (!inp.length) break;
      for (let j = 0; j < inp.length; j++) {
        const cur = inp[j], prev = inp[(j + inp.length - 1) % inp.length];
        const inside = (p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-9;
        if (inside(cur)) {
          if (!inside(prev)) {
            const it = this.segIntersect(prev, cur, a, b);
            if (it) out.push(it);
          }
          out.push(cur);
        } else if (inside(prev)) {
          const it = this.segIntersect(prev, cur, a, b);
          if (it) out.push(it);
        }
      }
    }
    return out;
  },
  /* 两个凸多边形 IoU（栅格采样法，对近重合情形数值稳定） */
  iou(p1, p2) {
    const a1 = Math.abs(this.area(p1)), a2 = Math.abs(this.area(p2));
    if (a1 < 1e-6 || a2 < 1e-6) return 0;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const p of p1.concat(p2)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const N = 120;
    let inter = 0, union = 0;
    for (let i = 0; i < N; i++) {
      const x = minX + (i + 0.5) / N * (maxX - minX);
      for (let j = 0; j < N; j++) {
        const y = minY + (j + 0.5) / N * (maxY - minY);
        const in1 = this.contains(p1, x, y);
        const in2 = this.contains(p2, x, y);
        if (in1 || in2) union++;
        if (in1 && in2) inter++;
      }
    }
    return union ? inter / union : 0;
  },
  /* 多边形质心 */
  centroid(pts) {
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    return { x: cx / pts.length, y: cy / pts.length };
  },
  /* 归一化点集（缩放+平移适配目标框），返回 {pts, scale} */
  normalize(pts, targetW, targetH, pad) {
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const w = maxX - minX || 1, h = maxY - minY || 1;
    const s = Math.min((targetW - pad * 2) / w, (targetH - pad * 2) / h);
    const ox = (targetW - w * s) / 2 - minX * s;
    const oy = (targetH - h * s) / 2 - minY * s;
    return { pts: pts.map(p => ({ x: p.x * s + ox, y: p.y * s + oy })), scale: s };
  }
};

/* ---------- 3D 引擎 ---------- */
const G3D = {
  rotX(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
  },
  rotY(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
  },
  rotZ(v, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
  },
  /* 变换顶点数组，返回投影到 2D 的结果（含深度 z） */
  transform(verts, rx, ry, rz) {
    return verts.map(v => {
      let p = { x: v.x, y: v.y, z: v.z };
      if (rx) p = this.rotX(p, rx);
      if (ry) p = this.rotY(p, ry);
      if (rz) p = this.rotZ(p, rz);
      return p;
    });
  },
  /* 画线框多面体：verts 为顶点，edges 为 [i,j] 数组
     opts: {rx,ry,rz, scale, cx, cy, baseAlpha, edgeColor, faceAlpha, faces} */
  drawShape(ctx, verts, edges, opts) {
    const t = this.transform(verts, opts.rx || 0, opts.ry || 0, opts.rz || 0);
    const s = opts.scale, cx = opts.cx, cy = opts.cy;
    const p2 = t.map(v => ({ x: v.x * s + cx, y: v.y * s + cy, z: v.z }));
    if (opts.faces) {
      /* 背面剔除 + 半透明面 */
      for (const f of opts.faces) {
        const a = p2[f[0]], b = p2[f[1]], c = p2[f[2]];
        const ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z;
        const bx = c.x - a.x, by = c.y - a.y, bz = c.z - a.z;
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        /* 背面剔除：法线朝向观察者（+z）才可见 */
        if (nz > 0) {
          ctx.beginPath();
          for (const vi of f) ctx.lineTo(p2[vi].x, p2[vi].y);
          ctx.closePath();
          ctx.fillStyle = (opts.faceFill || 'rgba(0,240,255,0.10)');
          ctx.fill();
          if (opts.faceStroke) {
            ctx.strokeStyle = opts.faceStroke;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
    }
    /* 边：按深度着色 */
    for (const e of edges) {
      const a = p2[e[0]], b = p2[e[1]];
      const depth = (a.z + b.z) / 2;
      const alpha = G.clamp(opts.baseAlpha || 0.9 - depth * 0.35, 0.25, 0.95);
      ctx.strokeStyle = opts.edgeColor || '#00f0ff';
      ctx.globalAlpha = alpha;
      ctx.lineWidth = opts.edgeWidth || 1.6;
      ctx.shadowColor = opts.edgeColor || '#00f0ff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    /* 顶点光点 */
    if (opts.verts !== false) {
      for (const p of p2) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = opts.edgeColor || '#00f0ff';
        ctx.shadowBlur = 6;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    return p2;
  },
  /* 正交投影所有顶点到 XY 平面（用于影子轮廓） */
  projectFlat(verts, rx, ry, rz) {
    const t = this.transform(verts, rx || 0, ry || 0, rz || 0);
    return t.map(v => ({ x: v.x, y: v.y }));
  }
};

/* ---------- 预置多面体（凸体，单位尺度） ---------- */
const SHAPES = {
  cube: {
    name: '正方体',
    verts: [
      { x: -0.5, y: -0.5, z: -0.5 }, { x: 0.5, y: -0.5, z: -0.5 },
      { x: 0.5, y: 0.5, z: -0.5 }, { x: -0.5, y: 0.5, z: -0.5 },
      { x: -0.5, y: -0.5, z: 0.5 }, { x: 0.5, y: -0.5, z: 0.5 },
      { x: 0.5, y: 0.5, z: 0.5 }, { x: -0.5, y: 0.5, z: 0.5 }
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ],
    faces: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
  },
  box: { /* 长方体 1.2 × 0.6 × 0.8 */
    name: '长方体',
    verts: [
      { x: -0.6, y: -0.3, z: -0.4 }, { x: 0.6, y: -0.3, z: -0.4 },
      { x: 0.6, y: 0.3, z: -0.4 }, { x: -0.6, y: 0.3, z: -0.4 },
      { x: -0.6, y: -0.3, z: 0.4 }, { x: 0.6, y: -0.3, z: 0.4 },
      { x: 0.6, y: 0.3, z: 0.4 }, { x: -0.6, y: 0.3, z: 0.4 }
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ],
    faces: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
  },
  tetra: { /* 正四面体 */
    name: '正四面体',
    verts: [
      { x: 0, y: 0.7, z: 0 }, { x: -0.65, y: -0.35, z: 0.4 },
      { x: 0.65, y: -0.35, z: 0.4 }, { x: 0, y: -0.35, z: -0.55 }
    ],
    edges: [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]],
    faces: [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]
  },
  pyramid: { /* 四棱锥 */
    name: '四棱锥',
    verts: [
      { x: 0, y: 0.75, z: 0 },
      { x: -0.5, y: -0.4, z: -0.5 }, { x: 0.5, y: -0.4, z: -0.5 },
      { x: 0.5, y: -0.4, z: 0.5 }, { x: -0.5, y: -0.4, z: 0.5 }
    ],
    edges: [
      [0, 1], [0, 2], [0, 3], [0, 4],
      [1, 2], [2, 3], [3, 4], [4, 1]
    ],
    faces: [[1, 2, 3, 4], [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]]
  },
  prism: { /* 三棱柱 */
    name: '三棱柱',
    verts: [
      { x: 0, y: -0.55, z: -0.5 }, { x: -0.55, y: 0.25, z: -0.5 }, { x: 0.55, y: 0.25, z: -0.5 },
      { x: 0, y: -0.55, z: 0.5 }, { x: -0.55, y: 0.25, z: 0.5 }, { x: 0.55, y: 0.25, z: 0.5 }
    ],
    edges: [
      [0, 1], [1, 2], [2, 0],
      [3, 4], [4, 5], [5, 3],
      [0, 3], [1, 4], [2, 5]
    ],
    faces: [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]]
  },
  octa: { /* 正八面体 */
    name: '正八面体',
    verts: [
      { x: 0, y: 0.7, z: 0 }, { x: 0, y: -0.7, z: 0 },
      { x: 0.5, y: 0, z: 0.5 }, { x: -0.5, y: 0, z: 0.5 },
      { x: -0.5, y: 0, z: -0.5 }, { x: 0.5, y: 0, z: -0.5 }
    ],
    edges: [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 3], [3, 4], [4, 5], [5, 2]
    ],
    faces: [[0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 2], [1, 3, 2], [1, 4, 3], [1, 5, 4], [1, 2, 5]]
  }
};

/* ---------- SPA 导航 ---------- */
const UI = {
  games: { tangram: 'Tangram', mirror: 'Mirror', angle: 'Angle', net: 'Net', shadow: 'Shadow', section: 'Section' },
  showPanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    /* 清理上次游戏残留的消息（保留固定提示语） */
    document.querySelectorAll('div.msg[id$="-msg"]').forEach(m => { m.className = 'msg'; m.innerHTML = ''; });
    if (id === 'home') {
      document.getElementById('page-home').classList.add('active');
      window.scrollTo(0, 0);
      return;
    }
    const el = document.getElementById('page-' + id);
    if (!el) return;
    el.classList.add('active');
    window.scrollTo(0, 0);
    const g = this.games[id];
    if (g && window[g] && window[g].init) {
      /* 等一帧让面板可见再初始化（canvas 尺寸） */
      setTimeout(() => { try { window[g].init(); } catch (e) { console.error(g, e); } }, 30);
    }
  },
  bindTabs() {
    const tabs = document.querySelectorAll('#tabs .tab');
    const cards = document.querySelectorAll('.cards .card');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        SFX.click();
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const f = tab.dataset.filter;
        cards.forEach(c => {
          const show = (f === 'all') || (c.dataset.cat === f);
          c.style.display = show ? '' : 'none';
        });
      });
    });
  }
};
window.showPanel = UI.showPanel.bind(UI);

/* ---------- 粒子背景 ---------- */
const BG = {
  canvas: null, ctx: null, parts: [], W: 0, H: 0, raf: 0,
  init() {
    this.canvas = document.getElementById('bg-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    const count = Math.min(90, Math.floor(window.innerWidth / 16));
    for (let i = 0; i < count; i++) {
      this.parts.push({
        x: Math.random() * this.W, y: Math.random() * this.H,
        vx: G.rand(-0.25, 0.25), vy: G.rand(-0.25, 0.25),
        r: G.rand(0.8, 2.6),
        c: ['#00f0ff', '#7b5cff', '#ff2bd6', '#ffffff'][G.randInt(0, 3)]
      });
    }
    this.loop();
  },
  resize() {
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = this.W; this.canvas.height = this.H;
  },
  loop() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);
    for (const p of this.parts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < -10) p.x = this.W + 10; if (p.x > this.W + 10) p.x = -10;
      if (p.y < -10) p.y = this.H + 10; if (p.y > this.H + 10) p.y = -10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.c;
      ctx.globalAlpha = 0.7;
      ctx.shadowColor = p.c;
      ctx.shadowBlur = 6;
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    /* 连线 */
    for (let i = 0; i < this.parts.length; i++) {
      for (let j = i + 1; j < this.parts.length; j++) {
        const a = this.parts[i], b = this.parts[j];
        const d = G.dist(a.x, a.y, b.x, b.y);
        if (d < 110) {
          ctx.globalAlpha = (1 - d / 110) * 0.28;
          ctx.strokeStyle = a.c;
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    this.raf = requestAnimationFrame(() => this.loop());
  }
};

/* ---------- 启动 ---------- */
window.addEventListener('DOMContentLoaded', () => {
  BG.init();
  UI.bindTabs();
  /* 首次交互解锁音频 */
  const unlock = () => SFX.ensure();
  window.addEventListener('pointerdown', unlock, { once: true });
});
