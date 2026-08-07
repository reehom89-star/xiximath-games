/* 几何空间站 · 浏览器环境冒烟测试
 * 用 stub 模拟 DOM/Canvas，验证每个游戏 init() 都能运行且产生绘制输出 */
'use strict';
const fs = require('fs');
const vm = require('vm');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('  ✓ ' + name);
  else { failed++; console.error('  ✗ FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

/* ---------- DOM/Canvas stub ---------- */
function makeCtx() {
  const stats = { draw: 0, fill: 0, stroke: 0 };
  const ctx = {
    stats,
    canvas: null,
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, font: '', textAlign: '',
    beginPath() { }, moveTo() { }, lineTo() { }, closePath() { },
    fill() { stats.fill++; stats.draw++; },
    stroke() { stats.stroke++; stats.draw++; },
    fillRect() { stats.fill++; stats.draw++; },
    strokeRect() { stats.stroke++; stats.draw++; },
    clearRect() { }, arc() { }, setLineDash() { }, fillText() { },
    save() { }, restore() { }, createLinearGradient() { return { addColorStop() { } }; }
  };
  return ctx;
}

const elements = {};
const rafCallbacks = [];
const listeners = [];
function makeEl(id) {
  if (elements[id]) return elements[id];
  const ctx = makeCtx();
  const el = {
    id, ctx, value: 0, innerHTML: '', style: {}, dataset: {},
    width: 900, height: 600, appendCount: 0, children: [],
    classList: { add() { }, remove() { } },
    getContext() { return ctx; },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; },
    addEventListener() { listeners.push({ el: this, args: arguments }); },
    setPointerCapture() { },
    querySelector() { return makeEl(id + ':child-canvas'); },
    appendChild(child) { this.appendCount++; this.children.push(child); return child; },
    setAttribute() { }
  };
  elements[id] = el;
  return el;
}

const windowStub = {
  addEventListener() { },
  setTimeout: (fn) => { fn(); return 0; },
  scrollTo() { },
  AudioContext: function () { throw new Error('no audio'); },
  webkitAudioContext: undefined,
  location: { href: '' },
  innerWidth: 1280, innerHeight: 800,
  requestAnimationFrame(fn) { rafCallbacks.push(fn); return rafCallbacks.length; }
};
const documentStub = {
  getElementById(id) { return makeEl(id); },
  querySelectorAll() { return []; },
  querySelector() { return makeEl('qs'); },
  createElement(tag) { return makeEl('created-' + tag + '-' + Math.random()); }
};

const ctx2 = vm.createContext({ window: windowStub, document: documentStub, console, Math, JSON, setTimeout: (fn) => { fn(); return 0; }, clearTimeout() { }, requestAnimationFrame: windowStub.requestAnimationFrame });
windowStub.self = windowStub;

/* ---------- 加载核心与游戏 ---------- */
const files = ['js/geom-core.js', 'js/game-tangram.js', 'js/game-mirror.js', 'js/game-angle.js', 'js/game-net.js', 'js/game-shadow.js', 'js/game-section.js'];
for (const f of files) {
  try {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx2, { filename: f });
    console.log('加载 OK: ' + f);
  } catch (e) {
    failed++;
    console.error('  ✗ 加载失败 ' + f + ': ' + e.message);
  }
}

/* ---------- 每个游戏 init 冒烟 ---------- */
const games = ['Tangram', 'Mirror', 'Angle', 'Net', 'Shadow', 'Section'];
for (const g of games) {
  const w = vm.runInContext('window', ctx2);
  check(`window.${g} 已挂载`, typeof w[g] === 'object' && typeof w[g].init === 'function', typeof w[g]);
  if (typeof w[g] !== 'object') continue;
  const before = Object.keys(elements).length;
  try {
    w[g].init();
    /* 统计该游戏画布绘制量 */
    let draws = 0;
    for (const id of Object.keys(elements)) {
      if (elements[id].ctx) draws += elements[id].ctx.stats.draw;
    }
    check(`${g}.init() 无异常`, true);
    check(`${g} 画布有绘制输出（非空白）`, draws > 0, 'draw=' + draws);
  } catch (e) {
    failed++;
    console.error('  ✗ ' + g + '.init() 抛异常: ' + e.message + '\n    ' + e.stack.split('\n').slice(0, 3).join('\n    '));
  }
}

/* ---------- Net 渲染选项卡片 ---------- */
try {
  const w = vm.runInContext('window', ctx2);
  const optBox = elements['nt-options'];
  optBox.appendCount = 0; /* render() 内部会先清空容器，重置计数再验证本次渲染 */
  w.Net.render();
  check('Net 渲染 4 个选项卡片', optBox.appendCount === 4, 'append=' + optBox.appendCount);
  /* 模拟点击正确项 */
  const before = w.Net.score;
  const ci = w.Net.correctIdx;
  w.Net.pick(ci, { classList: { add() { } } }, w.Net.options[ci]);
  check('Net 选正确答案加分', w.Net.score === before + 1, `score ${before}→${w.Net.score}`);
} catch (e) {
  failed++;
  console.error('  ✗ Net 交互异常: ' + e.message);
}

/* ---------- 七巧板复核机制 ---------- */
try {
  const w = vm.runInContext('window', ctx2);
  const T = w.Tangram;
  /* 尺寸正确性：标准七巧板规格（总面积 = 4，与 2×2 大正方形目标一致） */
  const expAreas = [1, 1, 0.5, 0.5, 0.5, 0.25, 0.25];
  const areas = T.defs.map(d => {
    const pts = d.pts.map(p => ({ x: p[0], y: p[1] }));
    return Math.abs((vm.runInContext('POLY', ctx2)).area(pts));
  });
  const total = areas.reduce((s, a) => s + a, 0);
  check('7 块总面积 = 4（标准七巧板规格）', Math.abs(total - 4) < 0.01, 'total=' + total.toFixed(3));
  check('每块面积符合标准规格', areas.every((a, i) => Math.abs(a - expAreas[i]) < 0.01), areas.map(a => a.toFixed(2)).join(','));
  T.level = 0;
  T.init();
  /* 把两块叠在一起 → 应被复核发现 */
  T.pieces[1].pos = { x: T.pieces[0].pos.x, y: T.pieces[0].pos.y };
  const a2 = T.audit();
  check('重叠块被复核拦截', a2.overlaps.length > 0 && !a2.ok, JSON.stringify(a2.overlaps));
  /* 乱放 → 不应触发完成 */
  T.resetPieces(true);
  check('乱放不触发完成', T.checkComplete() === false);
  /* 复核按钮逻辑无异常 */
  T.auditNow();
  check('auditNow 反馈无异常', true);
} catch (e) {
  failed++;
  console.error('  ✗ 七巧板复核异常: ' + e.message);
}

/* ---------- 其他轻量交互 ---------- */
try {
  const w = vm.runInContext('window', ctx2);
  w.Angle.updateCurrent(47);
  w.Angle.submit();
  check('Angle 提交计分无异常', w.Angle.locked === true);
  w.Tangram.rotateSel();
  w.Mirror.click(0, 4);
  w.Mirror.check();
  w.Shadow.next();
  w.Section.guess(4);
  check('轻量交互（旋转/点击/校验/下一关/预测）均无异常', true);
} catch (e) {
  failed++;
  console.error('  ✗ 交互异常: ' + e.message);
}

console.log(failed === 0 ? '\n✅ 冒烟测试全部通过' : `\n❌ ${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
