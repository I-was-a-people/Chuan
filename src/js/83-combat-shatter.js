/* ====================================================================
   战斗：碎裂 / 核心破碎 / 复活 / 残灵 / 格挡
   文件：js/83-combat-shatter.js    载入顺序：18 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 18 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* --- 外壳碎裂 -> 核心暴露 -> 水分解外壳 -> 另寻躯体 --- */
Actor.prototype.shatterBody = function () {
  if (this.state !== 'shell') return;
  this.state = 'shatter'; this.tState = 0; this.deadOnce = true;
  this.deathWall = Date.now() + REVIVE_MS;   /* 真实墙钟：小于 1~2 小时绝不复原 */
  this.fastForward = false; this.fastBonus = 0;
  this.move = null; this.combo = null; this.active = null;
  this.block.active = false; this.block.want = false; this.blockMix = 0;
  /* 中心身体 / 头部的碎块先脱体：必须在外壳隐藏之前做，才拿得到正确世界坐标。
     脱离后的重力、落地、下沉全部在 PIECE.update 里，以后要改死亡演出只改 PIECE.detach。 */
  if (typeof PIECE !== 'undefined') PIECE.detach(this, this.defeatStyle);
  this.shell.visible = false; this.crackRoot.visible = false;
  this.shield.visible = false; this.guardRing.visible = false;
  this.coreGroup.visible = true; this.coreGroup.scale.setScalar(1);
  this.coreGroup.position.set(0, 4.2, 0);
  this.dropAll();                             /* 身上所有东西都丢失 */
  if (DEATH_FX.shards) this.spawnShards(30, false);   /* 全是这具身体真实拆下来的部件 */
  this.water.begin(this.pos, 'shell');
  IMPACT.slow(0.26);   /* V17：只留一瞬重击顿感，死亡流程快速连贯，不长时间慢放 */
  logEvent(this.name + '：断肢累积到极限，外壳崩成三维实体碎块飞散，核心（方块＋倒三角锥）露出', 'hi');
  logEvent('碎片落了一地，水从地里渗出来，慢慢把它们吸进地下分解', 'cy');
  logEvent(this.name + ' 外壳已碎，三维碎块落地后被水慢慢吸进地下', 'hi');
};
/* 外壳碎裂的全流程：决定演出方式 -> 本体碎裂 -> 板片/复活/核心去向/同伴变阵/碎块系统。
   原来是 6 层包裹（每层都重新赋值 Actor.prototype.shatter），顺序摊平在这里。 */
Actor.prototype.shatter = function (style) {
  if (this.state !== 'shell') return;

  var isPlayer = this.side === 'player';
  var isBoss = (this === enemies[0]);
  var coreBroken = this._coreBrokenV15B === true;

  /* --- 按最后一击决定演出：斩首 / 腰斩 / 贯穿 --- */
  if (!style) {
    var lh = this.lastHit || {};
    style = (lh.drive === 'v') ? 'decapitate'
          : (lh.drive === 'h') ? 'bisect'
          : (lh.name === '寸劲·点' || lh.name === '突刺') ? 'pierce' : 'shatter';
  }
  this.defeatStyle = style;
  var cz = new T.Vector3(this.pos.x, this.pos.y + 14.0, this.pos.z);
  if (style === 'decapitate') {
    this.chopPart(cz);
    logEvent('击败演出：斩首——头颅带着裂痕飞了出去', 'hi');
  } else if (style === 'bisect') {
    this.chopPart(new T.Vector3(this.pos.x, this.pos.y + 9.0, this.pos.z));
    this.chopPart(new T.Vector3(this.pos.x, this.pos.y + 7.5, this.pos.z));
    logEvent('击败演出：腰斩——上半身整片脱离、翻滚落地', 'hi');
  } else if (style === 'pierce') {
    this.chopPart(new T.Vector3(this.pos.x, this.pos.y + 6.6, this.pos.z));
    logEvent('击败演出：贯穿——引力核心被一击洞穿', 'hi');
  }

  this.shatterBody();              /* 状态切换 + 碎块 + 水 */

  /* 事件驱动复活：不再有固定墙钟时间 */
  this.deathWall = 0;
  this.reformAt = 0;

  if (DEATH_FX.plates) this.spawnVideoPlates(isPlayer ? 58 : 46);   /* 视频式板片只取视觉，不改判定 */

  if (isPlayer) {
    RESPAWN.onPlayerDown(this);
  } else {
    this.permaDead = true;
    if (isBoss) RESPAWN.onBossDown(this);
    else { RESPAWN.waveKills++; RESPAWN.metaKills++; }
  }

  /* 核心去向：首领永久消散，小怪核心漂流寻躯 */
  if (typeof CORE_DRIFT !== 'undefined' && this.side === 'enemy') {
    if (isBoss) logEvent('首领核心被击碎：水彻底收束核心，永久消散，绝不寻找新载体', 'hi');
    else CORE_DRIFT.spawn(this, coreBroken);
  }
  this._coreBrokenV15B = false;

  if (this.side === 'enemy') V22.onAllyDown(this);

  V24B.pending.push({ actor: this, wait: 0.9 });
  try { V26.shatterAll(this, style); } catch (e) {}
};

