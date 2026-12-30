/* ====================================================================
   战斗：势能与破绽 / 三层进攻 / 三流派 / 危攻击 / 裂痕
   文件：js/82-combat-resources.js    载入顺序：17 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 17 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ================= 双资源 / 三层进攻 / 三流派 / 危攻击 实现 ================= */
function gainMomentum(who, v) {
  who.momentum = clamp(who.momentum + v, 0, RES.MOM_MAX);
}
function gainPoise(who, v) {
  if (who.side === 'player' || who.executable) return;   /* 破绽条只长在敌人身上 */
  who.poise = clamp(who.poise + v, 0, RES.POISE_MAX);
  if (who.poise >= RES.POISE_MAX) {
    who.executable = true; who.execLeft = RES.EXEC_WINDOW;
    who.stagger = Math.max(who.stagger, 0.55);
    IMPACT.flash = Math.max(IMPACT.flash, 0.28);
    logEvent(who.name + ' 破绽条削满！按 L 处决（窗口 ' + RES.EXEC_WINDOW.toFixed(0) + ' 秒）', 'hi');
  }
}
/* 时机反击：敌人打到你的瞬间弹刀成功 -> 势能大量填充 + 立刻反击 + 霸体 */
function onDeflect(defender, attacker, wp) {
  if (defender.side !== 'player') return;   /* 敌人弹反玩家：仍按原来的踉跄 / 裂痕处理 */
  var sc = SCHOOLS[player.school || 0];
  gainMomentum(player, RES.PARRY_MOM * sc.parry);
  gainPoise(attacker, RES.PARRY_POISE);
  player.superArmor = 0.85; player.parryFlash = 0.6;
  logEvent('御击！弹刀成功，势能 +' + Math.round(RES.PARRY_MOM * sc.parry) +
           '，' + attacker.name + ' 破绽大涨', 'cy');
  if (player.state === 'shell' && !player.move && !player.combo)
    player.startCombo(['格挡反击抬斩', '抬劈·二']);   /* V14C 弹开瞬间自下而上抬劈反击 */
  IMPACT.burst('ring', wp, 0.9, 0xfff0c0);
}
/* 危攻击：红光 / 危字预警，硬弹必被穿过，只能用闪避 / 踩头 / 奉还反制 */
function startPeril(e) {
  var kinds = ['擒', '扫', '刺'];
  var kind = kinds[Math.floor(Math.random() * kinds.length)];
  e.peril = { active: true, t: 0, wind: 0.86, kind: kind, countered: false, resolved: false };
  e.startCombo(['起势', '危·擒', '收势']);
  IMPACT.flash = Math.max(IMPACT.flash, 0.16);
  logEvent('危！' + e.name + ' 使出「' + kind + '」危攻击——不能硬弹，只能闪避 / 踩头 / 奉还', 'hi');
}
function updatePerils(dt) {
  var active = false;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i], p = e.peril;
    if (!p) continue;
    p.t += dt;
    if (p.active && p.t <= p.wind) active = true;
    if (p.t > p.wind && !p.resolved) {
      p.resolved = true; p.active = false;
      if (!p.countered) logEvent('危攻击的反制窗口过了，这一下只能硬吃', 'hi');
    }
    if (p.t > p.wind + 0.85) e.peril = null;   /* 招式收完，清掉反制标记 */
  }
  var warn = $('peril-warn');
  if (warn) warn.style.display = active ? 'block' : 'none';
}
function counterPeril(kind) {
  var e = null;
  for (var i = 0; i < enemies.length; i++) {
    var p = enemies[i].peril;
    if (p && p.active && !p.countered && enemies[i].state === 'shell') { e = enemies[i]; break; }
  }
  if (!e) return null;
  e.peril.countered = true;
  e.stagger = 0.95; e.move = null; e.combo = null;
  /* V14C 识破反抬斩：玩家短暂无敌 + 反向抬劈切核心 */
  if (typeof player !== 'undefined') {
    player.invuln = Math.max(player.invuln || 0, 0.55);
    player.state === 'shell' && player.startCombo(['识破反抬斩']);
  }
  gainPoise(e, kind === 'reverse' ? 44 : 26);
  gainMomentum(player, kind === 'reverse' ? 34 : 16);
  IMPACT.burst('ring', e.coreWorld(), 0.95, kind === 'reverse' ? 0xffd28a : 0x9fe8ff);
  IMPACT.flash = Math.max(IMPACT.flash, 0.24);
  var label = kind === 'dodge' ? '闪避' : (kind === 'stomp' ? '踩头' : '奉还');
  logEvent(label + '！危攻击被专门动作反制，' + e.name + ' 破绽大涨', 'cy');
  return e;
}
/* 处决：破绽条打满后按 L，一次清空高额外壳生命，全程无敌 + 慢动作 */
function executeBegin() {
  var t = enemy;
  if (!t || !t.executable || t.state !== 'shell' || battle.exec) return false;
  if (Math.hypot(player.pos.x - t.pos.x, player.pos.z - t.pos.z) > 15) {
    logEvent('离得太远，贴上去再处决', 'hi'); return false;
  }
  battle.exec = { t: 0, dur: 1.55, target: t, done: false };
  player.invuln = 1.75; player.superArmor = 1.9;
  player.move = null; player.combo = null; player.block.want = false;
  t.frozen = 1.75; t.stagger = 1.75;
  IMPACT.slow(1.1); IMPACT.flash = Math.max(IMPACT.flash, 0.38);
  logEvent('处决！' + t.name + ' 破绽被击穿，处决过程玩家无敌', 'hi');
  return true;
}
function updateExecution(dt) {
  var E = battle.exec;
  if (!E) return;
  E.t += dt;
  var at = new T.Vector3(E.target.pos.x, E.target.pos.y + 7, E.target.pos.z);
  if (!E.done && E.t > 0.72) {
    E.done = true;
    for (var i = 0; i < 6; i++) E.target.addCrack(13, at);
    E.target.life = -1;
    E.target.executable = false; E.target.poise = 0;
    if (E.target.state === 'shell') E.target.shatter();
    gainMomentum(player, 18);
    IMPACT.burst('ring', at, 1.0, 0xffe0a0);
    IMPACT.slow(0.9);
    logEvent('处决爆发：外壳从破绽处整片崩开，碎块落地', 'hi');
  }
  if (E.t > E.dur) battle.exec = null;
}
/* 重击蓄力：势能不清零也能打，但攒得越满这一下越重 */
function heavyStrike() {
  if (player.state !== 'shell' || battle.exec) return;
  var spend = Math.min(player.momentum, RES.HEAVY_COST);
  if (spend < 8) { logEvent('势能不足，先用轻击 / 御击攒势能', 'hi'); return; }
  player.momentum -= spend;
  player.heavyBoost = 1 + spend * 0.035;
  player.superArmor = 0.5;
  player.startCombo(['蓄势', '重劈', '收势']);
  logEvent('重击蓄力释放：消耗势能 ' + Math.round(spend) + '，伤害与破绽大幅放大', 'cy');
}
/* 法术流派：先定身，再召唤分身安全输出 */
function castFreeze() {
  if (battle.freezeCd > 0) { logEvent('定身术还在冷却', 'hi'); return; }
  battle.freezeCd = 9.5 * SCHOOLS[player.school].cd;
  var n = 0;
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.state !== 'shell') continue;
    if (Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 28) {
      e.frozen = 2.6; e.move = null; e.combo = null; n++;
    }
  }
  IMPACT.burst('ice', player.coreWorld(), 0.7, 0x9fe8ff);
  logEvent('定身术：' + n + ' 名对手被定住，趁机安全输出', 'cy');
}
function summonClone() {
  if (battle.cloneCd > 0) { logEvent('分身还在冷却', 'hi'); return; }
  battle.cloneCd = 15 * SCHOOLS[player.school].cd;
  var g = new T.Group();
  var gm = new T.MeshBasicMaterial({ color: 0xa9e6ff, transparent: true,
    opacity: 0.32, depthWrite: false, side: T.DoubleSide });
  var m1 = new T.Mesh(diamond(0.90, 1.50, 0.60), gm); m1.position.y = 7.40; g.add(m1);
  var m2 = new T.Mesh(new T.TorusGeometry(1.20, 0.09, 5, 20), gm); m2.position.y = 11.90; g.add(m2);
  g.position.set(player.pos.x + rnd(-3, 3), player.pos.y, player.pos.z + rnd(-3, 3));
  scene.add(g);
  battle.clone = { group: g, t: 0, life: 6.0, hitT: 0.5 };
  logEvent('召唤分身：分身会自动替你削破绽', 'cy');
}
function updateClone(dt) {
  var CL = battle.clone;
  if (!CL) return;
  CL.t += dt; CL.hitT -= dt;
  CL.group.position.y = player.pos.y + Math.sin(CL.t * 2.4) * 0.30;
  CL.group.rotation.y += dt * 1.4;
  if (CL.group.children[0])
    CL.group.children[0].material.opacity = 0.32 * clamp((CL.life - CL.t) / 0.8, 0, 1);
  if (CL.hitT <= 0 && CL.t < CL.life - 0.5 && enemy && enemy.state === 'shell') {
    CL.hitT = 0.75;
    var wp = new T.Vector3(enemy.pos.x, enemy.pos.y + 7, enemy.pos.z);
    applyHit(player, enemy, player.weapons[0], MOVES['寸劲·点'], wp);
  }
  if (CL.t >= CL.life) {
    scene.remove(CL.group);
    CL.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    battle.clone = null;
  }
}
/* 变身流派：短时切换成另一套兵器与招式体系 */
function toggleTransform() {
  if (player.transform.t > 0) { player.transform.t = 0.001; return; }
  if (battle.transformCd > 0) { logEvent('变身还在冷却', 'hi'); return; }
  battle.transformCd = 26;
  player.transform.t = 9.0;
  player.transform.prevSet = player.wepSet;
  player.selectWepSet(5);
  var ring = new T.Mesh(new T.TorusGeometry(2.6, 0.11, 6, 40),
    new T.MeshBasicMaterial({ color: 0xffcf7a, transparent: true, opacity: 0.65,
      blending: T.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.20;
  player.root.add(ring); player.transform.ring = ring;
  logEvent('变身：换上另一套兵器与招式，持续 9 秒，攻击更强', 'cy');
}
function updateTransform(dt) {
  if (battle.transformCd > 0) battle.transformCd = Math.max(0, battle.transformCd - dt);
  if (player.transform.t <= 0) return;
  player.transform.t = Math.max(0, player.transform.t - dt);
  if (player.transform.ring) {
    player.transform.ring.rotation.z += dt * 2.0;
    player.transform.ring.material.opacity = 0.45 + 0.25 * Math.sin(player.transform.t * 4);
  }
  if (player.transform.t <= 0) {
    if (player.transform.ring) {
      player.root.remove(player.transform.ring);
      player.transform.ring.geometry.dispose();
      player.transform.ring = null;
    }
    player.selectWepSet(player.transform.prevSet || 0);
    logEvent('变身结束，兵器与招式换回', 'cy');
  }
}
function switchStance() {
  player.stance = (player.stance + 1) % STANCES.length;
  battle.comboIdx = 0;
  logEvent('切换棍法姿态：' + STANCES[player.stance].name + ' — ' + STANCES[player.stance].hint, 'cy');
}
function switchSchool(i) {
  player.school = clamp(i, 0, SCHOOLS.length - 1);
  logEvent('切换流派：' + SCHOOLS[player.school].name + ' — ' + SCHOOLS[player.school].hint, 'cy');
}
function updateResources(dt) {
  for (var i = 0; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.executable) {
      e.execLeft -= dt;
      if (e.execLeft <= 0 || e.state !== 'shell') {
        e.executable = false; e.poise = RES.POISE_MAX * 0.55;
      }
    } else if (e.poise > 0) {
      e.poise = Math.max(0, e.poise - RES.POISE_DECAY * dt);
    }
  }
  if (battle.freezeCd > 0) battle.freezeCd = Math.max(0, battle.freezeCd - dt);
  if (battle.cloneCd > 0) battle.cloneCd = Math.max(0, battle.cloneCd - dt);
  if (player.parryFlash > 0) player.parryFlash = Math.max(0, player.parryFlash - dt);
  /* 势能刻意不衰减：可以慢慢攒，等敌人露破绽再一次性打出重击爆发 */
}

function applyHitCore(attacker, target, w, M, wp) {
  var col = w.def.color;
  /* 处决过程无敌：外面的攻击一律弹开 */
  if (target.invuln > 0) {
    sparkAt(wp, 0xffffff, 4);
    logEvent(target.name + ' 处决中无敌，来击被弹开', 'cy');
    return;
  }
  var unblockable = !!M.peril;   /* 危攻击不能硬弹，只能专门动作反制 */
  /* 独特格挡：武器围成的圆圈把来击弹开。双方格挡都有世界冲击，不只玩家有 */
  if (target.block.active && !unblockable) {
    var perfect = target.block.t < 0.24;
    var broken = w.kind === 'stone' || w.kind === 'wedge' || M.dmg >= 0.55;
    if (broken) {
      /* 破防重招：格挡被砸开，不是无脑弹反 */
      target.block.active = false; target.block.want = false;
      target.blockEnergy = Math.max(0, target.blockEnergy - 0.45);
      impactWave(attacker, target, 0.85, wp, false, col);
      IMPACT.burst(w.kind, wp, 0.85, col);
      var d0 = baseDmg(attacker, M, w) * (target === player ? 0.16 : 0.45);
      target.addCrack(d0, wp);
      if (target.takeDamage) target.takeDamage(d0, wp, attacker);   /* 扣碎块耐久 */
      target.stagger = 0.55;
      logEvent(w.def.label + ' 破防！' + target.name + ' 的武器圈被砸散', 'hi');
      return;
    }
    sparkAt(wp, perfect ? 0xfff0c0 : col, perfect ? 12 : 7);
    impactWave(attacker, target, perfect ? 0.72 : 0.40, wp, true, col);
    IMPACT.burst('ring', wp, perfect ? 0.8 : 0.45, perfect ? 0xfff0c0 : col);
    attacker.stagger = perfect ? 0.75 : 0.38;
    attacker.move = null; attacker.combo = null; attacker.active = null;
    if (perfect) {
      target.block.t = 1;
      attacker.addCrack(9, wp);
      logEvent('弹反！' + target.name + ' 的武器圈把来击弹回，' + attacker.name + ' 踉跄', 'cy');
      onDeflect(target, attacker, wp);   /* 御击：势能大涨 + 立刻反击 + 霸体 */
    } else logEvent(target.name + ' · 武器围成圆圈格挡', 'cy');
    return;
  }
  if (target.state === 'core' || target.state === 'seek') {
    target.coreHp--;
    sparkAt(wp, 0xffb070, 10);
    impactWave(attacker, target, 0.78, wp, false, col);
    IMPACT.burst(w.kind, wp, 0.8, col);
    logEvent(target.name + ' 的核心受击（还能再寻躯体）', 'hi');
    if (target.coreHp <= 0) target.coreBreak();
    return;
  }
  var dmg = baseDmg(attacker, M, w);
  if (target === player) dmg *= 0.35;   /* v28：玩家耐打，不再两下就死 */
  if (M.peril) dmg *= 1.45;
  if (attacker.side === 'player') {
    gainMomentum(attacker, RES.HIT_MOM * (1 + M.dmg));
    gainPoise(target, RES.HIT_POISE * (1 + M.dmg) + (M.heavy ? RES.HEAVY_POISE : 0));
  }
  /* 不再有血条：伤害全部结算在「离命中点最近的那块碎块」的耐久上（见 PIECE.hurt） */
  target.addCrack(dmg, wp);                              /* 只当累积冲击计数，HUD 与阶段演出用 */
  sparkAt(wp, col, 5);                                   /* V17 命中溅起水光粒子 */
  if (attacker.side === 'player' && typeof SFX17 !== 'undefined') SFX17.cut();  /* 切割碰撞声 */
  var power = clamp(dmg / 13 + M.dmg * 0.42, 0.28, 1);
  if (target.superArmor > 0) power *= 0.35;   /* 霸体：反击时不会被打飞 */
  if (M.peril) {
    target.stagger = 0.75;
    logEvent('危攻击命中！武器圈挡不住', 'hi');
  }
  impactWave(attacker, target, power, wp, false, col);
  IMPACT.burst(w.kind, wp, power, col);
  if (w.kind === 'light') target.slow = 0.9;
  if (w.kind === 'frost') target.slow = Math.max(target.slow, 1.15);
  if (w.kind === 'ering' || w.kind === 'ring') target.slow = Math.max(target.slow, 0.6);
  if (w.kind === 'volt') target.cooldown = Math.max(target.cooldown, 0.25);
  if (w.kind === 'blaze') target.ai.burn = (target.ai.burn || 0) + 0.9;
  /* V14C 招式特效：腾空上挑把敌人挑飞、重抬斩长硬直、识破直接切核心 */
  if (M.launch) { target.stagger = Math.max(target.stagger, 0.65); target.airborne = 0.85;
                  target.pos.y += 0.6; if (target.knock) target.knock.y = 4.2; }
  if (M.limbAll && target.limbs && typeof target.limbs === 'object') { /* 大范围多段切割由 checkDeath 处理 */ }
  if (M.coreCut && target.coreHp !== undefined) { target.coreHp -= 1;
      if (target.coreHp <= 0 && target.coreBreak) target.coreBreak(); }
  if (M.heavy || M.limbAll) target.stagger = Math.max(target.stagger, 0.9);
  logEvent(attacker.name + ' 命中 ' + target.name + ' · ' + w.def.label +
           (typeof PIECE !== 'undefined' && PIECE.line ? '　' + PIECE.line(target) : ''),
           target.side === 'player' ? 'hi' : 'cy');
  /* v10：死亡判定下沉到可覆盖钩子，默认仍按旧逻辑；部位切割层会接管它 */
  if (typeof checkDeath === 'function') checkDeath(attacker, target, w, M, wp, dmg);
  else if (target.cracks.length >= MAX_CRACKS) target.shatter();
}
/* 命中统一入口：记录打击方向 -> 格挡/弹反判定 -> 躯干与断肢结算 -> 同伴误伤。
   原来是 4 层包裹（其中格挡那层有 6 个提前返回），现在按顺序写在一处。 */
function applyHit(attacker, target, w, M, wp) {
  /* 记录这一击的方向，供碎块系统朝受力方向崩 */
  if (target && wp && attacker && attacker.pos) {
    V26._strike = { target: target, dir: wp.clone().sub(attacker.pos).setY(0).normalize() };
  }

  if (!applyHitGuard(attacker, target, w, M, wp)) {
    applyHitWithParts(attacker, target, w, M, wp);
  }

  /* 敌人挥砍也会误伤同伴 */
  if (attacker && attacker.side === 'enemy') V22.friendlyFire(attacker, target, w, M, wp);
}

/* 格挡 / 弹反 / 识破判定：返回 true 表示这一击已被格挡层处理完，不再结算伤害 */
function applyHitGuard(attacker, target, w, M, wp) {  var tier = V17.tierOf(M);
  var col = (w.def && w.def.color) || 0xffffff;

  /* 旋剑水幕：远程投射物在命中判定前被击落 */
  if (V17.catchesProjectile(target, M, w)) {
    var c = V17.tierColor(M);
    sparkAt(wp, c, 16);
    impactWave(attacker, target, 0.55, wp, true, c);
    IMPACT.burst('ring', wp, 0.6, c);
    SFX17.parry();
    logEvent('旋剑水幕击落远程来击！', 'cy');
    return true;
  }

  if (target.block.active) {
    var perfect = target.block.t < V17.PARRY_W;
    var frontal = V17.frontal(target, attacker);
    /* 白光轻斩可基础格挡 / 弹反；红光重击与紫突刺一律不可硬挡 */

    /* 侧背：挡不住 */
    if (!frontal) {
      logEvent('侧后方来袭，' + target.name + ' 的架剑挡不住！', 'hi');
      /* 落到正常受击 */
      return false;
    }

    /* 红光重击：格挡与弹反都不成立，只能闪避 / 识破 */
    if (tier === 'red') {   /* V17 红光重击不可格挡也不可弹反：闪避 / 识破 */
      target.block.active = false; target.block.want = false; target.blockMix = 0;
      target.blockEnergy = Math.max(0, target.blockEnergy - 0.5);
      target.stagger = Math.max(target.stagger, 0.55);
      SFX17.breakg();
      logEvent('红光重击无法格挡也无法弹反！' + target.name + ' 被震开——只能闪避或识破', 'hi');
      return false;
    }

    /* 紫光大突刺：普通格挡必被刺穿，只有精准闪避（dodge.inv）能躲，已在 tryHit 判定 */
    if (tier === 'purple') {
      logEvent('紫光大突刺刺穿了普通格挡！只能精准闪避', 'hi');
      return false;
    }

    /* 精准弹反：免伤、不耗能、弹开敌人大幅硬直、衔接抬劈反击 */
    if (perfect) {
      sparkAt(wp, 0xeaffff, 16);
      impactWave(attacker, target, 0.82, wp, true, 0xeaffff);
      IMPACT.burst('light', wp, 0.9, 0xeaffff);
      IMPACT.flash = Math.min(1, IMPACT.flash + 0.32);
      attacker.stagger = Math.max(attacker.stagger, V17.DEFLECT_STAG);
      attacker.move = null; attacker.combo = null; attacker.active = null;
      target.block.t = 1;
      target.guard.deflect = V17.GUARD_REC;
      SFX17.parry();
      attacker.addCrack(attacker.side === 'player' ? 5 : 9, wp);
      if (typeof gainPoise === 'function') {
        if (target.side === 'enemy') gainPoise(target, RES.PARRY_POISE * 0.85);
        else gainPoise(attacker, RES.PARRY_POISE * 1.3);
      }
      onDeflect(target, attacker, wp);
      logEvent('精准弹反！水光爆裂，' + attacker.name + ' 大幅硬直，抬劈反击接上', 'cy');
      return true;
    }

    /* 基础架剑：正面轻击抵消，持续耗能 */
    target.blockEnergy = Math.max(0, target.blockEnergy - V17.GUARD_DRAIN * 0.5);
    sparkAt(wp, 0x9fe0ff, 9);
    impactWave(attacker, target, 0.42, wp, true, 0x9fe0ff);
    IMPACT.burst('ling', wp, 0.45, 0x9fe0ff);
    SFX17.guard();
    target.guard.deflect = V17.GUARD_REC * 0.6;
    /* V18：格挡不是摆设——弹开对手武器、给短硬直；敌人举一次架势就涨一截 */
    if (attacker.side === 'player') {
      attacker.stagger = Math.max(attacker.stagger || 0, 0.24);
      attacker.move = null; attacker.active = null;
      IMPACT.burst('light', wp, 0.42, 0xbfefff);
    }
    if (target.side === 'enemy' && typeof gainPoise === 'function')
      gainPoise(target, RES.PARRY_POISE * 0.34);
    logEvent(target.name + ' · 架剑水光挡下轻斩，' + attacker.name + ' 的剑被弹开', 'cy');
    if (target.blockEnergy <= 0) {
      target.block.active = false; target.block.want = false; target.blockMix = 0;
      target.stagger = Math.max(target.stagger, 0.6);
      SFX17.breakg();
      logEvent('架剑力耗尽·破防！' + target.name + ' 露出巨大破绽', 'hi');
    }
    return true;
  }

  /* 未举剑：交给原逻辑（其中旧的 perfect<0.24 / 破防分支仍可能触发，保持一致） */
  return false;
}

/* 躯干结算 + 重击砍落部件（原来的 V16 渐进断肢层） */
function applyHitWithParts(attacker, target, w, M, wp) {  if (target.state !== 'shell') { applyHitCore(attacker, target, w, M, wp); return; }
  target.lastHit = { kind: w && w.def ? w.def.label : '', dmg: M.dmg, heavy: !!M.heavy,
                     name: M.name, wp: wp.clone() };
  var heavySlice = (M.dmg >= 0.5 || M.heavy || M.dmg >= 0.34) && w && w.def;
  applyHitCore(attacker, target, w, M, wp);
  if (target.state !== 'shell') return;  /* 已经在这一击里碎了 */
  /* 重击砍落部件：不是每次都掉，越打越容易掉 */
  if (heavySlice && Math.random() < 0.30 + target.cracks.length * 0.02)
    target.chopPart(wp);
  /* V16 渐进死亡命中：贴身重击只削部件、断肢，绝不一击整具秒杀。
     只有核心被反复命中、断肢累积到阈值，才由 checkDeath 触发 shatter。 */
  if (attacker.side === 'player' && (M.dmg >= 0.5 || M.heavy)) {
    if (typeof target.chopPart === 'function' && Math.random() < 0.18)
      target.chopPart(wp);
  }
}

function baseDmgCore(attacker, M, w) {
  var base = attacker.cfg.atkMin + (attacker.cfg.atkMax - attacker.cfg.atkMin) * M.dmg;
  var armor = attacker.side === 'player' ? 0.82 : 1;   /* 打 boss 要磨，不能一套带走 */
  var school = attacker.side === 'player' ? SCHOOLS[attacker.school || 0].dmg : 1;
  var trans = attacker.transform && attacker.transform.t > 0 ? 1.28 : 1;
  return base * DMG_SCALE * (w.def.mult || 1) * armor * school * trans * (attacker.heavyBoost || 1);
}
/* 伤害 = 招式基础值 × 断肢削弱 × 永久击杀加成（原来 3 层包装，现在一处算完） */
function baseDmg(attacker, M, w) {
  var dmg = baseDmgCore(attacker, M, w);
  var d = attacker.dismember;
  if (d && (d.arm || 0) > 0) dmg *= Math.max(0.35, 1 - 0.30 * d.arm);         /* 断手 */
  if (d && (d.shoulder || 0) > 0) dmg *= Math.max(0.40, 1 - 0.20 * d.shoulder); /* 断肩 */
  if (attacker && attacker.side === 'player') dmg *= 1 + Math.min(0.25, RESPAWN.metaKills * 0.01);
  return dmg;
}

/* 一次命中 = 世界冲击：顿帧、震屏、击退、色差闪白，敌打玩家和玩家打敌完全一样 */
/* 命中冲击的唯一入口：顿帧分级 + 震屏由 V22FEEL 统一处理（内部调用 IMPACT.hit），
   再按武器属性挂粒子。原来是「整段替换 + 再包一层」，现在合成一个函数。 */
function impactWave(attacker, target, power, wp, isBlock, color) {
  var M = (attacker && attacker.move && attacker.move.M) || null;
  V22FEEL.hit(attacker, target, power, wp, isBlock, color, M);
  if (!isBlock && typeof V22FX !== 'undefined') {
    var w = attacker && attacker.activeWeapons && attacker.activeWeapons()[0];
    var kind = w && w.kind;
    if (kind) V22FX.spawn(kind, wp, power);
  }
}
/* --- 石膏式真实裂痕 -------------------------------------------------------
   参考图：一道宽窄不一的锯齿主缝上下贯穿，两侧翻出白茬，细如发丝的次生裂纹
   从主缝分叉，缝口有崩落的碎屑与粉末；凿深了会露出内腔、里面零件崩飞出来。
   全部顶点都用射线打到「被击中那一块部件」的真实表面，再挂在部件下面，
   所以裂痕随部件一起转、贴在曲面上，绝不会飘在空中。 */
var CRAY = new T.Raycaster();
CRAY.near = 0; CRAY.far = 24;
var CRACK_MAT = {
  core: new T.MeshBasicMaterial({ color: 0x2b2621, side: T.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }),
  hair: new T.MeshBasicMaterial({ color: 0x453d33, side: T.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
  powder: new T.MeshBasicMaterial({ color: 0xfffaf0, side: T.DoubleSide,
          transparent: true, opacity: 0.92, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 })
};
/* 把一条宽度渐变的带状裂缝铺在任意朝向的曲面上：P 为表面点，N 为该点外法线 */
function crackMesh(P, N, widths, lift, mat) {
  var left = [], right = [], pos = [], n = P.length;
  for (var i = 0; i < n; i++) {
    var A = P[i], B = P[Math.min(i + 1, n - 1)], C = P[Math.max(i - 1, 0)];
    var dir = new T.Vector3().subVectors(B, C);
    if (dir.lengthSq() < 1e-9) dir.set(0, 1, 0);
    dir.normalize();
    var side = new T.Vector3().crossVectors(N[i], dir);
    if (side.lengthSq() < 1e-7) side.set(1, 0, 0);
    side.normalize();
    var w = widths[i] || 0.02;
    left.push(A.clone().addScaledVector(side, w).addScaledVector(N[i], lift));
    right.push(A.clone().addScaledVector(side, -w).addScaledVector(N[i], lift));
  }
  for (var j = 0; j < n - 1; j++) {
    var a = left[j], b = right[j], c = right[j + 1], d = left[j + 1];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeBoundingSphere();
  var m = new T.Mesh(g, mat);
  m.frustumCulled = false;
  return m;
}
/* 射线打到部件真实表面；打不中（比如环形部件的空处）就取最近的几何顶点 */
function projectToPart(mesh, x, y, faceN, bb, fallbackZ) {
  mesh.updateWorldMatrix(true, false);
  var origin = mesh.localToWorld(new T.Vector3(x, y, 0).addScaledVector(faceN, 7));
  var dir = faceN.clone().negate().transformDirection(mesh.matrixWorld).normalize();
  CRAY.set(origin, dir);
  var hits = CRAY.intersectObject(mesh, false);
  if (hits.length) {
    var p = mesh.worldToLocal(hits[0].point.clone());
    var nr = hits[0].face ? hits[0].face.normal.clone() : faceN.clone();
    if (nr.lengthSq() < 1e-8) nr.copy(faceN);
    nr.normalize();
    if (nr.dot(faceN) < 0) nr.negate();
    return { p: p, n: nr };
  }
  var at = mesh.geometry.attributes.position;
  var nat = mesh.geometry.attributes.normal;
  var best = 0, bd = 1e9;
  var wantZ = faceN.z > 0 ? bb.max.z : bb.min.z;
  for (var i = 0; i < at.count; i++) {
    var px = at.getX(i), py = at.getY(i), pz = at.getZ(i);
    var d = (px - x) * (px - x) + (py - y) * (py - y) + 0.35 * (pz - wantZ) * (pz - wantZ);
    if (d < bd) { bd = d; best = i; }
  }
  var q = new T.Vector3(at.getX(best), at.getY(best), at.getZ(best));
  var qn = nat ? new T.Vector3(nat.getX(best), nat.getY(best), nat.getZ(best)) : faceN.clone();
  if (qn.lengthSq() < 1e-8) qn.copy(faceN);
  qn.normalize();
  if (qn.dot(faceN) < 0) qn.negate();
  return { p: q, n: qn };
}
/* 崩落的白茬碎屑：贴着表面法线摆一小片不规则三角 */
function powderSpeck(g, p, n, r) {
  var t1 = new T.Vector3().crossVectors(n, new T.Vector3(0, 0, 1));
  if (t1.lengthSq() < 0.08) t1.set(1, 0, 0);
  t1.normalize();
  var t2 = new T.Vector3().crossVectors(n, t1).normalize();
  var o = p.clone().addScaledVector(n, 0.042);
  var a = o.clone().addScaledVector(t1, -r).addScaledVector(t2, -r * 0.5);
  var b = o.clone().addScaledVector(t1, r).addScaledVector(t2, -r * 0.2);
  var c = o.clone().addScaledVector(t2, r * 1.4);
  var geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(
    [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], 3));
  geo.computeBoundingSphere();
  g.add(new T.Mesh(geo, CRACK_MAT.powder));
}

Actor.prototype.surfacePoint = function (y, phi) {
  var k = Math.max(0.08, 1 - Math.abs((y - 7.40) / 2.30));
  return new T.Vector3(Math.cos(phi) * 1.92 * k * 1.04, y, Math.sin(phi) * 1.25 * k * 1.04);
};
/* 裂痕长在「被击中的那个部件」的表面上：胸口是方块，裂痕就在方块面上，
   跟着部件一起转，不会飘在空中。凿得够深，里面的零件会真的崩飞出来。 */
Actor.prototype.nearestZone = function (wp) {
  var local = this.root.worldToLocal(wp.clone());
  var best = null, bd = 1e9;
  for (var i = 0; i < this.zones.length; i++) {
    var z = this.zones[i];
    z.mesh.updateMatrixWorld();
    var c = z.mesh.localToWorld(new T.Vector3(0, 0, 0));
    var d = c.distanceTo(wp);
    if (d < bd) { bd = d; best = z; }
  }
  return best;
};
Actor.prototype.addCrackBase = function (dmg, wp) {
  var count = dmg > 11 ? 2 : 1;
  for (var c = 0; c < count; c++) {
    var z = this.nearestZone(wp);
    if (!z) continue;
    var bb = z.mesh.geometry.boundingBox;
    if (!bb) { z.mesh.geometry.computeBoundingBox(); bb = z.mesh.geometry.boundingBox; }
    var bw = bb.max.x - bb.min.x, bh = bb.max.y - bb.min.y;
    var faceN = new T.Vector3(0, 0, this.external ? 1 : -1);  /* 朝观察者的那一面 */
    var fallbackZ = this.external ? bb.max.z + 0.03 : bb.min.z - 0.03;
    var cx = clamp((Math.random() - 0.5) * bw * 0.42, bb.min.x, bb.max.x);
    var cy = clamp((Math.random() - 0.5) * bh * 0.42, bb.min.y, bb.max.y);
    var span = Math.max(0.22, Math.min(bw, bh) * 0.42);
    var clampX = function (v) { return clamp(v, bb.min.x + 0.02, bb.max.x - 0.02); };
    var clampY = function (v) { return clamp(v, bb.min.y + 0.02, bb.max.y - 0.02); };
    var proj = function (x, y) { return projectToPart(z.mesh, x, y, faceN, bb, fallbackZ); };
    var g = new T.Group();

    /* 裂痕颜色跟随被击中部件的材质：粉色角色的裂痕就是粉色凹槽，绝不再是一条黑道。
       暗槽=本体色压暗，翻边=本体色提亮，中间沿法线内凹，形成真实的凹槽体积感。 */
    var baseCol = (z.mat && z.mat.color) ? z.mat.color : new T.Color(0xdfefff);
    var groove = new T.Color(baseCol.r, baseCol.g, baseCol.b).multiplyScalar(0.30);
    var grooveHair = new T.Color(baseCol.r, baseCol.g, baseCol.b).multiplyScalar(0.46);
    var lip = new T.Color(baseCol.r, baseCol.g, baseCol.b).lerp(new T.Color(1, 1, 1), 0.34);
    var mGroove = new T.MeshStandardMaterial({ color: groove, emissive: groove, emissiveIntensity: 0.10,
      roughness: 0.62, metalness: 0.30, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    var mGrooveHair = new T.MeshBasicMaterial({ color: grooveHair, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    var mLip = new T.MeshStandardMaterial({ color: lip, roughness: 0.34, metalness: 0.55, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
    /* 裂痕也反光：凹槽内壁反射环境（比本体暗），翻边镜面高光——不再像贴纸 */
    if (typeof ENV_TEX !== 'undefined' && ENV_TEX) { mGroove.envMap = ENV_TEX; mLip.envMap = ENV_TEX; }
    mGroove.envMapIntensity = 0.55; mLip.envMapIntensity = 0.9;
    mGroove.needsUpdate = true; mLip.needsUpdate = true;
    g.userData.crackTint = { groove: mGroove, hair: mGrooveHair, lip: mLip };

    /* 主裂缝：上下贯穿的锯齿折线，宽度中段最粗、两端收细，像石膏被凿开 */
    var pts2 = [];
    for (var i = 0; i <= 6; i++) {
      var yy = cy + (i / 6 - 0.5) * bh * 0.80;
      var xx = cx + Math.sin(i * 1.8 + Math.random() * 2.2) * span * 0.42 +
               (Math.random() - 0.5) * span * 0.20;
      pts2.push([clampX(xx), clampY(yy)]);
    }
    var P = [], N = [], W = [];
    for (var k = 0; k < pts2.length; k++) {
      var pr = proj(pts2[k][0], pts2[k][1]);
      P.push(pr.p); N.push(pr.n);
      var widen = 1 + Math.min(1.4, (z.hits || 0) * 0.22);   /* 反复命中同一处：裂缝越来越宽 */
      W.push((0.032 + Math.abs(Math.sin(k * 2.1)) * 0.048 + (k === 3 ? 0.032 : 0)) * widen);
    }
    /* 先铺宽的亮色崩边，再压一道深色缝芯：边缘翻出白茬，中间是暗的裂口 */
    g.add(crackMesh(P, N, W.map(function (v) { return v * 1.95; }), 0.012, mLip));
    g.add(crackMesh(P, N, W, -0.010, mGroove));  /* 负 lift：真正凹进表面 */

    /* 次生细裂纹：从主缝上分叉出去，越细越短，末端自然消失 */
    var nBranch = 3 + Math.min(3, (z.hits || 0));   /* 打得越多分叉越多 */
    for (var bi = 0; bi < nBranch; bi++) {
      var k0 = 1 + Math.floor(Math.random() * (pts2.length - 2));
      var ang = Math.random() * Math.PI * 2;
      var BP = [], BN = [], BW = [];
      for (var q = 0; q < 3; q++) {
        var bx = pts2[k0][0] + Math.cos(ang) * span * 0.34 * q + (Math.random() - 0.5) * 0.03;
        var by = pts2[k0][1] + Math.sin(ang) * span * 0.34 * q + (Math.random() - 0.5) * 0.03;
        var bp = proj(clampX(bx), clampY(by));
        BP.push(bp.p); BN.push(bp.n); BW.push(0.015 * (1 - q * 0.26));
      }
      g.add(crackMesh(BP, BN, BW.map(function (v) { return v * 2.1; }), 0.011, mLip));
      g.add(crackMesh(BP, BN, BW, -0.006, mGrooveHair));
    }
    /* 缝口崩落的白茬碎片与粉末 */
    for (var ci = 0; ci < 4; ci++) {
      var kc = Math.floor(Math.random() * pts2.length);
      var cp = proj(clampX(pts2[kc][0] + rnd(-0.11, 0.11)),
                    clampY(pts2[kc][1] + rnd(-0.11, 0.11)));
      var chip = new T.Mesh(new T.TetrahedronGeometry(rnd(0.035, 0.095), 0),
                            (z.mat && z.mat.color) ? z.mat : CMAT.pShell);
      chip.position.copy(cp.p).addScaledVector(cp.n, 0.045);
      chip.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      g.add(chip);
      powderSpeck(g, cp.p, cp.n, rnd(0.012, 0.032));
    }
    for (var pi = 0; pi < 5; pi++) {
      var pk = Math.floor(Math.random() * pts2.length);
      var pp = proj(clampX(pts2[pk][0] + rnd(-0.16, 0.16)),
                    clampY(pts2[pk][1] + rnd(-0.16, 0.16)));
      powderSpeck(g, pp.p, pp.n, rnd(0.008, 0.024));
    }

    var deep = dmg >= 9 || z.hits >= 3;
    if (deep) {
      /* 凿到一定程度：崩出一个不规则缺口，露出暗色内腔，里面零件真的掉出来 */
      var ring = [], center = proj(cx, cy);
      for (var hi = 0; hi < 9; hi++) {
        var a = hi / 9 * Math.PI * 2;
        var hp = proj(clampX(cx + Math.cos(a) * span * 0.38 * rnd(0.65, 1.25)),
                      clampY(cy + Math.sin(a) * span * 0.44 * rnd(0.65, 1.25)));
        ring.push(hp.p.clone().addScaledVector(hp.n, 0.026));
      }
      var hv = [], cp0 = center.p.clone().addScaledVector(center.n, 0.026);
      for (var hj = 0; hj < 9; hj++) {
        var A = ring[hj], B = ring[(hj + 1) % 9];
        hv.push(cp0.x, cp0.y, cp0.z, A.x, A.y, A.z, B.x, B.y, B.z);
      }
      var holeGeo = new T.BufferGeometry();
      holeGeo.setAttribute('position', new T.Float32BufferAttribute(hv, 3));
      holeGeo.computeBoundingSphere();
      g.add(new T.Mesh(holeGeo, mGroove));
    }
    z.mesh.add(g);       /* 挂在部件下面，随部件一起转，绝不飘在空中 */
    this.cracks.push({ group: g, host: z.mesh, deep: deep });
    z.hits++;
    if (deep) this.ejectInterior(z, wp);
  }
};
/* 加裂痕：几何裂纹（本体） -> 石膏受力演出（V24） -> 裂纹贴图（V25） -> 碎块系统（V26）
   PIECE.crackVisuals = false（默认）时只记数、不画任何裂纹：
   战斗仍靠 cracks.length 累积伤害与判定死亡，但身上不再出现裂纹 / 裂纹贴图 / 崩茬飞屑。 */
Actor.prototype.addCrack = function (dmg, wp) {
  if (typeof PIECE !== 'undefined' && !PIECE.crackVisuals) {
    this.cracks.push({ ghost: true });     /* 虚记录：只占位计数，没有网格 */
    return;
  }
  this.addCrackBase(dmg, wp);
  this.addCrackStoneFx(dmg, wp);

  if (this.state === 'shell' && wp) {
    var z = this.nearestZone ? this.nearestZone(wp) : null;
    if (z) V25.hit(this, z, wp, dmg);
  }

  try {
    if (V26.isDuelist(this) && this.state === 'shell' && wp && isFinite(dmg)) {
      var st = V26.ensure(this);
      if (st && V26._strike && V26._strike.target === this) st.strike.copy(V26._strike.dir);
      V26.hit(this, dmg, wp);
    }
  } catch (e) { /* 碎裂系统异常不得打断战斗主链 */ }
};

Actor.prototype.ejectInterior = function (z, wp) {
  var n = 2 + Math.floor(Math.random() * 2);
  var mat = (z.mat && z.mat.color) ? z.mat : CMAT.pFrame;
  z.mesh.updateWorldMatrix(true, false);
  for (var i = 0; i < n; i++) {
    /* 内部零件不是通用小方块：直接拆这块部件的几何，缩成一小块崩出去 */
    var geo;
    try { geo = z.mesh.geometry.clone(); }
    catch (err) { geo = new T.TetrahedronGeometry(0.22, 0); }
    var sc = rnd(0.10, 0.23);
    geo.scale(sc, sc * rnd(0.8, 1.4), sc);
    var m = new T.Mesh(geo, mat);
    var p = z.mesh.localToWorld(new T.Vector3(rnd(-0.25, 0.25), rnd(-0.25, 0.25), 0));
    m.position.copy(p);
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    m.frustumCulled = false; scene.add(m);
    this.shards.push({ mesh: m, pos: p.clone(),
      vel: new T.Vector3(rnd(-7, 7), rnd(3, 10), rnd(-7, 7)),
      t: 0, bounce: 0, landed: false, restT: 0, fromBody: true });
  }
  /* 里面发光的内构件也一起崩飞，颜色跟这具身体的核心一致 */
  for (var q = 0; q < 2; q++) {
    var core = new T.Mesh(new T.OctahedronGeometry(rnd(0.10, 0.20), 0), CMAT.pCore);
    var pc = z.mesh.localToWorld(new T.Vector3(rnd(-0.2, 0.2), rnd(-0.2, 0.2), 0));
    core.position.copy(pc); core.frustumCulled = false; scene.add(core);
    this.shards.push({ mesh: core, pos: pc.clone(),
      vel: new T.Vector3(rnd(-6, 6), rnd(4, 9), rnd(-6, 6)),
      t: 0, bounce: 0, landed: false, restT: 0, fromBody: true });
  }
  logEvent(this.name + '：' + z.kind + ' 被凿深，内腔露出、里面的零件崩飞出来', 'hi');
};
Actor.prototype.clearCracksBase = function () {
  for (var i = 0; i < this.cracks.length; i++) {
    var rec = this.cracks[i], g = rec.group || rec;
    /* PIECE.crackVisuals=false 时压进去的是 {ghost:true} 虚记录：没有网格，跳过 */
    if (!g || typeof g.traverse !== 'function') continue;
    g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    if (g.userData && g.userData.crackTint) {
      var ct = g.userData.crackTint;
      ct.groove.dispose(); ct.hair.dispose(); ct.lip.dispose();
    }
    if (g.parent) g.parent.remove(g);
  }
  this.cracks.length = 0;
  for (var z = 0; z < this.zones.length; z++) this.zones[z].hits = 0;
};
/* 清裂痕：V26 碎块状态 -> V25 裂纹贴图 -> 本体几何裂纹 */
Actor.prototype.clearCracks = function () {
  V26.reset(this);
  V25.clear(this);
  this.clearCracksBase();
};

/* --- 碎块 --- */
Actor.prototype.spawnShards = function (n, coreMode) {
  /* 碎片必须是这具身体上真实拆下来的部件：菱形胸甲、方框、锥、翼、棱环……
     直接克隆部件的几何与材质，不拿通用小方块随便拼。 */
  var parts = this.shellParts.slice();
  /* 主世界玩家是 external：躯体由主世界建好，shellParts 为空。
     这时改从已登记的受击部件里拆，保证玩家碎裂同样落一地有自身特征的碎片。 */
  if (!parts.length) {
    for (var zi = 0; zi < this.zones.length; zi++) parts.push(this.zones[zi].mesh);
  }
  parts = dropPieceParts(parts);
  if (!parts.length) return;
  for (var i = 0; i < n; i++) {
    var src = parts[Math.floor(Math.random() * parts.length)];
    if (!src.geometry) continue;
    var geo = src.geometry.clone();
    var sc = rnd(0.16, 0.42);
    geo.scale(sc, sc * rnd(0.8, 1.5), sc);
    var m = new T.Mesh(geo, src.material);
    src.updateMatrixWorld();
    var p = src.getWorldPosition(new T.Vector3());
    if (!coreMode) p.add(new T.Vector3(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5)));
    m.position.copy(p); m.frustumCulled = false; scene.add(m);
    this.shards.push({ mesh: m, pos: p.clone(),
      vel: new T.Vector3(rnd(-8, 8), rnd(3, 12), rnd(-8, 8)),
      t: 0, bounce: 0, landed: false, restT: 0, fromBody: true });
  }
};
Actor.prototype.updateShardsBase = function (dt) {
  for (var i = this.shards.length - 1; i >= 0; i--) {
    var s = this.shards[i]; s.t += dt;
    if (!s.landed) {
      s.vel.y -= 25 * dt;
      s.pos.addScaledVector(s.vel, dt);
      var gy = groundAt(s.pos.x, s.pos.z) + 0.22;
      if (s.pos.y <= gy) {
        s.pos.y = gy;
        if (Math.abs(s.vel.y) > 2.4 && s.bounce < 2) {
          s.vel.y *= -0.32; s.vel.x *= 0.62; s.vel.z *= 0.62; s.bounce++;
        } else {
          s.landed = true; s.restT = s.t; s.vel.set(0, 0, 0);
        }
      }
      s.mesh.rotation.x += dt * 3.4; s.mesh.rotation.z += dt * 2.3;
    } else {
      /* 碎片落了一地之后，水才从地里渗出来，慢慢把它们吸到地下 */
      var k = clamp((s.t - s.restT - 1.1) / 6.5, 0, 1);
      s.pos.y = groundAt(s.pos.x, s.pos.z) + 0.22 - k * k * 1.5;
      s.mesh.scale.setScalar(Math.max(0.002, 1 - k * 0.98));
      s.mesh.rotation.y += dt * 0.4;
    }
    s.mesh.position.copy(s.pos);
    if (s.t > 10.5 || (s.landed && s.mesh.scale.x < 0.02)) {
      scene.remove(s.mesh); s.mesh.geometry.dispose(); this.shards.splice(i, 1);
    }
  }
};
/* 碎块推进：板片（V11 单独物理）先走，普通碎块交本体，最后补一次环境碰撞（V17C） */
Actor.prototype.updateShards = function (dt) {
  var plates = [], chunks = [];
  for (var i = 0; i < this.shards.length; i++) {
    if (this.shards[i].plate) plates.push(this.shards[i]); else chunks.push(this.shards[i]);
  }
  for (var p = plates.length - 1; p >= 0; p--) {
    if (!updateV11Plate(this, plates[p], dt)) {
      var dead = plates[p];
      scene.remove(dead.mesh);
      if (dead.mesh.geometry) dead.mesh.geometry.dispose();
      if (dead.mesh.material && dead.mesh.material.dispose) dead.mesh.material.dispose();
      plates.splice(p, 1);
    }
  }
  this.shards = chunks;
  this.updateShardsBase(dt);        /* 里面会删掉到期的普通碎块 */
  this.shards = chunks.concat(plates);

  for (var q = 0; q < this.shards.length; q++) {
    var s = this.shards[q];
    if (s.plate || s.landed || !s.pos) continue;
    v17PushOut(s.pos, s);
    if (s.mesh) s.mesh.position.copy(s.pos);
  }
};

Actor.prototype.clearShards = function () {
  for (var i = 0; i < this.shards.length; i++) {
    var s = this.shards[i]; scene.remove(s.mesh); s.mesh.geometry.dispose();
  }
  this.shards.length = 0;
};
