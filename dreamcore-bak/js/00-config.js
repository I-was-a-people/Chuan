/* ====================================================================
   全局配置常量与数学工具
   文件：js/00-config.js    载入顺序：01 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 1 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

var T = window.THREE;
var loading = document.getElementById('loading');
if (!T) { loading.innerHTML = '<div class="t">渲染引擎加载失败</div>'; throw new Error('three.js 未加载'); }

/* ======================= 配置 ======================= */
var CHUNK = 200;
var LAKE_GRID = 6;              // 每 6x6 区块一个候选湖：有水必是横跨多区块的超大湖
var RADIUS = 4;                 // 9x9 = 81 区块，边缘远在雾外
var SEG = 44;                   // 地形网格分段（全部为平面三角形）
var FOG_NEAR = 820, FOG_FAR = 1620;  /* v23：山更高，雾距相应拉远 */  // 拉远雾距：山是实体，不再被雾吃成半透明
var FOG_COLOR = 0xa9b0b4;      // 冷灰：与白/灰山体同色系，山不会被"洗掉"
var CYCLE = 3.6;                // 草折断—重组周期 < 4 秒
var GRASS_H0 = 0.13;            // 折断点再压低
var GRASS_H1 = 0.54;            // 上截二次折断的关节
var GRASS_GRID = 100;   /* v23：漫山遍野的草原密度，兼顾生成性能 */            // 分层采样单元：加密后每格必有草，格内位置 / 高低 / 斑块全随机
var SHARDS_PER = 1;             // 碎块只在少数草上出现：折断时零零散散，不铺天盖地
var SHARD_RATE = 0.34;
var SHARD_ANCHOR = 8;           // 每隔 8 格放一个草毯托举碰撞锚点
var MAX_EYE = 150, MIN_EYE = 1.7;    // 山脉变高，允许升到更高处看连绵山脊
var FLY_CEIL = 1100, flyMode = false; // 飞行模式：脱离贴地锁定，可俯冲爬升、飞越山脊
var CAM_R = 0.75;
var WIND = new T.Vector2(0.94, 0.34).normalize();   // 全局唯一风向：草浪与倒伏方向完全一致
var EXPOSURE = 0.72;            // 白地面整体更亮，略降曝光守住「不要太亮」
var REFL_GAIN = 1.45;           // 实时反射二次色调映射的亮度补偿
var MASSIF_H = 1280;            /* v23：山脉整体再拔高，贴近现实高山 */             // 山脉基础高度：旧版孤立峰的 3 倍以上

var COL = {
  groundLow: 0xe6e7e3,          // 低地 · 柔白
  groundHigh: 0x8c979e,         // 山体 · 明确的实体灰（不透明、有明暗面）
  meadow: 0xf1f1ec,             // 草甸 · 再亮一层白
  lakeBed: 0x3d4b50,
  trunk: 0x8a8f82,
  crown: 0x5d7355,              // 针叶林 · 深绿
  grass: 0x6f9c3c,              // 草叶 · 饱和绿
  grassSoft: 0xb6c98a,
  shard: 0x9db46b,
  water: 0x33454e,              // 湖水 · 深冷蓝灰
  ripple: 0x9fb0b4,
  rock: 0x6a6f6c,
  snow: 0xf3f5f4,              // 雪线 · 明确的白
  rockMid: 0x7a858c,           // 山腰岩带 · 深灰
  flowerA: 0xf6ecd2,           // 野花 · 奶白
  flowerB: 0xd9c9de,           // 野花 · 淡紫
  bush: 0x76936a,              // 灌木 · 浅绿
  cloud: 0xe9ecea,             // 块状云 · 亮白灰
  heroShell: 0xf1f4f2,         // 角色 · 光的躯体
  heroFrame: 0xbcc9d3,         // 角色 · 冷灰外框
  heroCore: 0xfff3d4,          // 角色 · 光核
  sun: 0xeadfbe,
  sunEdge: 0xd8bd8e
};

/* ======================= 数学 ======================= */
function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }
function hash2(x, y) {
  var n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function fbm(x, y) {
  var s = 0, amp = 0.5, f = 1;
  for (var i = 0; i < 3; i++) { s += amp * vnoise(x * f, y * f); f *= 2.03; amp *= 0.5; }
  return s;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function chunkSeed(cx, cz) {
  var n = Math.imul(cx, 374761393) + Math.imul(cz, 668265263);
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return (n ^ n >>> 16) >>> 0;
}
