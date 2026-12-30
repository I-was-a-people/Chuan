/* ====================================================================
   世界数据：山脉高度场 / 湖泊形状
   文件：js/10-world-data.js    载入顺序：02 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 2 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 世界数据：山 / 湖 ======================= */
/* 山不是球体：由多个不规则子峰在高度场叠出的棱面山脉，碰撞与视觉完全共用同一函数 */
var mountainCache = new Map(), lakeCellCache = new Map(), nearCache = new Map();
/* 孤立山包已按用户要求去掉：改为世界坐标上跨区块连续的山脉脊线场 */
function mountainFor(cx, cz) { return null; }

/* 山脉：两组不同走向的大尺度山系叠加 + 低频蜿蜒，像喜马拉雅那样一条条横贯视野。
   完全由世界坐标决定，所以跨区块无缝，绝不会退化成一个个孤立圆锥。 */
function ridgeField(x, z) {
  var w1 = (fbm(x * 0.00042 - 13.1, z * 0.00042 + 7.9) - 0.5) * 1.15;
  var w2 = (fbm(x * 0.00027 + 5.7, z * 0.00027 - 19.3) - 0.5) * 0.85;
  var q1 = (x * 0.62 + z * 0.78) * 0.00072 * 6.283185 + w1;
  var q2 = (-x * 0.31 + z * 0.95) * 0.00038 * 6.283185 + w2;
  var b1 = Math.pow(Math.max(0, Math.sin(q1)), 2.2);
  var b2 = Math.pow(Math.max(0, Math.sin(q2)), 2.8);
  // 沿山脉走向的高低起伏：有主峰与鞍部，但脊线始终连着
  var along = 0.62 + 0.38 * fbm(x * 0.0013 + 21.7, z * 0.0013 - 5.3);
  return (b1 * 0.78 + b2 * 0.40) * along;
}
/* 山脉中拔起的极高峰（珠峰感）：沿脊线拉长的隆起，不是孤立圆锥 */
function summitField(x, z) {
  var s = fbm(x * 0.00095 + 41.2, z * 0.00095 - 18.6);
  return Math.pow(smooth(0.60, 0.76, s), 2.0);
}
/* 湖岸形状：多组低频谐波叠出内湾 / 半岛 / 狭长臂，128 个方位的半径倍率表。
   水面几何、地形削平、草树避让、湖面碰撞全部读同一张表，形状绝对一致、绝不翘起。 */
