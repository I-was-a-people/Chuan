/* ====================================================================
   战斗：贴身刀砍 / 砍落部件 / 群殴战术 / 事件驱动复活
   文件：js/86-combat-duel.js    载入顺序：21 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 21 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ====================================================================
   新战斗层：贴身刀砍 · 砍落部件 · 真实战场式击败 · 群殴战术 · 事件驱动复活
   只参考攻击方式与节奏，不搬任何能量条 / 处决 / 危等游戏机制。
   ==================================================================== */
var SIDEFLASH = [];  /* 重组动画用的聚合光点 */

/* 侧闪：朝远离锁定对手的方向横移一步，带短暂无敌帧 */
function dodgeAway() {
  if (player.state !== 'shell') return;
  var t = player.other || enemy;
  var dx = 1, dz = 0;
  if (t) {
    dx = player.pos.x - t.pos.x; dz = player.pos.z - t.pos.z;
    var L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  }
  player.dodgeTo(dx, dz);
  player.dodge.inv = 0.42;
  /* v23：Shift 侧闪不再自带起跳；起跳只由空格负责，动作边界清晰 */
  IMPACT.burst('ring', player.coreWorld(), 0.5, 0xbfe9ff);
  SFX17.swish();
  logEvent('侧跳：带小跳的横向闪避，短暂无敌且真正产生位移', 'cy');
}

/* 砍落部件：把目标身上被击中的一块部件整片削下来，飞出去、留缺口 */
Actor.prototype.chopPart = function (wp) {
  var z = this.nearestZone(wp);
  if (!z || !z.mesh || !z.mesh.parent) return false;
  var mesh = z.mesh, mat = z.mat;
  var world = mesh.getWorldPosition(new T.Vector3());
  /* 已被碎块系统接管的中身 / 头：原件不再整块克隆出去。
     否则地上会多出一整颗头、一整块胸身（尺寸和原建模一样，只是慢慢缩掉），
     和 PIECE 自己那十几块碎块重复，看着就像"原建模没藏住"。
     真正的碎片由 PIECE 那边出，这里只管留缺口。 */
  var clipped = !!(typeof PIECE !== 'undefined' && PIECE.holderOf && PIECE.holderOf[mesh.uuid]);
  if (clipped) {
    /* 中身 / 头已经交给碎块系统：不再整块消失（那等于一下掉掉十四块）。
       这里只叠一次额外耐久伤害（约 1.6 标准击），不在这里判死——
       判死统一在 checkDeath / takeDamage 里做，避免「shatter 演出里再砍一刀」
       造成的无限递归（以前 chopPart 调 takeDamage 会一路 shatter 下去）。 */
    var ref = (typeof PIECE !== 'undefined' && PIECE.dura && PIECE.dura.ref)
      ? (PIECE.dura.ref[this.side] || PIECE.dura.ref.player) : 6.5;
    if (typeof PIECE !== 'undefined' && PIECE.hurt && this.state === 'shell')
      PIECE.hurt(this, wp || world, ref * 1.6, null, { flat: true, ref: ref });
    sparkAt(world, (mat && mat.color) ? mat.color.getHex() : 0xffffff, 12);
    IMPACT.burst('blade', world, 0.8, (mat && mat.color) ? mat.color.getHex() : 0xffffff);
    return true;
  }
  {
    var geo;
    try { geo = mesh.geometry.clone(); } catch (e) { return false; }
    mesh.updateWorldMatrix(true, false);
    var frag = new T.Mesh(geo, mat);
    frag.position.copy(world);
    frag.quaternion.setFromRotationMatrix(mesh.matrixWorld);
    frag.scale.copy(mesh.getWorldScale(new T.Vector3()));
    frag.frustumCulled = false; scene.add(frag);
    this.shards.push({ mesh: frag, pos: world.clone(),
      vel: new T.Vector3(rnd(-9, 9), rnd(5, 12), rnd(-9, 9)),
      t: 0, bounce: 0, landed: false, restT: 0, fromBody: true });
  }
  /* 部件从身体上消失，留下真实的缺口 */
  mesh.visible = false;
  z.chopped = true;
  if (typeof PIECE !== 'undefined') PIECE.onChop(mesh);   /* 中心身体/头被砍落时，碎块一起消失 */
  sparkAt(world, (mat && mat.color) ? mat.color.getHex() : 0xffffff, 12);
  IMPACT.burst('blade', world, 0.8, (mat && mat.color) ? mat.color.getHex() : 0xffffff);
  logEvent(this.name + '：一块部件被整片砍落飞出', 'hi');
  return true;
};

