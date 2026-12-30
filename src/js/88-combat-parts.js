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

/* 统一伤害入口：不经 applyHitCore 的来源（陷阱、误伤）走这里。
   伤害全部结算到「离命中点最近的碎块」的耐久上；碎了可能直接判死。 */
Actor.prototype.takeDamage = function (dmg, wp, attacker, opts) {
  if (this.state !== 'shell') return null;
  if (!wp) wp = (typeof this.coreWorld === 'function') ? this.coreWorld()
             : this.pos.clone().add(new T.Vector3(0, 6, 0));
  if (typeof PIECE === 'undefined' || !PIECE.hurt) return null;
  var res = PIECE.hurt(this, wp, dmg, attacker, opts);
  if (res && res.dead && this.state === 'shell') {
    var style = res.head ? 'decapitate' : 'bisect';
    this.lastHit = this.lastHit || {}; this.lastHit.style = style;
    logEvent(this.name + '：' + (res.head ? '头部碎块被打碎' : '身体碎块碎掉超过 1/3') + '，当场崩解', 'hi');
    this.shatter(style);
  }
  return res;
};

/* 死亡判定钩子：由 applyHit 内部调用。
   没有血条之后这里只做三件事：
     1) 装甲片替身体挡一次（挡完装甲碎掉，这一击不落到碎块上）；
     2) 伤害结算到最近的碎块耐久（PIECE.hurt）；
     3) 头块碎任意一块、或身体碎块碎掉超过 1/3 -> shatter。
   四肢命中仍然只断肢、不致死。 */
var checkDeath = function (attacker, target, w, M, wp, dmg) {
  if (target.state !== 'shell') return;
  var z = target.nearestZone ? target.nearestZone(wp) : null;
  var kind = z ? z.kind : 'chest';

  /* 装甲片护住核心：先碎装甲，这一击不落到身体上 */
  if (CORE_KINDS[kind] && !target.dismemberArmor) {
    var armorZone = null;
    for (var i = 0; i < target.zones.length; i++) {
      var zz = target.zones[i];
      if (zz.kind === 'plate' && zz.mesh.visible) { armorZone = zz; break; }
    }
    if (armorZone) {
      var aw = armorZone.mesh.getWorldPosition(new T.Vector3());
      target.chopPart(aw);
      target.dismemberArmor = true;
      logEvent(target.name + '：装甲替身体挡下这一击，装甲碎裂', 'hi');
      IMPACT.burst('stone', aw, 1.0, 0xffd7a0);
      return;
    }
  }

  /* 碎块耐久：扣最近那块 */
  var res = null;
  if (typeof PIECE !== 'undefined' && PIECE.dura && PIECE.dura.on)
    res = PIECE.hurt(target, wp, (dmg == null ? 6 : dmg), attacker);

  if (res && res.dead) {
    var style = res.head ? 'decapitate'
              : ((M && (M.heavy || M.drive === 'h')) ? 'bisect' : 'pierce');
    target.lastHit = target.lastHit || {};
    target.lastHit.kind = res.part; target.lastHit.style = style;
    logEvent(res.head ? '头部碎块被打碎——' + target.name + ' 的头再也撑不住'
                      : '身体碎块碎掉超过 1/3——' + target.name + ' 的躯干垮了', 'hi');
    target.shatter(style);
    return;
  }

  /* 命中头部 = 祸及躯干：头小、难打中，打中了就顺手随机削几块身体碎块。
     只对 target.headSplash 为真的角色生效（开局的人马座），
     没头块的角色（比如它）靠 nearestZone 判定的 head 也会走到这里。
     res.part === 'head' 时说明 hurt 里已经削过了，这里不重复。 */
  if (kind === 'head' && target.headSplash && res && res.part !== 'head' &&
      typeof PIECE !== 'undefined' && PIECE.splashBody) {
    var sp = PIECE.splashBody(target, res.u);
    if (sp) {
      var st = PIECE.status(target);
      if (st.has && st.chest[1] && (st.chest[1] - st.chest[0]) > st.chest[1] * PIECE.dura.ratio) {
        target.lastHit = target.lastHit || {};
        target.lastHit.kind = 'chest'; target.lastHit.style = 'bisect';
        logEvent('一刀砍在' + target.name + '头上，上半身跟着垮掉——身体碎块碎掉超过 1/3', 'hi');
        target.shatter('bisect');
        return;
      }
    }
  }
  if (res && res.broken) {
    logEvent(target.name + '：一块' + (res.part === 'head' ? '头部' : '身体') +
             '碎块被打碎、从身上脱落（' + PIECE.line(target) + '）',
             res.part === 'head' ? 'hi' : 'cy');
  }

  /* 四肢 / 装甲：断肢，不致死；核心完好就继续战斗 */
  if (LIMB_KINDS[kind]) {
    var heavy = M && (M.dmg >= 0.42 || M.heavy);
    if (heavy || (z && z.hits >= 2)) target.severLimb(wp, kind);
  }

  /* 兜底：没有碎块系统的角色（没标头 / 胸的小怪）仍按累积冲击判死 */
  if (!res && typeof PIECE !== 'undefined' && !PIECE.bodyOf(target) &&
      target.cracks.length >= MAX_CRACKS) target.shatter('bisect');
};

/* 断肢后的能力衰减：在玩家每帧更新里按残缺部位削弱速度 / 格挡 / 转身。
   包装 step（链式），不碰原函数。 */
/* 断手：挥砍伤害下降（在伤害计算处读 dismember.arm） */
/* 断腿：命中后的击退/移动减速由 knock 摩擦体现，这里在 doAttack 外不改主循环，
   仅记录能力供 HUD / 日志显示；真正的移动衰减在 updateHero 的速度里读取。 */
