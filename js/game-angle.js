/* ============================================================
 * 角度探测器 · game-angle.js
 * 转动指针瞄准目标角度，训练角度量感
 * ============================================================ */
'use strict';

const Angle = {
  canvas: null, ctx: null,
  round: 1, total: 5, score: 0,
  target: 0, current: 0, locked: false,
  OX: 450, OY: 460, R: 400,

  init() {
    this.canvas = document.getElementById('ag-canvas');
    if (!this.canvas || !this.canvas.width) return;
    this.ctx = this.canvas.getContext('2d');
    this.OX = this.canvas.width * 0.5;
    this.OY = this.canvas.height - 60;
    this.R = Math.min(this.OX - 50, this.canvas.width - this.OX - 50, this.OY - 60);
    this.bind();
    this.newTarget();
    this.draw();
  },

  newTarget() {
    this.target = G.randInt(5, 175);
    this.current = 0;
    this.locked = false;
    const slider = document.getElementById('ag-slider');
    slider.value = 0;
    document.getElementById('ag-current').textContent = '0°';
    document.getElementById('ag-target').textContent = this.target + '°';
    const msg = document.getElementById('ag-msg');
    msg.className = 'msg';
    msg.innerHTML = '';
    this.draw();
  },

  updateCurrent(v) {
    this.current = v;
    document.getElementById('ag-current').textContent = v + '°';
    this.draw();
  },

  submit() {
    if (this.locked) return;
    this.locked = true;
    const diff = Math.abs(this.current - this.target);
    let stars = 0;
    if (diff <= 2) stars = 3;
    else if (diff <= 5) stars = 2;
    else if (diff <= 10) stars = 1;
    this.score += stars;
    const msg = document.getElementById('ag-msg');
    if (stars >= 2) SFX.win(); else SFX.ok();
    const starHtml = `<span class="stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}">★</span>`).join('')}</span>`;
    msg.className = 'msg ' + (stars > 0 ? 'ok' : 'err') + ' show';
    msg.innerHTML = stars > 0
      ? `实际 ${this.current}°，目标 ${this.target}°，偏差 ${diff}° → ${starHtml}`
      : `偏差 ${diff}° 有点大啦！目标是 ${this.target}°，记住感觉，再来一次。`;
    document.getElementById('ag-score').textContent = `⭐ ${this.score}`;
    this.draw();
  },

  next() {
    SFX.click();
    if (this.round >= this.total) {
      this.round = 1;
      this.score = 0;
      const msg = document.getElementById('ag-msg');
      msg.className = 'msg info show';
      msg.innerHTML = '🏁 本轮训练完成！再来 5 轮，继续磨练角度直觉。';
    } else {
      this.round++;
    }
    document.getElementById('ag-round').textContent = `第 ${this.round} / ${this.total} 轮`;
    this.newTarget();
  },

  draw() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    /* 背景网格 */
    ctx.strokeStyle = 'rgba(0,240,255,0.05)';
    for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const { OX, OY, R } = this;
    const pt = (deg, r) => ({
      x: OX + r * Math.cos(deg * Math.PI / 180),
      y: OY - r * Math.sin(deg * Math.PI / 180)
    });

    /* 半圆底座 */
    ctx.beginPath();
    ctx.arc(OX, OY, R, Math.PI, 0);
    ctx.strokeStyle = 'rgba(139,147,201,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 刻度：每 10°，主刻度每 30° */
    for (let d = 0; d <= 180; d += 5) {
      const major = d % 30 === 0;
      const p1 = pt(d, R - (major ? 14 : 8));
      const p2 = pt(d, R);
      ctx.strokeStyle = major ? 'rgba(0,240,255,0.7)' : 'rgba(139,147,201,0.35)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      if (major) {
        const lp = pt(d, R - 30);
        ctx.font = '13px "Segoe UI", sans-serif';
        ctx.fillStyle = 'rgba(139,147,201,0.8)';
        ctx.textAlign = 'center';
        ctx.fillText(d + '°', lp.x, lp.y);
      }
    }

    /* 当前指针的扇形（发光） */
    if (this.current > 0) {
      const cur = pt(this.current, R * 0.96);
      ctx.beginPath();
      ctx.moveTo(OX, OY);
      ctx.lineTo(cur.x, cur.y);
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;
      /* 指针头 */
      ctx.beginPath();
      ctx.arc(cur.x, cur.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    /* 目标射线（金色虚线） */
    const tp = pt(this.target, R * 0.88);
    ctx.save();
    ctx.strokeStyle = '#ffc94d';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.shadowColor = '#ffc94d';
    ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.moveTo(OX, OY); ctx.lineTo(tp.x, tp.y); ctx.stroke();
    ctx.restore();

    /* 偏差弧（提交后） */
    if (this.locked) {
      const a1 = Math.min(this.current, this.target);
      const a2 = Math.max(this.current, this.target);
      const ok = Math.abs(this.current - this.target) <= 5;
      ctx.beginPath();
      ctx.arc(OX, OY, R * 0.6, (180 - a2) * Math.PI / 180, (180 - a1) * Math.PI / 180);
      ctx.strokeStyle = ok ? '#00ffa3' : '#ff4d6d';
      ctx.lineWidth = 5;
      ctx.shadowColor = ok ? '#00ffa3' : '#ff4d6d';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    /* 中心点 */
    ctx.beginPath();
    ctx.arc(OX, OY, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;

    /* 读数 */
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00f0ff';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 12;
    ctx.fillText(`你的角度：${this.current}°`, W / 2, H - 24);
    ctx.shadowBlur = 0;
  },

  bind() {
    if (this.bound) return;
    this.bound = true;
    const slider = document.getElementById('ag-slider');
    slider.addEventListener('input', () => {
      this.updateCurrent(parseInt(slider.value, 10));
    });
  }
};

window.Angle = Angle;
