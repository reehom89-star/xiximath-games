/* 几何空间站 · 算法逻辑自测（Node 运行） */
'use strict';
const fs = require('fs');
const vm = require('vm');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ✓ ' + name); }
  else { failed++; console.error('  ✗ FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

/* 加载 geom-core.js 的纯算法部分 */
const coreSrc = fs.readFileSync('js/geom-core.js', 'utf8');
const algoSrc = coreSrc.slice(0, coreSrc.indexOf('/* ---------- SPA 导航 ---------- */'));
const ctx = vm.createContext({ window: {}, console });
vm.runInContext(algoSrc + '\n;this.__T={G:G,POLY:POLY,G3D:G3D,SHAPES:SHAPES};', ctx);
const { G, POLY, G3D, SHAPES } = ctx.__T;

console.log('== POLY 多边形工具 ==');
const sq = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
const hull = POLY.hull(sq);
check('正方形凸包 4 点', hull.length === 4, 'got ' + hull.length);
check('凸包面积 = 4', Math.abs(POLY.area(hull)) === 4, POLY.area(hull));
check('同多边形 IoU = 1', Math.abs(POLY.iou(sq, sq) - 1) < 1e-9, POLY.iou(sq, sq));
const sq2 = [{ x: 5, y: 5 }, { x: 7, y: 5 }, { x: 7, y: 7 }, { x: 5, y: 7 }];
check('不相交 IoU = 0', POLY.iou(sq, sq2) === 0, POLY.iou(sq, sq2));
const overlap = POLY.iou(sq, [{ x: 1, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2 }, { x: 1, y: 2 }]);
check('相交 IoU > 0', overlap > 0 && overlap < 1, overlap);
check('点在多边形内', POLY.contains(sq, 1, 1) && !POLY.contains(sq, 3, 1));
/* 共线点凸包 */
const col = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }];
check('共线点凸包退化安全', POLY.hull(col).length >= 2);
/* 归一化 */
const n = POLY.normalize(sq, 200, 100, 10);
check('归一化适配目标框', n.pts.every(p => p.x >= 0 && p.x <= 200 && p.y >= 0 && p.y <= 100), JSON.stringify(n.pts[0]));

console.log('== 七巧板 defs 质心（应为原点）==');
const tgSrc = fs.readFileSync('js/game-tangram.js', 'utf8');
const tgCtx = vm.createContext({ window: {}, console });
vm.runInContext(tgSrc + '\n;this.__T2={Tangram:Tangram};', tgCtx);
const defs = tgCtx.__T2.Tangram.defs;
defs.forEach((d, i) => {
  let cx = 0, cy = 0;
  d.pts.forEach(p => { cx += p[0]; cy += p[1]; });
  cx /= d.pts.length; cy /= d.pts.length;
  check(`块 ${i}「${d.name}」质心≈原点`, Math.abs(cx) < 0.01 && Math.abs(cy) < 0.01, `(${cx}, ${cy})`);
});

console.log('== 展开图：11 种正确图互不相同 ==');
const netSrc = fs.readFileSync('js/game-net.js', 'utf8');
const netCtx = vm.createContext({ window: {}, console });
vm.runInContext(netSrc + '\n;this.__T3={Net:Net};', netCtx);
const Net = netCtx.__T3.Net;
check('正确展开图恰好 11 种', Net.correctNets.length === 11, Net.correctNets.length);
const canon = (cells) => cells.slice().map(c => c.join(',')).sort().join('|');
const uniq = new Set(Net.correctNets.map(x => canon(x.cells)));
check('11 种互不重复', uniq.size === 11, uniq.size);
/* 错误图不应与正确图重复 */
const wrongDup = Net.wrongNets.filter(w => uniq.has(canon(w.cells)));
check('错误图不与正确图重复', wrongDup.length === 0, JSON.stringify(wrongDup));