Actor.prototype.coreBreakBase = function () {
  if (this.state === 'repair') return;
  this.state = 'repair'; this.tState = 0; this.coreHp = 3;
  this.coreGroup.visible = false;
  if (DEATH_FX.shards) this.spawnShards(14, true);
  this.water.begin(this.pos, 'core');
  IMPACT.slow(0.20);   /* V17：核心碎裂短促收束 */
  logEvent(this.name + '：核心也碎了', 'hi');
  logEvent('水把核心吸进去修补（水与核心相互排斥）', 'cy');
};
/* 核心被打碎：小怪永久报废并让核心漂流寻躯；首领彻底消散 */
Actor.prototype.coreBreak = function () {
  var isMob = (this.side === 'enemy' && this !== enemies[0]);
  if (isMob) this._coreBrokenV15B = true;

  this.coreBreakBase();

  if (this.side !== 'player') {
    this.permaDead = true;
    logEvent(this.name + '：核心也被水分解，这具小怪永久报废', 'hi');
  }
  if (isMob) {
    if (typeof CORE_DRIFT !== 'undefined') CORE_DRIFT.spawn(this, true);
    logEvent(this.name + '：核心被摧毁，水吸入修补后吐出——能量衰减，继续漂流', 'hi');
  }
};

Actor.prototype.respawn = function () {
  var left = this.deathWall - Date.now() - (this.fastBonus || 0);
  if (left > 0) return false;                 /* 没到时间，不许复活 */
  this.clearShards(); this.clearCracks();
  this.shell.visible = true; this.crackRoot.visible = true;
  /* 碎块回到身上，地上的残块清掉 */
  if (typeof PIECE !== 'undefined') PIECE.restore(this);
  this.coreGroup.visible = false; this.coreGroup.scale.setScalar(1);
  this.coreGroup.position.set(0, 4.2, 0);
  this.life = 100; this.coreHp = 3; this.state = 'shell'; this.tState = 0;
  this.block.active = false; this.block.want = false; this.blockMix = 0;
  this.blockEnergy = 1; this.blockLock = 0;
  this.move = null; this.combo = null; this.active = null;
  this.stagger = 0; this.cooldown = 0.5; this.slow = 0;
  this.impulse = 0; this.knock.set(0, 0, 0);
  this.root.rotation.z = 0;
  this.fastForward = false; this.fastBonus = 0;
  if (!this.external) {
    var a = rnd(0, Math.PI * 2);
    this.pos.x += Math.cos(a) * rnd(12, 26);
    this.pos.z += Math.sin(a) * rnd(12, 26);
    this.pos.y = groundAt(this.pos.x, this.pos.z) + 0.35;
    this.root.position.copy(this.pos);
    this.selectWepSet(0);
  }
  this.water.fade();
  logEvent(this.name + '：核心不死，重新寻到一副躯体；裂痕清零，再战', 'cy');
  return true;
};
Actor.prototype.launchLing = function (other) {
  if (this.state !== 'shell') return;
  var w = null;
  for (var i = 0; i < this.weapons.length; i++)
    if (this.weapons[i].kind === 'ling' &&
        (this.weapons[i].state === 'orbit' || this.weapons[i].state === 'summoning')) {
      w = this.weapons[i]; break;
    }
  if (!w) { logEvent(this.name + '：零灵尚未归位', 'hi'); return; }
  w.state = 'out'; w.flyT = 0; w.hitCount = 0;
  // 首帧自动演示可能还没跑过 finalizeWeapons，此时 group.position 仍是 (0,0,0)；
  // 必须给它一个真实的公转起点，否则零灵会从地底原点飞出去
  var fp = w.group.position;
  if (Math.abs(fp.x) + Math.abs(fp.y - CORE_Y) + Math.abs(fp.z) < 0.001) {
    var fa = w.baseA, fr = ORBIT_R + w.offR;
    w.flyFrom.set(Math.cos(fa) * fr, CORE_Y + w.offY, Math.sin(fa) * fr);
  } else w.flyFrom.copy(fp);
  /* v10 不自动锁敌：零灵沿玩家当前朝向直线射出固定距离 R，绝不朝敌人飞、不追踪 */
  var shoot = LEASH_R * 1.35;
  var fwd = new T.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  var to = w.flyFrom.clone().addScaledVector(fwd, shoot); to.y = CORE_Y + w.offY;
  w.flyTo.copy(this.root.worldToLocal(this.root.localToWorld(to)));
  logEvent(this.name + ' · 零灵沿朝向直线射出（不追踪）', 'cy');
};
Actor.prototype.updateLing = function (other) {
  for (var i = 0; i < this.weapons.length; i++) {
    var w = this.weapons[i];
    if (w.kind !== 'ling' || (w.state !== 'out' && w.state !== 'back')) continue;
    var wp = this.root.localToWorld(w.group.position.clone());
    if (w.hitCount < 1) {
      var a = new T.Vector3(other.pos.x, other.pos.y + 1.0, other.pos.z),
          b = new T.Vector3(other.pos.x, other.pos.y + BODY_TOP, other.pos.z);
      var c = new T.Vector3(other.pos.x, other.pos.y + other.coreGroup.position.y + 0.4, other.pos.z);
      var hit = (other.state === 'core' || other.state === 'seek')
        ? wp.distanceTo(c) < 1.35 : pointSegDist(wp, a, b) < BODY_R + 0.32;
      if (hit && other.state !== 'repair' && other.state !== 'shatter') {
        w.hitCount = 1;
        applyHit(this, other, w, MOVES['寸劲·点'], wp);
        sparkAt(wp, 0x9fe8ff, 9);
      }
    }
  }
};