function makeLakeShape(seed) {
  var s = new Float32Array(128);
  var q = mulberry32(Math.floor(seed * 10000) + 733);
  var k2 = 2 + Math.floor(q() * 2), k3 = 3 + Math.floor(q() * 2), k5 = 5 + Math.floor(q() * 3);
  var p1 = q() * 6.283, p2 = q() * 6.283, p3 = q() * 6.283, p4 = q() * 6.283;
  for (var i = 0; i < 128; i++) {
    var a = i * 6.2831853 / 128;
    var w = 1 + 0.30 * Math.sin(a * k2 + p1)
            + 0.21 * Math.sin(a * k3 - p2)
            + 0.13 * Math.sin(a * k5 + p3)
            + 0.065 * Math.sin(a * 9 - p4)
            + 0.035 * Math.sin(a * 15 + p1 * 2.1);
    s[i] = Math.max(0.45, w);
  }
  return s;
}
function lakeShapeAt(L, a) {
  if (a < 0) a += 6.2831853;
  var f = a * (128 / 6.2831853), i = Math.floor(f), t = f - i;
  return L.shape[i & 127] * (1 - t) + L.shape[(i + 1) & 127] * t;
}
/* 归一化湖内距离：< 1 在水里；水面铺到 0.94，0.94~1 露出一圈浅滩岸坡 */
function lakeNorm(L, dx, dz) {
  var q2 = dx * dx + dz * dz;
  if (q2 > L.reach * L.reach) return 2.0;
  var d = Math.sqrt(q2);
  if (d < 1e-6) return 0;
  var a = Math.atan2(dz, dx); if (a < 0) a += 6.2831853;
  return d / (L.r * lakeShapeAt(L, a));
}
function lakeRadiusAt(L, a) { return L.r * lakeShapeAt(L, a); }
/* 纯确定性候选：不查其它格，避免 lakeForCell 递归 */
function lakeCore(gx, gz) {
  var r = mulberry32(chunkSeed(gx, gz) ^ 0x7a3f19c5);
  if (r() >= 0.66) return null;
  var span = LAKE_GRID * CHUNK, bx = 0, bz = 0, bv = 1e9;
  for (var cs = 0; cs < 14; cs++) {
    var px = (gx + 0.5 + (r() - 0.5) * 0.24) * span;
    var pz = (gz + 0.5 + (r() - 0.5) * 0.24) * span;
    var v = ridgeField(px, pz) * 300 + baseHeight(px, pz) * 0.05;
    if (v < bv) { bv = v; bx = px; bz = pz; }
  }
  return { x: bx, z: bz, r: 280 + r() * 180, s: r() * 100 };
}
/* 超大湖：整片水域独立于区块，形状不规则且横跨多个区块 */
function lakeForCell(gx, gz) {
  var key = gx + ',' + gz;
  if (lakeCellCache.has(key)) return lakeCellCache.get(key);
  var c = lakeCore(gx, gz), out = null;
  if (c) {
    // 相邻格都按同一规则让位：两个湖不会叠在一起出现两层水面
    var rad = c.r;
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      var o = lakeCore(gx + a, gz + b);
      if (!o) continue;
      var ddx = c.x - o.x, ddz = c.z - o.z, dd = Math.sqrt(ddx * ddx + ddz * ddz);
      if (dd < (c.r + o.r) * 1.02) rad = Math.min(rad, Math.max(180, dd * 0.46));
    }
    if (rad > 190) {
      var L = { x: c.x, z: c.z, r: rad, seed: c.s, shape: makeLakeShape(c.s) };
      var mx = 0; for (var si = 0; si < 128; si++) mx = Math.max(mx, L.shape[si]);
      L.reach = L.r * mx;
      // 水位：沿不规则岸线一圈取最低，水面绝不高于周围陆地
      var lv = baseHeight(L.x, L.z);
      for (var s2 = 0; s2 < 24; s2++) {
        var ang = s2 * 6.2831853 / 24, rr2 = lakeRadiusAt(L, ang) + 55;
        var bh = baseHeight(L.x + Math.cos(ang) * rr2, L.z + Math.sin(ang) * rr2);
        if (bh < lv) lv = bh;
      }
      L.level = lv - 1.2;
      L.cx = Math.floor(L.x / CHUNK); L.cz = Math.floor(L.z / CHUNK);
      out = L;
    }
  }
  lakeCellCache.set(key, out);
  return out;
}

function nearData(cx, cz) {
  var key = cx + ',' + cz;
  if (nearCache.has(key)) return nearCache.get(key);
  var ms = [], ls = [];
  for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
    var m = mountainFor(cx + a, cz + b);
    if (m) ms.push(m);
  }
  // 收集所有可能碰到本区块的超大湖；多留一个区块余量，保证区块边界地形连续
  var gx0 = Math.floor(cx / LAKE_GRID), gz0 = Math.floor(cz / LAKE_GRID);
  for (var ga = -2; ga <= 2; ga++) for (var gb = -2; gb <= 2; gb++) {
    var L = lakeForCell(gx0 + ga, gz0 + gb);
    if (!L) continue;
    var qx = clamp(L.x, cx * CHUNK, (cx + 1) * CHUNK);
    var qz = clamp(L.z, cz * CHUNK, (cz + 1) * CHUNK);
    var ddx = L.x - qx, ddz = L.z - qz, reach = L.reach + CHUNK;
    if (ddx * ddx + ddz * ddz < reach * reach) ls.push(L);
  }
  var d = { mountains: ms, lakes: ls };
  nearCache.set(key, d);
  return d;
}