console.log('== 截面：平面与立方体交点 ==');
/* 复刻 game-section 的数学（法向量 + 棱交点 + 去重） */
const cubeVerts = SHAPES.cube.verts;
const cubeEdges = SHAPES.cube.edges;
function sectionCount(tilt, spin, pos) {
  const th = tilt * Math.PI / 180, ph = spin * Math.PI / 180;
  const ny = Math.cos(th), nz = Math.sin(th);
  const n = { x: -Math.sin(ph) * ny, y: Math.cos(ph) * ny, z: nz };
  const f = p => n.x * p.x + n.y * p.y + n.z * p.z - pos;
  const pts = [];
  for (const [a, b] of cubeEdges) {
    const fa = f(cubeVerts[a]), fb = f(cubeVerts[b]);
    if (fa * fb < 0) {
      const t = fa / (fa - fb);
      pts.push({ x: cubeVerts[a].x + t * (cubeVerts[b].x - cubeVerts[a].x), y: cubeVerts[a].y + t * (cubeVerts[b].y - cubeVerts[a].y), z: cubeVerts[a].z + t * (cubeVerts[b].z - cubeVerts[a].z) });
    }
  }
  const uniq = [];
  for (const p of pts) {
    if (!uniq.some(q => G.dist(p.x, q.x, p.y, q.y) < 1e-4 && Math.abs(p.z - q.z) < 1e-4)) uniq.push(p);
  }
  return uniq.length;
}
check('水平中切 (0,0,0) → 四边形', sectionCount(0, 0, 0) === 4, sectionCount(0, 0, 0));
check('正六边形可达（tilt=35,spin=-45）', sectionCount(35, -45, 0) === 6, sectionCount(35, -45, 0));
/* 随机探索：边数分布应在 0-6 且不出现 >6 */
const dist = {};
let any3 = false, any5 = false;
for (let i = 0; i < 4000; i++) {
  const c = sectionCount(G.randInt(-85, 85), G.randInt(-85, 85), G.rand(-0.55, 0.55));
  dist[c] = (dist[c] || 0) + 1;
  if (c === 3) any3 = true;
  if (c === 5) any5 = true;
}
check('随机截面边数 ∈ 0..6', Object.keys(dist).every(k => +k <= 6), JSON.stringify(dist));
check('随机截面出现三角形', any3, JSON.stringify(dist));
check('随机截面出现五边形', any5, JSON.stringify(dist));
check('随机截面出现六边形', (dist[6] || 0) > 0, JSON.stringify(dist));

console.log('== 光影投影：凸包 IoU 行为 ==');
/* 同角度 IoU=1；±1° 偏差应接近 1（滑块步进 1° 可精确到达） */
let minOff1 = 1, worstShape = '';
for (const key of Object.keys(SHAPES)) {
  for (let i = 0; i < 120; i++) {
    const tx = G.randInt(0, 359), ty = G.randInt(0, 359);
    const hullA = POLY.hull(G3D.projectFlat(SHAPES[key].verts, tx * Math.PI / 180, ty * Math.PI / 180, 0));
    const hullB = POLY.hull(G3D.projectFlat(SHAPES[key].verts, (tx + 1) * Math.PI / 180, ty * Math.PI / 180, 0));
    const iou = POLY.iou(hullA, hullB);
    if (iou < minOff1) { minOff1 = iou; worstShape = key; }
  }
  /* 精确角度必须 = 1 */
  const tx = 123, ty = 200;
  const h1 = POLY.hull(G3D.projectFlat(SHAPES[key].verts, tx * Math.PI / 180, ty * Math.PI / 180, 0));
  const h2 = POLY.hull(G3D.projectFlat(SHAPES[key].verts, tx * Math.PI / 180, ty * Math.PI / 180, 0));
  check(`${key} 精确角度 IoU = 1`, Math.abs(POLY.iou(h1, h2) - 1) < 1e-9);
}
check(`±1° 偏差最小 IoU 仍接近 1（阈值 0.95 可达）`, minOff1 >= 0.95, `min=${minOff1} (${worstShape})`);
/* 完全不同的角度平均 IoU 应明显低（个别对称等价角除外，如正方体 90° 对称） */
let sum = 0, cnt = 0;
for (const key of Object.keys(SHAPES)) {
  for (let i = 0; i < 120; i++) {
    const tx = G.randInt(0, 359), ty = G.randInt(0, 359);
    const a = POLY.hull(G3D.projectFlat(SHAPES[key].verts, tx * Math.PI / 180, ty * Math.PI / 180, 0));
    const dx = G.randInt(30, 180), dy = G.randInt(30, 180);
    const b = POLY.hull(G3D.projectFlat(SHAPES[key].verts, (tx + dx) % 360 * Math.PI / 180, (ty + dy) % 360 * Math.PI / 180, 0));
    sum += POLY.iou(a, b); cnt++;
  }
}
check('随机远角平均 IoU 明显 < 0.7（题目有区分度）', sum / cnt < 0.7, 'avg=' + (sum / cnt).toFixed(3));

console.log('== 镜像：对称闭包 ==');
/* 复刻 Mirror 逻辑的简化验证：v 轴对称下闭包正确性 */
function shouldSet(N, axis, puzzle) {
  const s = new Set(puzzle);
  for (const key of puzzle) {
    const [r, c] = key.split(',').map(Number);
    const m = axis === 'v' ? [[r, N - 1 - c]] : axis === 'h' ? [[N - 1 - r, c]] : [[r, N - 1 - c], [N - 1 - r, c], [N - 1 - r, N - 1 - c]];
    for (const [r2, c2] of m) s.add(r2 + ',' + c2);
  }
  return s;
}
const puz = new Set(['1,1', '2,3']);
const sc = shouldSet(8, 'v', puz);
check('竖直镜像闭包含题面', sc.has('1,1'));
check('竖直镜像闭包含镜像格', sc.has('1,6') && sc.has('2,4'));
const sc2 = shouldSet(8, 'both', new Set(['1,1']));
check('双轴镜像闭包 4 角', sc2.has('1,1') && sc2.has('1,6') && sc2.has('6,1') && sc2.has('6,6'));

console.log(failed === 0 ? '\n✅ 全部通过' : `\n❌ ${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