/* 包装命中：记录最后一击信息，重击砍落部件；V16 渐进断肢，核心累积才死 */
/* 击败演出多样化：斩首 / 腰斩 / 贯穿 / 粉碎，各有不同碎块飞散与日志 */
/* 事件驱动复活状态机：碎裂 -> 核心逃逸 -> 寻躯体/融山 -> 重组动画 -> 新生。
   无固定时间、不凭空出现，身体从水与碎片里重新长出来。 */
Actor.prototype.respawn = function () {
  var self = this;
  this.clearShards(); this.clearCracks();
  this.shell.visible = true; this.crackRoot.visible = true;
  if (typeof PIECE !== 'undefined') PIECE.restore(this);
  this.coreGroup.visible = false; this.coreGroup.scale.setScalar(1);
  this.coreGroup.position.set(0, 4.2, 0);
  this.life = 100; this.coreHp = 3; this.state = 'shell'; this.tState = 0;
  this.block.active = false; this.block.want = false; this.blockMix = 0;
  this.blockEnergy = 1; this.blockLock = 0;
  this.move = null; this.combo = null; this.active = null;
  this.stagger = 0; this.cooldown = 0.6; this.slow = 0;
  this.impulse = 0; this.knock.set(0, 0, 0);
  this.root.rotation.z = 0; this.root.scale.setScalar(1);
  if (!this.external) {
    var a = rnd(0, Math.PI * 2);
    this.pos.x += Math.cos(a) * rnd(10, 22);
    this.pos.z += Math.sin(a) * rnd(10, 22);
    this.pos.y = groundAt(this.pos.x, this.pos.z) + 0.35;
    this.root.position.copy(this.pos);
    this.selectWepSet(0);
  }
  this.water.fade();
  logEvent(this.name + '：碎片被水重组，新躯体从地里长出——裂痕清零，再战', 'cy');
  return true;
};