/* --- 格挡 --- */
Actor.prototype.startBlockBase = function (dur) {
  if (this.state !== 'shell' || this.stagger > 0) return;
  /* 武将式格挡：按一下立刻横举兵器在身前成一道斜墙，短前摇、短后摇 */
  this.block.want = true; this.block.dur = dur || 0.55; this.block.t = 0;
  this.move = null; this.combo = null; this.active = null;
  logEvent(this.name + ' · 横举兵器格挡（敌人出手瞬间格挡可弹反）', 'cy');
};
/* 举兵器：剑技识破（V17，近战） -> 出招中反制（v10，玩家） -> 本体起盾 */
Actor.prototype.startBlock = function (dur) {
  if (this.state !== 'shell' || this.stagger > 0) return;

  /* --- 识破：正在出招时按格挡，打断对方并重创 --- */
  if (this.move && (this.side === 'player' || this.side === 'enemy')) {
    if (this.side === 'enemy' && this.guard.deflect > 0) return;   /* 敌人识破短冷却 */
    var t = this.side === 'enemy' ? player : (this.other || enemy);
    var isRanged = (typeof weaponIsBow === 'function' && weaponIsBow(t));
    if (isRanged) {
      logEvent('远程来击无法识破，只能靠走位或旋剑水幕', 'hi');
      return;
    }
    if (t && t.state === 'shell') {
      this.invuln = Math.max(this.invuln || 0, 0.38);
      this.superArmor = Math.max(this.superArmor || 0, 0.40);
      this.guard.deflect = V17.GUARD_REC;
      IMPACT.burst('ring', this.coreWorld ? this.coreWorld() : this.pos, 0.6, 0xfff0c0);
      SFX17.parry();
      t.stagger = Math.max(t.stagger, 0.7); t.move = null; t.combo = null;
      t.addCrack(11, t.coreWorld ? t.coreWorld() : t.pos);
      if (typeof gainPoise === 'function') gainPoise(t, RES.PARRY_POISE * 1.5);
      var away = new T.Vector3(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z).normalize();
      if (t.dodgeTo) t.dodgeTo(away.x, away.z);
      logEvent('剑技识破！无敌帧反向劈砍，打断连招并重创躯干（近战有效）', 'hi');
      return;
    }
  }

  this.startBlockBase(dur);
};

Actor.prototype.updateBlockBase = function (dt) {
  var want = this.block.want ? 1 : 0;
  var rate = want ? dt / GUARD_UP : dt / GUARD_DOWN;
  if (this.blockMix < want) this.blockMix = Math.min(want, this.blockMix + rate);
  else if (this.blockMix > want) this.blockMix = Math.max(want, this.blockMix - rate);
  var active = this.blockMix > 0.62;
  if (active && !this.block.active) this.block.t = 0;   /* 弹反窗口从成盾那一刻算 */
  this.block.active = active;
  if (active) {
    this.block.t += dt;
    if (this.block.t > (this.block.dur || 0.55)) this.block.want = false;
  }
  if (this.blockLock > 0) this.blockLock = Math.max(0, this.blockLock - dt);
};
/* 格挡每帧：本体收势/计时 + 玩家长按持续耗光力、破防、回光力 */
Actor.prototype.updateBlock = function (dt) {
  this.updateBlockBase(dt);
  if (this.side !== 'player') return;
  var held = !!(battle.guardMouse || (typeof ckeys !== 'undefined' && ckeys['k']));
  if (held && this.state === 'shell') {
    this.block.want = true;
    if (this.block.active) {
      this.blockEnergy = Math.max(0, this.blockEnergy - dt * 0.28);   /* 长按持续掉光力 */
      this.block.t += 0;                                             /* 完美窗口从成盾那刻算 */
      if (this.blockEnergy <= 0) {
        this.block.want = false; this.block.active = false; this.blockMix = 0;
        this.stagger = Math.max(this.stagger, 0.6);
        this.blockLock = 0.9;
        logEvent('光力耗尽·破防！短暂露出破绽', 'hi');
      }
    }
  } else if (this.blockLock <= 0) {
    /* 不主动清 want：短按的 dur 计时仍由本体收势 */
    this.blockEnergy = Math.min(1, this.blockEnergy + dt * 0.20);
  }
};