function baseHeight(x, z) {
  return (fbm(x * 0.0032, z * 0.0032) - 0.5) * 22            // 大尺度：连绵丘陵
       + (fbm(x * 0.011 + 17.3, z * 0.011 - 9.1) - 0.5) * 9  // 中尺度：起伏与凹地
       + (fbm(x * 0.028 - 4.7, z * 0.028 + 8.2) - 0.5) * 3.4 // 小尺度：地表凹凸
       + (vnoise(x * 0.05, z * 0.05) - 0.5) * 1.4;
}
/* 森林覆盖度：低频噪声 -> 一部分地区成片有林，一部分地区几乎没有树 */
function forestAt(x, z) {
  return smooth(0.42, 0.60, fbm(x * 0.0019 + 31.7, z * 0.0019 - 12.4));
}
/* 山体：多子峰叠加 + 方位锯齿 -> 轮廓不规则，全部由平面三角构成 */
function terrainAt(x, z, data) {
  var h = baseHeight(x, z);
  // 连续山脉：脊线场 + 多尺度棱面锯齿（全部平面三角、无曲面），高度是旧版孤立峰的 3 倍以上
  var rf = ridgeField(x, z);
  if (rf > 0.001) {
    var jag = 0.70 + 0.30 * vnoise(x * 0.016 + 3.1, z * 0.016 - 8.4)
            + 0.13 * Math.sin(x * 0.052 + z * 0.029) * Math.sin(z * 0.044 - x * 0.021);
    var bulk = MASSIF_H + 240 * fbm(x * 0.0017 - 33.2, z * 0.0017 + 11.6);
    h += rf * bulk * jag;
    h += rf * summitField(x, z) * 460;   /* v23：雪线主峰更尖更高 */      // 山脉中拔起的极高峰，仍连着脊线
  }
  // 湖：把地面压成平底，水面是完全水平的圆盘
  var ls = data.lakes;
  for (var k = 0; k < ls.length; k++) {
    var L = ls[k], dx2 = x - L.x, dz2 = z - L.z;
    var q2 = dx2 * dx2 + dz2 * dz2;
    if (q2 > L.reach * L.reach) continue;      // 平方距离预筛：超大湖也不拖慢地形生成
    var nl = lakeNorm(L, dx2, dz2);            // 与水面几何共用同一张不规则岸线表
    if (nl >= 1) continue;
    var t = smooth(0, 0.30, 1 - nl);            // 不规则岸线外留一圈缓岸坡
    h = lerp(h, L.level - 1.35, t);
  }
  return h;
}
function groundAt(x, z) { return terrainAt(x, z, nearData(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); }
function lakeAt(x, z) {
  var ls = nearData(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).lakes;
  for (var i = 0; i < ls.length; i++) {
    var L = ls[i], dx = x - L.x, dz = z - L.z;
    if (dx * dx + dz * dz > L.reach * L.reach) continue;
    if (lakeNorm(L, dx, dz) < 1) return L;
  }
  return null;
}
function slopeAt(x, z) {
  var e = 3.0;
  return Math.abs(groundAt(x + e, z) - groundAt(x - e, z)) + Math.abs(groundAt(x, z + e) - groundAt(x, z - e));
}

/* 村庄：应用户要求已完全移除 */

/* 参考现实：草原是"一片一片"的，只在平缓谷地；山坡、雪线、裸岩、湖岸都不长草。
   JS 与 GLSL 共用完全相同的低频正弦公式，保证实体草与地面草皮严格对齐。 */
function grassRegion(x, z) {
  var a = Math.sin(x * 0.0022 + 0.62) * Math.sin(z * 0.0026 - 0.41);
  var b = Math.sin(x * 0.0011 + z * 0.0013 + 1.9);
  var n = 0.50 + 0.30 * a + 0.165 * b;
  var home = 1 - smooth(120, 620, Math.sqrt(x * x + z * z));
  n += home * 0.16;
  return smooth(0.46, 0.68, n);
}
var GLSL_GREGION = [
  'float gRegion(vec2 p){',
  '  float a = sin(p.x*0.0022+0.62)*sin(p.y*0.0026-0.41);',
  '  float b = sin(p.x*0.0011+p.y*0.0013+1.9);',
  '  float n = 0.50 + 0.30*a + 0.165*b;',
  '  float home = 1.0 - smoothstep(120.0, 620.0, length(p));',
  '  n += home*0.16;',
  '  return smoothstep(0.46, 0.68, n);',
  '}'
].join('\n');

/* 第三人称角色：按手绘几何面构造，脚尖 y=0、正面朝 -Z */
var HERO_SCALE = 1.0;

/* 湖岸：读 lakeForCell 生成的 128 方位半径表，做出明显的内湾 / 半岛 / 狭长臂。
   仍是完全水平的平面三角扇（顶点 y 恒为 0、法线 +Y），垂直方向绝不弯曲。 */
function lakeFaceGeometry(L) {
  var N = 128, p = [], uv = [], nr = [], R = L.r * 0.94;
  function put(x, z) {
    p.push(x, 0, z);
    uv.push(0.5 + x / (2 * L.reach), 0.5 - z / (2 * L.reach));
    nr.push(0, 1, 0);
  }
  for (var j = 0; j < N; j++) {
    var a0 = j * 6.2831853 / N, a1 = (j + 1) * 6.2831853 / N;
    var r0 = R * L.shape[j], r1 = R * L.shape[(j + 1) % N];
    put(0, 0);
    put(Math.cos(a1) * r1, Math.sin(a1) * r1);   // A,C,B 绕序 -> 法线 +Y
    put(Math.cos(a0) * r0, Math.sin(a0) * r0);
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new T.Float32BufferAttribute(nr, 3));
  g.computeBoundingSphere();
  return g;
}