Actor.prototype.updateStateBase = function (dt, time) {
  if (this.state === 'shell') return;
  this.tState += dt;
  var c = this.coreGroup;
  if (this.state === 'shatter') {
    c.visible = true;
    c.position.set(0, 4.2 + Math.sin(time * 2.1) * 0.3, 0);
    c.rotation.y += dt * 0.6;
    if (this.tState > 2.2) { this.state = 'seek'; this.tState = 0;
      /* 选择一具躯体：优先最近敌人残骸，否则融进最近的山 */
      var tx = this.pos.x, tz = this.pos.z, best = null, bd = 1e9;
      for (var i = 0; i < enemies.length; i++) {
        if (enemies[i] === this || enemies[i].state === 'shell') continue;
        var d = Math.hypot(enemies[i].pos.x - this.pos.x, enemies[i].pos.z - this.pos.z);
        if (d < bd) { bd = d; best = enemies[i]; }
      }
      this.seekTarget = best ? { x: best.pos.x, z: best.pos.z, fuse: false }
                             : { x: this.pos.x + rnd(-30, 30), z: this.pos.z + rnd(-30, 30), fuse: true };
      logEvent(this.name + '：核心活着，' + (this.seekTarget.fuse ? '朝山体飞去融为山的一部分' : '飘向一具无主躯体'), 'cy');
    }
  } else if (this.state === 'seek') {
    c.visible = true;
    var tg = this.seekTarget || { x: this.pos.x, z: this.pos.z, fuse: true };
    if (!this.external) {
      var dx = tg.x - this.pos.x, dz = tg.z - this.pos.z;
      var d = Math.hypot(dx, dz) || 1;
      this.pos.x += dx / d * 9 * dt; this.pos.z += dz / d * 9 * dt;
      this.pos.y = lerp(this.pos.y, groundAt(this.pos.x, this.pos.z) + 2.4, clamp(dt * 3, 0, 1));
    }
    c.position.set(Math.sin(time * 2) * 0.5, 4.4 + Math.sin(time * 3) * 0.4, Math.cos(time * 2) * 0.5);
    c.rotation.y += dt * 1.8;
    if (this.tState > 2.6 || (!this.external && Math.hypot(tg.x - this.pos.x, tg.z - this.pos.z) < 2)) {
      this.state = 'reform'; this.tState = 0;
      logEvent(this.name + '：' + (tg.fuse ? '与山融为一体' : '核心钻入躯体') + '，开始重组身体', 'cy');
    }
  } else if (this.state === 'reform') {
    /* 重组动画 MV：碎片倒流、光点从四周聚合，身体从地下逐段升起 */
    c.visible = true;
    var t = this.tState, dur = 3.0;
    var up = clamp(t / dur, 0, 1);
    c.position.set(0, lerp(0.8, 4.2, up) + Math.sin(time * 4) * 0.15, 0);
    c.rotation.y += dt * 2.4;
    c.scale.setScalar(0.4 + 0.6 * up);
    if (SIDEFLASH.length < 26 && t < dur * 0.8) {
      var sp = glowSprite(0xdff3ff, rnd(0.9, 2.0), 0.85);
      var a = rnd(0, 6.28), r = rnd(6, 13);
      sp.position.set(this.pos.x + Math.cos(a) * r, this.pos.y + rnd(0.4, 3), this.pos.z + Math.sin(a) * r);
      scene.add(sp);
      SIDEFLASH.push({ s: sp, a: a, r: r, t: 0, host: this });
    }
    if (!this.external) this.root.scale.setScalar(Math.max(0.02, up));
    if (t >= dur) {
      this.root.scale.setScalar(1);
      this.state = 'shell'; this.tState = 0;
      this.respawn();
    }
  } else if (this.state === 'repair') {
    /* 核心碎裂：水吸进去修补再放出（保留原有机制，但同样走重组，不设墙钟） */
    var t2 = this.tState;
    if (t2 < 1.4) c.visible = false;
    else if (t2 < 2.4) {
      c.visible = true; c.position.set(0, lerp(0.35, 1.1, (t2 - 1.4)), 0);
      c.scale.setScalar(lerp(0.25, 1, (t2 - 1.4))); c.rotation.y += dt * 3;
    } else if (t2 < 3.4) {
      c.position.set(0, lerp(1.1, 4.6, t2 - 2.4), 0); c.scale.setScalar(1);
      c.rotation.y += dt * 1.6;
      if (!this._releaseLogged) { this._releaseLogged = true; this.water.fade(); }
    } else {
      this._releaseLogged = false; this.state = 'seek'; this.tState = 0;
      this.seekTarget = { x: this.pos.x + rnd(-24, 24), z: this.pos.z + rnd(-24, 24), fuse: false };
    }
  }
};
/* 状态机：死亡/重生演出（permaDead、水聚重构）优先，其余交给本体 */
Actor.prototype.updateState = function (dt, time) {
  /* 已永久报废的小怪：核心下沉、缩小、消失 */
  if (this.side === 'enemy' && this.permaDead) {
    this.tState += dt;
    var c = this.coreGroup;
    c.visible = true;
    c.position.y = lerp(c.position.y, 0.15, Math.min(1, dt * 1.5));
    c.rotation.y += dt * 1.3;
    var k = clamp((this.tState - 2.4) / 2.2, 0, 1);
    c.scale.setScalar(Math.max(0.01, 1 - k));
    if (k >= 1) { c.visible = false; this.root.visible = false; }
    return;
  }
  /* 玩家水聚重构：约 3 秒，结束后续战 */
  if (this.side === 'player' && this.cloning) {
    this.tState += dt;
    if (this.clonePod) {
      var u = clamp(this.tState / 2.6, 0, 1);
      this.clonePod.scale.setScalar(0.25 + u * 1.05);
      this.clonePod.rotation.y += dt * 4;
      this.clonePod.material.opacity = 0.52 * (1 - u * 0.5);
    }
    if (this.cloneBeam) {
      this.cloneBeam.material.opacity = 0.42 * Math.sin(Math.PI * u);
      this.cloneBeam.rotation.y += dt * 1.4;
    }
    if (this.tState >= 2.6) RESPAWN.finishClone(this);
    return;
  }
  this.updateStateBase(dt, time);
};

