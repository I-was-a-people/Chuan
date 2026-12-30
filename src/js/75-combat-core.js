/* ====================================================================
   战斗：基础常量 / 资源上限 / 招式表
   文件：js/75-combat-core.js    载入顺序：14 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 14 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* =========================================================================
   引力核心 · 攻击系统演示
   零外部依赖；Three.js r128 与后处理脚本已内联在本 HTML 内。
   ========================================================================= */
/* =========================================================================
   战斗内核（已并入梦核世界）：与主世界共用同一个 scene / camera / renderer /
   后处理，以及主世界那个按手绘图构造的第三人称玩家本体。没有第二个玩家。
   ========================================================================= */



var $ = function (id) { return document.getElementById(id); };

/* ---------------- 基础常量 ---------------- */
var CORE_Y   = 6.6;      // 引力核心在身体里的高度
var BODY_TOP = 13.6;     // 身体胶囊顶端
var BODY_R   = 1.50;     // 身体胶囊半径
var ORBIT_R  = 1.95;      // 武器常态公转半径
var WEP_SCALE = 1.9;     // 武器整体放大：比原来大一圈，但仍在引力半径内
var LEASH_R  = 3.1;      // 核心引力上限：挥动范围绝对不超过它
var STRIKE_R = 4.2;      // V12_1 敌人真正能砍到人的距离，不再隔空挥空
var HIT_R    = LEASH_R + BODY_R + 0.6;  // V12_1 武器尖到身体胶囊的实际命中距离
var ARENA_R  = 26;
var MAX_CRACKS = 16;
var DMG_SCALE  = 0.145;  // 打 boss 要研究战术，不是一套连招就秒
var HOLD_MAX   = 1;      // V15A 每名角色仅持 1 件超长光剑：禁止多武器与环绕剑
var SUMMON_T   = 0.95;   // 召出 / 收回都要慢，不能瞬变
var RECALL_T   = 0.88;
var GUARD_UP   = 0.10;   // 武将式横举兵器：举起极快，卡敌人出手瞬间
var GUARD_DOWN = 0.14;   // 放下也快，不拖泥带水
var REVIVE_MS  = 2 * 60 * 60 * 1000;   // 真实世界 2 小时：碎裂 -> 复原，绝不秒活
var REPAIR_MS  = REVIVE_MS;            // 地面破损按完全一样的速度长回来

/* ============ 双资源条 + 三层进攻 + 三流派 ============
   势能：轻攻击命中 / 御击积攒，永不自动衰减，可以慢慢攒着等破绽再一次性打出重击。
   破绽：只长在敌人身上，被不断攻击 / 御击 / 反制削满，满则进入可处决状态。
   注意：这两条是「资源条」，不是血条。玩家没有血条，命在身上的碎块耐久上（见 PIECE.dura）。 */
var RES = {
  MOM_MAX: 100, POISE_MAX: 100,
  HIT_MOM: 6, HIT_POISE: 9,
  PARRY_MOM: 32, PARRY_POISE: 26,
  HEAVY_COST: 55, HEAVY_POISE: 22,
  POISE_DECAY: 0.9, EXEC_WINDOW: 8.0
};
/* 三棍法：三种攻击姿态，对应重击蓄力 / 直线突刺 / 旋转扫击 */
var STANCES = [
  { name: '劈棍·蓄力', hint: '重击蓄力，攒势能一击爆发',
    combos: [['起势', '劈', '崩', '收势'], ['蓄势', '重劈', '收势'],
             ['白鹤·上挑', '劈', '收势'], ['起势', '云手·挥', '劈', '收势']] },
  { name: '戳棍·突刺', hint: '直线突刺，单点破绽削得最快',
    combos: [['起势', '寸劲·点', '突刺', '收势'], ['寸劲·点', '突刺', '寸劲·点', '收势'],
             ['起势', '突刺', '崩', '收势'], ['寸劲·点', '白鹤·上挑', '收势']] },
  { name: '扫棍·旋扫', hint: '旋转扫击，一招扫到周围好几个对手',
    combos: [['云手·挥', '横扫', '缠丝劲', '收势'], ['横扫', '撩', '横扫', '收势'],
             ['云手·挥', '缠丝劲', '收势'], ['横扫', '云手·挥', '崩', '收势']] }
];
/* 三流派可自由搭配：任何流派都能用全部技能，流派只给各自的强项 */
var SCHOOLS = [
  { name: '近战', hint: '连击 + 御击反打，御击势能 +50%', parry: 1.5, cd: 1.00, dmg: 1.12 },
  { name: '法术', hint: '定身 + 分身安全输出，法术冷却 ×0.55', parry: 1.0, cd: 0.55, dmg: 1.00 },
  { name: '变身', hint: '短时换一套兵器与招式，伤害 ×1.25', parry: 1.0, cd: 1.00, dmg: 1.25 }
];



function ease(t) { return t * t * (3 - 2 * t); }
function rnd(a, b) { return a + Math.random() * (b - a); }

function glowTexture() {
  var c = document.createElement('canvas'); c.width = c.height = 128;
  var x = c.getContext('2d');
  var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,.52)');
  g.addColorStop(0.56, 'rgba(255,255,255,.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
var GLOW = glowTexture();
function glowSprite(color, size, opacity) {
  var s = new T.Sprite(new T.SpriteMaterial({ map: GLOW, color: color, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: opacity === undefined ? 0.6 : opacity }));
  s.scale.set(size, size, 1);
  return s;
}

/* ---------------- 材质 ---------------- */
function mkMat(color, emissive, ei, extra) {
  var o = { color: color, emissive: emissive, emissiveIntensity: ei,
            flatShading: true, roughness: 0.42, metalness: 0.14, side: T.DoubleSide };
  if (extra) for (var k in extra) o[k] = extra[k];
  return new T.MeshStandardMaterial(o);
}
var CMAT = {
  pShell: mkMat(0xdfefff, 0x274a6b, 0.55),
  pFrame: mkMat(0x9dc4df, 0x1b3b58, 0.65),
  pCore:  mkMat(0xfff4d6, 0xffce7a, 1.7),
  eShell: mkMat(0xfff0e0, 0x6a3524, 0.60),
  eFrame: mkMat(0xd8b49a, 0x532c1e, 0.70),
  eCore:  mkMat(0xffdcc0, 0xff8a52, 1.8),
  dark:   new T.MeshBasicMaterial({ color: 0x0d1420 }),
  crackL: new T.MeshBasicMaterial({ color: 0xbfe9ff, side: T.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  water:  new T.MeshStandardMaterial({ color: 0x4a7f9d, transparent: true, opacity: 0.55,
            roughness: 0.12, metalness: 0.35, side: T.DoubleSide, depthWrite: false }),
  waterRing: new T.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.25,
            side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }),
  shield: new T.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.13,
            side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })
};
