/* ====================================================================
   战斗：部位切割 / 核心死亡判定
   文件：js/88-combat-parts.js    载入顺序：23 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 23 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   v10 部位切割 · 核心死亡判定（无血条）
   砍手脚 = 只断肢、失去能力、不致死；砍头/胸核心 = 致命。装甲挡一次。
   ============================================================================ */
var LIMB_KINDS = { leg: 1, shoulder: 1, plate: 1, brace: 1, arm: 1 };
var CORE_KINDS = { head: 1, chest: 1, core: 1 };

/* 初始化断肢状态：dismember 记录被切掉的部位种类 */
function ensureDismember(a) {
  if (!a.dismember) a.dismember = {};
  return a.dismember;
}

/* 断肢：切掉该部件 + 记录能力损失，但绝不解体、不判死 */
Actor.prototype.severLimb = function (wp, kind) {
  var ok = this.chopPart(wp);          /* 真的把那块部件削飞、留缺口 */
  if (!ok) return false;
  var d = ensureDismember(this);
  d[kind] = (d[kind] || 0) + 1;
  IMPACT.burst('blade', wp, 0.9, actorColor(this));
  logEvent(this.name + '：' + limbName(kind) + '被砍断！' + limbCost(kind) +
           '（还能继续打，核心未碎）', 'hi');
  /* 断肢瞬间：身体一沉 + 轻微失衡，但不倒地 */
  this.impulse = Math.max(this.impulse || 0, 0.5);
  return true;
};
function limbName(k) {
  return ({ leg: '一条腿', arm: '一条手臂', shoulder: '肩翼', plate: '装甲片', brace: '支架' })[k] || '肢体';
}
function limbCost(k) {
  return ({ leg: '移动变慢、只能拖行', arm: '挥砍威力下降', shoulder: '无法保持格挡',
            plate: '失去一层装甲', brace: '转身变迟钝' })[k] || '失去该部位能力';
}
function actorColor(a) {
  try { return a.bmat && a.bmat[0] && a.bmat[0].color ? a.bmat[0].color.getHex() : 0xffffff; }
  catch (e) { return 0xffffff; }
}

/* 死亡判定钩子：由 applyHit 内部调用，取代旧的 life/裂痕阈值 */
var checkDeath = function (attacker, target, w, M, wp) {
  if (target.state !== 'shell') return;
  var z = target.nearestZone ? target.nearestZone(wp) : null;
  var kind = z ? z.kind : 'chest';

  /* 击中被装甲片护住的核心：装甲先挡一次，碎掉后露出核心 */
  if (CORE_KINDS[kind] && !target.dismemberArmor) {
    var hasArmor = false, armorZone = null;
    for (var i = 0; i < target.zones.length; i++) {
      var zz = target.zones[i];
      if (zz.kind === 'plate' && !zz.chopped && !zz.mesh.visible) continue;
      if (zz.kind === 'plate' && zz.mesh.visible) { hasArmor = true; armorZone = zz; break; }
    }
    if (hasArmor && armorZone) {
      /* 装甲替核心挨这一下：削掉装甲块，核心无恙 */
      var aw = armorZone.mesh.getWorldPosition(new T.Vector3());
      target.chopPart(aw);
      target.dismemberArmor = true;
      logEvent(target.name + '：装甲替核心挡下致命一击，装甲碎裂、核心露出！', 'hi');
      IMPACT.burst('stone', aw, 1.0, 0xffd7a0);
      return;
    }
  }

  /* 命中核心部位（头 / 胸）：核心碎 = 立刻死亡，不看任何血条或裂痕数 */
  if (CORE_KINDS[kind]) {
    target.coreHits = (target.coreHits || 0) + 1;                 // V12_7
    var needHits = (target === player) ? 6 : ((target === enemies[0]) ? 3 : 2);  // v28：玩家核心要6次
    var lethal = target.coreHits >= needHits;
    if (!lethal) {
      target.stagger = Math.max(target.stagger || 0, 0.55);
      target.addCrack(7, wp);
      IMPACT.burst(w.kind, wp, 0.85, (w.def && w.def.color) || 0xffffff);
      logEvent(target.name + ' 的核心护层扛住第一刀，裂了但没碎（首领更耐砍）', 'hi');
      return;
    }
    if (lethal) {
      /* V16 渐进死亡：核心命中先削掉一块躯干部件、叠裂痕，不立刻整具碎裂。
         断肢累积到上限（coreHits 达阈值）才真正 shatter。玩家/敌人对称。 */
      var style = kind === 'head' ? 'decapitate'
                : (M && (M.drive === 'h' || M.heavy) ? 'bisect' : 'pierce');
      target.lastHit = target.lastHit || {};
      target.lastHit.kind = kind;
      target.lastHit.style = style;
      target.addCrack(3.2, wp);
      /* 每次核心命中先崩掉一块真实部件（渐进失去身体） */
      if (typeof target.chopPart === 'function') target.chopPart(wp);
      var partsGone = (target.cracks.length || 0);
      var needParts = (target === player) ? 4 : ((target === enemies[0]) ? 2 : 1); /* v28：玩家要4块才崩 */
      if (target.coreHits >= needParts && partsGone >= MAX_CRACKS * 0.34) {
        logEvent('的核心彻底崩解！' + attacker.name + ' 击碎 ' + target.name +
                 ' 的' + (kind === 'head' ? '头部光球' : '胸口中枢'), 'hi');
        target.shatter(style);
      } else {
        logEvent(target.name + ' 的核心被剖开、失去一块躯干，但还没立刻倒下（渐进断肢）', 'hi');
        target.stagger = Math.max(target.stagger || 0, 0.4);
        IMPACT.burst(w.kind, wp, 0.9, (w.def && w.def.color) || 0xffffff);
      }
      return;
    }
  }

  /* 命中四肢 / 装甲：断肢，不致死；核心完好就继续战斗 */
  if (LIMB_KINDS[kind]) {
    /* 不是每次擦到都断，重击或该部位已被打裂才切下来 */
    var heavy = M && (M.dmg >= 0.42 || M.heavy);
    if (heavy || (z && z.hits >= 2)) target.severLimb(wp, kind);
  }

  /* 其余命中：靠核心暴露 + 裂痕累积；裂痕满不再直接死，只让核心更易被击碎 */
  if (target.coreHp < 0) target.coreHp = 0;
};

/* 断肢后的能力衰减：在玩家每帧更新里按残缺部位削弱速度 / 格挡 / 转身。
   包装 step（链式），不碰原函数。 */
/* 断手：挥砍伤害下降（在伤害计算处读 dismember.arm） */
/* 断腿：命中后的击退/移动减速由 knock 摩擦体现，这里在 doAttack 外不改主循环，
   仅记录能力供 HUD / 日志显示；真正的移动衰减在 updateHero 的速度里读取。 */