function updateSideFlash(dt) {
  for (var i = SIDEFLASH.length - 1; i >= 0; i--) {
    var o = SIDEFLASH[i]; o.t += dt;
    var k = clamp(o.t / 1.1, 0, 1);
    var s = o.s, host = o.host;
    var cx = host.pos.x, cz = host.pos.z, cy = host.pos.y + 2.4;
    s.position.set(lerp(s.position.x, cx, dt * 2.6),
                   lerp(s.position.y, cy, dt * 2.6),
                   lerp(s.position.z, cz, dt * 2.6));
    s.material.opacity = 0.85 * (1 - k);
    s.scale.setScalar(Math.max(0.01, (0.9 + host.root.scale.x) * (1 - k * 0.6)));
    if (k >= 1) { scene.remove(s); s.material.dispose(); SIDEFLASH.splice(i, 1); }
  }
}

/* 群殴战术 + 不鞭尸：多个敌人分工围攻，玩家倒下后全体停手 */
updateBosses = function (dt) {
  /* 不鞭尸：玩家死亡 / 重组期间，敌人不再进攻，收招后退回待机 */
  if (player.state !== 'shell') {
    for (var q = 0; q < enemies.length; q++) {
      var dq = enemies[q];
      if (dq.state !== 'shell') continue;
      dq.move = null; dq.combo = null; dq.block.want = false;
      dq.light.color.setHex(dq.cfg.glow || 0xffb488);
    }
    return;
  }
  for (var bi = 0; bi < enemies.length; bi++) {
    var e = enemies[bi], spec = e.spec || {}, ai = e.ai;
    if (e.state !== 'shell') continue;
    if (e.frozen > 0) { e.frozen = Math.max(0, e.frozen - dt); e.move = null; e.combo = null; continue; }
    var dx = player.pos.x - e.pos.x, dz = player.pos.z - e.pos.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 0.0001, nx = dx / d, nz = dz / d;
    ai.guardCd = Math.max(0, ai.guardCd - dt);
    ai.dodgeCd = Math.max(0, ai.dodgeCd - dt);
    ai.feintCd = Math.max(0, ai.feintCd - dt);
    ai.readCd = Math.max(0, ai.readCd - dt);
    ai.t -= dt;
    if (ai.burn > 0) { ai.burn -= dt; if (Math.random() < dt * 1.3) e.addCrack(1.3, e.coreWorld()); }
    if (e.dodge.t > 0) {
      e.dodge.t = Math.max(0, e.dodge.t - dt);
      e.pos.x += e.dodge.vx * dt; e.pos.z += e.dodge.vz * dt;
      e.dodge.vx *= Math.exp(-dt * 3); e.dodge.vz *= Math.exp(-dt * 3);
    }
    e.pos.x += e.knock.x * dt; e.pos.z += e.knock.z * dt;
    e.knock.multiplyScalar(Math.exp(-dt * 5.4));

    /* V20 环形包围阵型：按存活数把敌人分配到玩家四周的独立环位，互不重叠。
       slot0 正面逼近、slot1/2 左右包抄、slot3+ 远端牵制；半径分层，避免一剑砍多个。 */
    if (ai.role === undefined) ai.role = bi % 4;
    var role = ai.role;
    var reach = spec.reach || 5.6;
    var aggr = (spec.aggr || 0.5) * (1 + ai.phase * 0.3);
    var sp = (7.5 + aggr * 3.4) * (e.slow > 0 ? 0.5 : 1);
    var px = player.pos.x, pz = player.pos.z;
    /* V18：预判玩家侧跳落点，包抄者提前卡位，不再追着旧位置跑 */
    if (player.dodge && player.dodge.t > 0 && role !== 0) {
      px += player.dodge.vx * 0.32; pz += player.dodge.vz * 0.32;
    }
    var slot = 0, slots = 1;
    if (typeof V20 !== 'undefined') { slot = V20.slotOf(e, bi); slots = V20.slotCount(); }
    var tx = px, tz = pz;
    if (typeof V22 !== 'undefined') {
      slot = V22.stableSlot(e, slot);
      var ring = V22.tacticalPoint(e, px, pz, slot, slots);
      tx = ring.x; tz = ring.z;
    } else if (typeof V20 !== 'undefined') {
      var ring = V20.ringPoint(px, pz, slot, slots, e.pos.x, e.pos.z);
      tx = ring.x; tz = ring.z;
    } else {
      var ang = (slot / Math.max(1, slots)) * Math.PI * 2;
      tx = px + Math.sin(ang) * 4.2; tz = pz + Math.cos(ang) * 4.2;
    }
    if (e.ai.confuse > 0) { tx += (Math.random() - 0.5) * 1.6; tz += (Math.random() - 0.5) * 1.6; }
    /* V20 远距虚晃试探：离环位还远时小步靠近 + 侧移，不直冲；近身才全力 */
    var ddx = tx - e.pos.x, ddz = tz - e.pos.z, dd = Math.hypot(ddx, ddz) || 1;
    var probe = (typeof V20 !== 'undefined' && V20.probing(e, dd)) ? 0.42 : 1;
    if (dd > 1.4) {
      e.pos.x += ddx / dd * sp * probe * dt; e.pos.z += ddz / dd * sp * probe * dt;
      if (probe < 1) {   /* 试探的侧移虚晃 */
        e.pos.x += -nz * ai.strafe * sp * 0.22 * dt;
        e.pos.z += nx * ai.strafe * sp * 0.22 * dt;
      }
    } else {
      e.pos.x += -nz * ai.strafe * sp * 0.4 * dt;
      e.pos.z += nx * ai.strafe * sp * 0.4 * dt;
    }
    if (ARENA.active && e === enemy) arenaClamp(e.pos);
    /* V21_JUMP：敌人跳跃积分、落地震动；卡死时切切向绕行而不是原地抖 */
    if (typeof V21 !== 'undefined') V21.move(e, dt, nx, nz, sp);
    else {
      e.pos.y = lerp(e.pos.y, groundAt(e.pos.x, e.pos.z) + 0.35, clamp(dt * 6, 0, 1));
      collideHero(e.pos, true);
    }
    e.faceTarget(player);
    e.light.color.setHex(e.cfg.glow);

    /* V18 读招：白光举剑 / 红光重击与紫突刺必闪避，且举剑时机对准剑刃到达的瞬间 */
    var pm = player.move;
    var reading = pm && pm.M && pm.M.dmg > 0 &&
                  pm.t < pm.M.w + pm.M.a * 0.55 && d < reach + 6;
    if (ai.blockAt > 0) {
      ai.blockAt -= dt;
      if (ai.blockAt <= 0 && e.state === 'shell' && e.stagger <= 0 && !e.move) {
        e.startBlock(0.30);                 /* 短举：命中时 block.t 正好落在弹反窗口 */
        ai.guardCd = rnd(0.9, 1.8);
      }
    }
    if (reading && ai.readCd <= 0 && !e.block.want && e.dodge.t <= 0 && e.stagger <= 0) {
      var tier = (typeof V17 !== 'undefined') ? V17.tierOf(pm.M) : 'white';
      ai.readCd = (tier === 'white') ? 0.46 : 0.72;
      if (tier !== 'white' && ai.dodgeCd <= 0) {
        /* 红光不可格挡、紫突刺会刺穿格挡：往剑锋侧后方闪，短无敌 */
        e.dodgeTo(-nz * ai.strafe * 1.15 - nx * 0.35,
                   nx * ai.strafe * 1.15 - nz * 0.35);
        e.dodge.inv = 0.42; ai.dodgeCd = rnd(0.8, 1.5);
        logEvent(e.name + ' 看穿' + (tier === 'red' ? '红光重击' : '紫光突刺') +
                 '：侧后闪避，绝不硬挡', 'hi');
      } else if (tier === 'white' && ai.guardCd <= 0) {
        var gd = (spec.guard || 0.3) * (0.55 + (spec.read || 0.3));
        if (Math.random() < gd) {
          var remain = (pm.M.w - pm.t) + pm.M.a * 0.5;    /* 距离剑刃到达还有多久 */
          if (remain > 0.14) { ai.blockAt = Math.max(0.03, remain - 0.14); ai.readCd = 0.5; }
          else e.startBlock(0.30);
          ai.guardCd = rnd(0.9, 1.8);
        } else if (ai.dodgeCd <= 0) {
          e.dodgeTo(-nz * ai.strafe, nx * ai.strafe);
          e.dodge.inv = 0.36; ai.dodgeCd = rnd(1.0, 1.8);
        }
      }
    }
    /* 出招：贴身才打；多人时各自按 role 的节奏错峰，形成围攻而不是排队 */
    var ph = e.cracks.length >= MAX_CRACKS * 0.72 ? 2 : (e.cracks.length >= MAX_CRACKS * 0.38 ? 1 : 0);
    ai.phase = ph;
    var turtling = player.block.active || player.blockMix > 0.4;
    var idle = (performance.now() - lastInput) > 2600;
    var cdBias = role * 0.28;
    /* V20 轮流进攻：只有持令牌者能起手，避免全体同时出招 */
    var tokenOK = (typeof V20 === 'undefined') || V20.canAttack(e, d);
    /* V22 远程归位：弓手留外圈射箭，绝不近身抡箭杆 */
    if (typeof V22 !== 'undefined' && V22.isRanged(e) && d > 7 && d < 26 && ai.t <= 0 &&
        !e.move && e.state === 'shell' && player.state === 'shell' &&
        typeof ARROW !== 'undefined' && ARROW.fire(e, player)) {
      ai.t = rnd(1.7, 2.6);
      V22.markRetreat(e);
    }
    /* V21_LEAP：敌人也能像玩家一样跳起来攻击、空中格挡 */
    if (typeof V21 !== 'undefined') V21.jumpDecide(e, dt, d, tokenOK, turtling);
    if (tokenOK && ai.t <= 0 && !e.move && d < STRIKE_R && e.dodge.t <= 0 && !e.block.want &&
        !(e.ai.jump && e.ai.jump.v > 0)) {  // V12_3+V20+V21_LEAP
      e.startCombo(chooseCombo(e, turtling ? BREAK_COMBOS : COMBOS_E));
      if (typeof V20 !== 'undefined') V20.takeToken(e);
      if (typeof V22 !== 'undefined') V22.markRetreat(e);
      ai.t = rnd(1.3, 2.6) / (aggr * (idle ? 2.0 : 1.0)) + cdBias;
      if (spec.feint && Math.random() < spec.feint * 0.35 && ai.feintCd <= 0) {
        ai.feintCd = rnd(3, 5);
        (function (who, sx, sz) {
          setTimeout(function () {
            if (who.move && who.state === 'shell' && player.state === 'shell') {
              who.move = null; who.combo = null; who.dodgeTo(sx, sz);
              logEvent(who.name + ' 佯攻后突然变招闪开', 'hi');
            }
          }, 260);
        })(e, -nz, nx);
      }
    }
    /* V18 抓收招后摇 + V20 抓挥空/落地硬直：立刻抢攻 */
    var _playerOpen = (typeof COMBAT !== 'undefined' && COMBAT.player &&
      ((COMBAT.player.whiff || 0) > 0 || (COMBAT.player.landLag || 0) > 0));
    if ((!player.move && !player.combo && player.cooldown > 0 || _playerOpen) &&
        !e.move && !e.block.want && e.dodge.t <= 0 && d < STRIKE_R + 1.2 &&
        ((typeof V20 === 'undefined') || V20.canAttack(e, d))) {
      if (ai.t > 0.12) { ai.t = 0.12; ai.punish = true; }
    }
    if (ai.punish && ai.t <= 0 && !e.move && d < STRIKE_R + 1.2) {
      ai.punish = false;
      e.startCombo(chooseCombo(e, COMBOS_E));
      if (typeof V20 !== 'undefined') V20.takeToken(e);
      ai.t = rnd(0.9, 1.5) / (aggr * (idle ? 1.8 : 1));
      logEvent(e.name + ' 抓住收招破绽，抢先反击！', 'hi');
    }
  }
};

/* step 每帧推进重组光点 */