Actor.prototype.moveBy = function (dx, dz, dt) {
  if (this.state !== 'shell') return;
  var sp = 9 * (this.slow > 0 ? 0.45 : 1);
  this.pos.x += dx * sp * dt; this.pos.z += dz * sp * dt;
  /* 世界没有边界，不要再被旧擂台半径 26 拽回去 */
  this.pos.x = clamp(this.pos.x, player.pos.x - 150, player.pos.x + 150);
  this.pos.z = clamp(this.pos.z, player.pos.z - 150, player.pos.z + 150);
};
Actor.prototype.update = function (dt, time, other) {
  if (this.slow > 0) this.slow -= dt;
  if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
  if (this.superArmor > 0) this.superArmor = Math.max(0, this.superArmor - dt);
  if (this.heavyBoost > 1) this.heavyBoost = Math.max(1, this.heavyBoost - dt * 0.55);
  if (this.dodge.inv > 0) this.dodge.inv = Math.max(0, this.dodge.inv - dt);
  if (this.external) {
    this.pos.copy(this.root.position);
    this.yaw = this.root.rotation.y;
  }
  /* v10 不自动锁敌：玩家的朝向只由自身移动决定，绝不因为攻击/锁定而转向敌人。
     敌人 AI 仍需面向玩家（战斗需要），只有 external 玩家跳过。 */
  if (!this.external) {
    this.faceTarget(other);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
  /* 被击败时身体会真的倾倒下沉，不是硬邦邦站着 */
  if (this.state !== 'shell') {
    this.root.rotation.z = lerp(this.root.rotation.z,
      this.side === 'player' ? 0.55 : 0.82, Math.min(1, dt * 1.6));
  } else if (this.impulse > 0) {
    this.impulse = Math.max(0, this.impulse - dt * 2.8);
    this.root.rotation.z = Math.sin(time * 62) * this.impulse * 0.15;
  } else if (this.root.rotation.z !== 0) {
    this.root.rotation.z = lerp(this.root.rotation.z, 0, Math.min(1, dt * 5));
  }
  this.root.updateMatrixWorld();
  this.updateBlock(dt);
  this.updateWeapons(dt, time);
  this.updateAttack(dt, time, other);
  this.finalizeWeapons(dt, time);
  this.updateLing(other);
  this.updateShards(dt);
  this.updateState(dt, time);
  this.water.update(dt, time);
  if (!this.external && this.state === 'shell') {
    this.shell.position.y = Math.sin(time * 1.3 + (this.side === 'player' ? 0 : 1.7)) * 0.16;
    if (this.headCore) {
      this.headCore.position.set(Math.sin(time * 1.1) * 0.10,
        11.90 + Math.sin(time * 1.7) * 0.13, Math.cos(time * 0.9) * 0.10);
      if (this.headHalo) this.headHalo.rotation.z = time * 0.5;
      if (this.headRing) this.headRing.rotation.z = Math.sin(time * 0.6) * 0.05;
    }
    if (this.sideDots) {
      this.sideDots[0].position.y = 12.95 + Math.sin(time * 1.9) * 0.22;
      this.sideDots[1].position.y = 12.95 + Math.sin(time * 1.9 + 1.4) * 0.22;
    }
    if (this.wings) {
      this.wings[0].rotation.z = 0.38 + Math.sin(time * 1.9) * 0.10;
      this.wings[1].rotation.z = -0.38 - Math.sin(time * 1.9 + 0.6) * 0.10;
    }
  }
  this.light.intensity = 1.0 + Math.sin(time * 2.2) * 0.25;
};
/* ---------------- 实例化：玩家 = 主世界第三人称角色本体 ---------------- */
var player = new Actor({
  root: heroGroup, shell: heroBody,
  name: '玩家', side: 'player', x: heroPos.x, z: heroPos.z, yaw: heroYaw,
  atkMin: 5, atkMax: 70, glow: 0x8fd8ff, coreColor: 0xffe8b0, weps: PLAYER_WEPS
});
/* V12_6 玩家的躯体来自主世界，registerZones 全标成 body；这里按高度重新标头/胸/腿，
   让敌人的刀砍到头/胸同样按渐进规则致死，伤害规则敌我对称。 */
function tagZonesByHeight(a) {
  for (var zi = 0; zi < a.zones.length; zi++) {
    var m = a.zones[zi].mesh;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    var cy = (m.geometry.boundingBox.max.y + m.geometry.boundingBox.min.y) * 0.5 + m.position.y;
    /* 已有明确标签的（几何小怪 / BOSS 样式）不覆盖，避免破坏装甲与四肢 */
    if (a.zones[zi].kind && a.zones[zi].kind !== 'body') continue;
    a.zones[zi].kind = cy > 10.5 ? 'head' : (cy > 5.2 ? 'chest' : 'leg');
  }
}
tagZonesByHeight(player);   // V12_6 玩家头/胸/腿核心标签
var enemies = [];
var enemy = new Actor({
  name: '人马座', side: 'enemy',
  x: heroPos.x + 20, z: heroPos.z - 8, yaw: -Math.PI / 2,
  atkMin: 2, atkMax: 40, glow: 0xffb488, coreColor: 0xffd0a0, weps: ENEMY_WEPS,
  spec: { reach: 8.0, read: 0.42, guard: 0.52, dodge: 0.32, feint: 0.28,
          aggr: 0.62, phase: 1.0 }
});
enemy.pos.y = groundAt(enemy.pos.x, enemy.pos.z) + 0.35;
/* 开局这只的头很小、很难打中：打中头时额外随机削几块身体碎块（见 PIECE.splashBody） */
enemy.headSplash = true;
enemy.root.position.copy(enemy.pos);
tagZonesByHeight(enemy);    // V12_6 人马座头/胸/腿核心标签，否则核心永远打不到
enemies.push(enemy);
/* 四个几何小怪：三角锥 / 正方形 / 菱形 / 圆形。它们弱、慢，可自由打，
   不像首领那样锁场地。首领只有人马座一个。 */
var MOB_SPEC = [
  { name: '三角锥', mobShape: 'tetra',   glow: 0xffb98a, coreColor: 0xffd9b0, atkMin: 2, atkMax: 18,
    reach: 6.0, read: 0.22, guard: 0.28, dodge: 0.30, feint: 0.12, aggr: 0.52, phase: 1.0,
    weps: [{ k: 'tri', n: 2 }], off: [26, 24] },
  { name: '正方形', mobShape: 'cube',    glow: 0x9fc8e8, coreColor: 0xeaf4ff, atkMin: 3, atkMax: 20,
    reach: 5.5, read: 0.30, guard: 0.52, dodge: 0.16, feint: 0.10, aggr: 0.48, phase: 1.0,
    weps: [{ k: 'stone', n: 2 }], off: [-30, 20] },
  { name: '菱形',   mobShape: 'diamond', glow: 0xc8a8e0, coreColor: 0xf6e6ff, atkMin: 3, atkMax: 22,
    reach: 6.5, read: 0.36, guard: 0.34, dodge: 0.48, feint: 0.22, aggr: 0.60, phase: 1.0,
    weps: [{ k: 'frost', n: 2 }], off: [16, -30] },
  { name: '圆形',   mobShape: 'sphere',  glow: 0x9fe0b8, coreColor: 0xe6fff0, atkMin: 2, atkMax: 18,
    reach: 7.0, read: 0.26, guard: 0.40, dodge: 0.36, feint: 0.16, aggr: 0.50, phase: 1.0,
    weps: [{ k: 'wood', n: 2 }], off: [-22, -28] }
];
for (var bi = 0; bi < MOB_SPEC.length; bi++) {
  var B = MOB_SPEC[bi];
  var bx = heroPos.x + B.off[0], bz = heroPos.z + B.off[1];
  var mob = new Actor({
    name: B.name, side: 'enemy', mobShape: B.mobShape, spec: B,
    x: bx, z: bz, yaw: Math.atan2(heroPos.x - bx, heroPos.z - bz),
    atkMin: B.atkMin, atkMax: B.atkMax, glow: B.glow, coreColor: B.coreColor, weps: B.weps
  });
  mob.pos.y = groundAt(mob.pos.x, mob.pos.z) + 0.35;
  mob.root.position.copy(mob.pos);
  mob.selectWepSet(0);
  enemies.push(mob);
}

/* 首领竞技场：一块固定空地，进圈锁定——不打死首领就出不去；小怪不锁 */
enemy.spec = enemy.spec || {};
enemy.spec.reach = 5.6; enemy.spec.read = 0.78; enemy.spec.guard = 0.88;
enemy.spec.dodge = 0.55; enemy.spec.feint = 0.62; enemy.spec.aggr = 0.82;
enemy.spec.parryPerfect = true;
var ARENA = {
  x: enemy.pos.x, z: enemy.pos.z, r: 30, active: false,
  ring: new T.Mesh(new T.RingGeometry(29.4, 30.2, 72),
    new T.MeshBasicMaterial({ color: 0xffcf9a, transparent: true, opacity: 0.0,
      side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
};
ARENA.ring.rotation.x = -Math.PI / 2;
ARENA.ring.position.set(ARENA.x, groundAt(ARENA.x, ARENA.z) + 0.10, ARENA.z);
scene.add(ARENA.ring);
/* V15C_BEGIN BOSS 竞技场：1~3 个独立封闭场地，与小怪区分开。
   只有进入场地才触发 BOSS 战；BOSS 不离开场地；击败后该场地永久锁定不再刷新。 */
var ARENA_SEALS = [];
(function () {
  var specs = [
    { x: ARENA.x, z: ARENA.z, r: ARENA.r, main: true },
    { x: ARENA.x + 210, z: ARENA.z - 120, r: 24, main: false },
    { x: ARENA.x - 190, z: ARENA.z + 150, r: 24, main: false }
  ];
  for (var i = 0; i < specs.length; i++) {
    var sp = specs[i];
    var ring = new T.Mesh(
      new T.RingGeometry(sp.r - 0.6, sp.r + 0.6, 72),
      new T.MeshBasicMaterial({ color: sp.main ? 0xffcf9a : 0xb9a6ff, transparent: true,
        opacity: sp.main ? 0 : 0.14, side: T.DoubleSide, depthWrite: false,
        blending: T.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(sp.x, groundAt(sp.x, sp.z) + 0.12, sp.z);
    scene.add(ring);
    ARENA_SEALS.push({ x: sp.x, z: sp.z, r: sp.r, main: sp.main,
                       ring: ring, sealed: false, entered: false });
  }
})();
function arenaSealAt(x, z) {
  for (var i = 0; i < ARENA_SEALS.length; i++) {
    var s = ARENA_SEALS[i];
    if (Math.hypot(x - s.x, z - s.z) < s.r - 2) return s;
  }
  return null;
}
function sealBossArena() {
  for (var i = 0; i < ARENA_SEALS.length; i++) {
    var s = ARENA_SEALS[i];
    if (!s.main) continue;
    s.sealed = true;
    s.ring.material.color.setHex(0x5a6472);
    s.ring.material.opacity = 0.34;
  }
  logEvent('首领场地永久封印：此处 BOSS 已消散，不再刷新', 'hi');
}
/* V15C_END */
function arenaClamp(p) {
  if (!ARENA.active) return;
  var dx = p.x - ARENA.x, dz = p.z - ARENA.z, d = Math.sqrt(dx * dx + dz * dz);
  if (d > ARENA.r - 1.2) {
    p.x = ARENA.x + dx / d * (ARENA.r - 1.2);
    p.z = ARENA.z + dz / d * (ARENA.r - 1.2);
  }
}
function updateArenaBase(dt) {
  if (enemy.state === 'shell' && !ARENA.active) {
    var d = Math.hypot(player.pos.x - ARENA.x, player.pos.z - ARENA.z);
    if (d < ARENA.r - 2) {
      ARENA.active = true;
      lockOverride = 0; lockTarget();
      logEvent('进入首领场地：击败人马座前无法离开，小怪除外', 'hi');
    }
  }
  if (ARENA.active) {
    ARENA.ring.material.opacity = Math.min(0.62, (ARENA.ring.material.opacity || 0) + dt * 1.6);
    if (enemy.state !== 'shell') {
      ARENA.active = false;
      logEvent('首领倒下，场地封锁解除', 'cy');
    }
  } else {
    ARENA.ring.material.opacity = Math.max(0, (ARENA.ring.material.opacity || 0) - dt * 1.2);
  }
}
/* 竞技场：进圈锁场地 + 记录战前存档点 */
function updateArena(dt) {
  var was = ARENA.active;
  updateArenaBase(dt);
  if (!was && ARENA.active) {
    RESPAWN.checkpoint = { x: heroPos.x, y: heroPos.y, z: heroPos.z, yaw: heroYaw };
    logEvent('存档点已记录：首领战前位置', 'cy');
  }
}

player.other = enemy;
for (var oi = 0; oi < enemies.length; oi++) enemies[oi].other = player;
player.selectWepSet(0);      /* 开局：零灵三件依次从背后冒出来，最终只留两件 */
enemy.selectWepSet(0);

/* ---------------- 地面破坏：打歪也有破碎 + 震动，修复和敌人一样慢 ---------------- */
var WOUNDS = [];
function groundSmash(attacker, M, w) {
  var col = (w && w.def) ? w.def.color : 0xd8c9ac;
  var fx = -Math.sin(attacker.yaw), fz = -Math.cos(attacker.yaw);  /* 正面 -Z */
  var x = attacker.pos.x + fx * 4.4, z = attacker.pos.z + fz * 4.4;
  var y0 = groundAt(x, z) + 0.06;
  var at = new T.Vector3(x, y0 + 0.4, z);
  /* V21_NOCRACK：取消坑面/裂纹/崩土/粉末，只保留镜头震动 + 水波涟漪反馈 */
  IMPACT.power = Math.max(IMPACT.power, 0.42);
  IMPACT.shakeDur = 0.34; IMPACT.shakeT = 0.34;
  IMPACT.flash = Math.max(IMPACT.flash, 0.14);
  IMPACT.amt = Math.max(IMPACT.amt, 0.30);
  IMPACT.spawnFx(at, 0.5, false, col);
  IMPACT.burst('ring', at, 0.55, 0xbfe9ff);
  logEvent(attacker.name + ' 挥空砸地：地面震颤、水波扩散（不碎裂地面）', 'cy');
}
/* V21_NOCRACK */
function updateGroundWounds(dt) {
  for (var i = WOUNDS.length - 1; i >= 0; i--) {
    var W = WOUNDS[i];
    if (W.fast) W.fastBonus += dt * REPAIR_MS / 14;
    var k = clamp((Date.now() - W.born + W.fastBonus) / REPAIR_MS, 0, 1);
    W.pit.material.opacity = 0.55 * (1 - k);
    W.group.scale.setScalar(Math.max(0.001, 1 - k * 0.98));
    for (var q = 0; q < W.shards.length; q++)
      W.shards[q].position.y = (W.shards[q].userData.baseY === undefined ? 0.20 : W.shards[q].userData.baseY) - k * 0.8;
    if (k >= 1) {
      scene.remove(W.group);
      W.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      WOUNDS.splice(i, 1);
    }
  }
}
function fmtClock(ms) {
  var t = Math.max(0, Math.floor(ms / 1000));
  var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), ss = t % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
}

/* ---------------- 智能 AI：会读招、会格挡、会闪避、会破防、会佯攻 ---------------- */
var BREAK_COMBOS = [['劈', '崩', '收势'], ['白鹤·上挑', '崩', '收势'],   // V12_5
                    ['云手·挥', '寸劲·点', '劈', '收势']];
var lockOverride = -1;
function lockTargetBase() {
  var best = null, bd = 1e9;
  /* 首领战只锁人马座：enemies[0] 就是首领，不能用当前 enemy（可能是刚路过的几何小怪） */
  if (ARENA.active && enemies[0] && enemies[0].state === 'shell') best = enemies[0];
  else if (lockOverride >= 0 && enemies[lockOverride] && enemies[lockOverride].state === 'shell')
    best = enemies[lockOverride];
  if (!best) {
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.state !== 'shell') continue;
      var dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z;
      var d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = e; }
    }
  }
  if (!best) best = enemies[0];
  enemy = best; player.other = enemy;
  for (var k = 0; k < enemies.length; k++) enemies[k].other = player;
}
/* 锁定：远处小怪可轮换，但首领战一律锁首领 */
function lockTarget() {
  lockTargetBase();
  if (V28.duelMode && enemies[0]) { enemy = enemies[0]; player.other = enemy; }
}

function chooseCombo(e, pool) {
  var opts = [];
  for (var i = 0; i < pool.length; i++)
    if (e.ai.last.indexOf(pool[i]) < 0) opts.push(pool[i]);
  if (!opts.length) opts = pool.slice();
  var c = opts[Math.floor(Math.random() * opts.length)];
  e.ai.last.push(c);
  if (e.ai.last.length > 2) e.ai.last.shift();
  return c;
}
/* V14A_COLLIDE_BEGIN */
/* 角色两两互斥：玩家 + 所有存活小怪/BOSS 做水平圆分离，谁也不许堆在一起穿模。
   玩家是 external，位置权威是主世界 heroPos，改完同步 root；敌人改各自 pos。 */
function separateActors() {
  /* V21_ANTIJITTER：死区 + 阻尼软分离；推完立刻重做环境碰撞。
     旧版 3 轮硬推会把敌人塞进树/石头，下一帧 collideHero 又推出来 -> 高频抖动。 */
  if (typeof V21 !== 'undefined' && V21.separate) { V21.separate(); return; }
  if (typeof player === 'undefined' || typeof enemies === 'undefined') return;
  var list = [], i;
  if (player.state === 'shell' && !player.cloning) list.push({ a: player, isHero: true });
  for (i = 1; i < enemies.length; i++) {
    var e = enemies[i];
    if (e.state === 'shell' && !e.permaDead) list.push({ a: e, isHero: false });
  }
  for (var pass = 0; pass < 2; pass++) {
    for (i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var A = list[i].a, B = list[j].a;
        var pa = list[i].isHero ? heroPos : A.pos;
        var pb = list[j].isHero ? heroPos : B.pos;
        var dx = pb.x - pa.x, dz = pb.z - pa.z;
        var d2 = dx * dx + dz * dz, gap = ACTOR_GAP - 0.10;
        if (d2 >= gap * gap) continue;
        if (d2 < 1e-6) { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); d2 = 1; }
        var d = Math.sqrt(d2), push = (gap - d) * 0.5 * 0.45;
        var ux = dx / d, uz = dz / d;
        pa.x -= ux * push; pa.z -= uz * push;
        pb.x += ux * push; pb.z += uz * push;
        if (!list[i].isHero) A.pos.copy(pa);
        if (!list[j].isHero) B.pos.copy(pb);
      }
    }
  }
  for (i = 0; i < list.length; i++) {
    if (list[i].isHero) { collideHero(heroPos); heroGroup.position.x = heroPos.x; heroGroup.position.z = heroPos.z; }
    else { collideHero(list[i].a.pos, true); }
  }
}/* V21_ANTIJITTER */
/* 场景小怪裁剪：只保留前 MOB_MAX 只存活的小怪在场上，多的直接报废隐藏。
   保证屏幕上永远不会垒超过 4 只。 */
function capMobs() {
  var alive = [];
  for (var i = 1; i < enemies.length; i++)
    if (enemies[i].state === 'shell' && !enemies[i].permaDead) alive.push(enemies[i]);
  for (var k = MOB_MAX; k < alive.length; k++) {
    alive[k].permaDead = true; alive[k].state = 'core';
    alive[k].root.visible = false;
  }
}
/* V14A_COLLIDE_END */

function updateBosses(dt) {
  for (var bi = 0; bi < enemies.length; bi++) {
    var e = enemies[bi], spec = e.spec || {}, ai = e.ai;
    if (e.state !== 'shell') continue;          /* 死了就只剩核心在跑，不再决策 */
    if (e.frozen > 0) {                          /* 定身：站着不动、不出招 */
      e.frozen = Math.max(0, e.frozen - dt);
      e.move = null; e.combo = null;
      e.light.color.setHex(0x9fd8ff);
      continue;
    }
    var dx = player.pos.x - e.pos.x, dz = player.pos.z - e.pos.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 0.0001;
    var nx = dx / d, nz = dz / d;
    ai.guardCd = Math.max(0, ai.guardCd - dt);
    ai.dodgeCd = Math.max(0, ai.dodgeCd - dt);
    ai.feintCd = Math.max(0, ai.feintCd - dt);
    ai.readCd = Math.max(0, ai.readCd - dt);
    ai.t -= dt;
    e.light.color.setHex(e.peril && e.peril.active ? 0xff3a2a : e.cfg.glow);  /* 危攻击红光 */
    if (ai.burn > 0) {
      ai.burn -= dt;
      if (Math.random() < dt * 1.3) e.addCrack(1.3, e.coreWorld());
    }
    /* 闪避位移 + 击退惯性：都是速度，不是瞬移 */
    if (e.dodge.t > 0) {
      e.dodge.t = Math.max(0, e.dodge.t - dt);
      e.pos.x += e.dodge.vx * dt; e.pos.z += e.dodge.vz * dt;
      e.dodge.vx *= Math.exp(-dt * 3); e.dodge.vz *= Math.exp(-dt * 3);
    }
    e.pos.x += e.knock.x * dt; e.pos.z += e.knock.z * dt;
    e.knock.multiplyScalar(Math.exp(-dt * 5.4));
    /* 阶段：裂痕越多越凶，不是从头到尾一个节奏 */
    var ph = e.cracks.length >= MAX_CRACKS * 0.72 ? 2 :
             (e.cracks.length >= MAX_CRACKS * 0.38 ? 1 : 0);
    if (ph !== ai.phase) {
      ai.phase = ph;
      if (ph > 0) logEvent(e.name + ' 进入第 ' + (ph + 1) + ' 阶段：出手更快、更不留空隙', 'hi');
    }
    var reach = spec.reach || 8;
    var aggr = (spec.aggr || 0.5) * (1 + ph * 0.30) * (spec.phase || 1);
    var sp = (8.0 + aggr * 3.2) * (e.slow > 0 ? 0.45 : 1);
    /* 走位：接近带侧移、贴身会后撤、中距离绕圈，不会傻傻直冲 */
    if (d > reach + 2.0) {
      e.pos.x += nx * sp * dt; e.pos.z += nz * sp * dt;
      e.pos.x += -nz * ai.strafe * sp * 0.28 * dt;
      e.pos.z += nx * ai.strafe * sp * 0.28 * dt;
    } else if (d < reach - 3.0) {
      e.pos.x -= nx * sp * 0.7 * dt; e.pos.z -= nz * sp * 0.7 * dt;
    } else {
      e.pos.x += -nz * ai.strafe * sp * 0.55 * dt;
      e.pos.z += nx * ai.strafe * sp * 0.55 * dt;
      if (Math.random() < dt * 0.35) ai.strafe *= -1;
    }
    if (ARENA.active && e === enemy) arenaClamp(e.pos);   /* 首领在场地内游走，不会跑远 */
    e.pos.y = lerp(e.pos.y, groundAt(e.pos.x, e.pos.z) + 0.35, clamp(dt * 6, 0, 1));
    collideHero(e.pos, true);          /* 山 / 树同样挡得住敌人 */
    e.faceTarget(player);
    /* 读招：看见玩家起手，会按自己的性格选择格挡或闪避 */
    var pm = player.move;
    var reading = pm && pm.M.dmg > 0 && pm.t < pm.M.w + 0.20 && d < reach + 6;
    if (reading && ai.readCd <= 0 && !e.block.want && e.dodge.t <= 0) {
      ai.readCd = 0.9;
      if (Math.random() < (spec.dodge || 0.2) && ai.dodgeCd <= 0) {
        e.dodgeTo(-nz * ai.strafe, nx * ai.strafe);
        ai.dodgeCd = rnd(1.4, 2.6);
      } else if (Math.random() < (spec.read || 0.3) * (spec.guard || 0.3) + 0.12 &&
                 ai.guardCd <= 0) {
        e.startBlock(0.85); ai.guardCd = rnd(1.8, 3.4);
      }
    }
    /* 危攻击：无法格挡，必须闪避 / 踩头 / 奉还。越到后面阶段出得越勤 */
    ai.perilCd = Math.max(0, (ai.perilCd === undefined ? rnd(7, 13) : ai.perilCd) - dt);
    if (ai.perilCd <= 0 && d < reach + 5 && !e.move && !e.block.want &&
        player.state === 'shell' && !battle.exec) {
      ai.perilCd = rnd(10, 17) / (1 + ph * 0.25);
      startPeril(e);
      continue;
    }
    /* 玩家一直龟缩格挡 -> 换破防重招；玩家挂机 -> 主动贴上来打 */
    /* V16 弓手：保持距离拉弓射箭，不近身抡砍 */
    if (weaponIsBow(e) && ai.t <= 0 && !e.move && d > STRIKE_R * 0.9 && d < 30 &&
        e.dodge.t <= 0 && player.state === 'shell' &&
        typeof ARROW !== 'undefined' && ARROW.fire(e, player)) {
      ai.t = rnd(1.6, 2.6);
      continue;
    }
    var turtling = player.block.active || player.blockMix > 0.4;
    var idle = (performance.now() - lastInput) > 2600;
    if (ai.t <= 0 && !e.move && d < STRIKE_R && e.dodge.t <= 0 && !e.block.want) {  // V12_3
      e.startCombo(chooseCombo(e, turtling ? BREAK_COMBOS : COMBOS_E));
      ai.t = rnd(1.5, 2.9) / (aggr * (idle ? 2.0 : 1.0));
      if (spec.feint && Math.random() < spec.feint * 0.35 && ai.feintCd <= 0) {
        ai.feintCd = rnd(3.0, 5.0);
        (function (who, sx, sz) {
          setTimeout(function () {
            if (who.move && who.state === 'shell') {
              who.move = null; who.combo = null; who.dodgeTo(sx, sz);
              logEvent(who.name + ' 佯攻后突然变招闪开', 'hi');
            }
          }, 260);
        })(e, -nz, nx);
      }
    }
    /* 抓玩家收招的硬直惩罚 */
    if (!player.move && !player.combo && player.cooldown > 0 &&
        !e.move && ai.t > 0.35 && d < reach + 3) ai.t = Math.min(ai.t, 0.18);
  }
}
function enemyAI(dt) { updateBosses(dt); }   /* 保留旧入口 */
