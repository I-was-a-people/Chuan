/* ====================================================================
   战斗：V22 八方位战术 / V22FEEL 打击时序 / V22FX 属性特效
   文件：js/93-combat-v22.js    载入顺序：28 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 28 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ===== V22：八方位战术包围 / 轮换进攻 / 根治卡抖 / 同伴阵亡变阵 / 远程归位 =====
   解决旧版「围住却打不到、卡住抖动」：环位半径压进攻击距离内，持令牌者再压深一层；
   方位稳定绑定，死亡不重排他人；包围圈缓慢旋转；同伴倒下全体后撤重排找突破口。 */
var V22 = {
  spin: 0, spinSpeed: 0.075, regroupT: 0,
  /* 八方位（相对玩家正面）：背后 / 侧后优先，正前留进攻缺口 */
  BEARINGS: [0, 0.70, 1.57, 2.45, Math.PI, -2.45, -1.57, -0.70],
  DOWN_REGROUP: 1.8,

  update: function (dt) {
    this.spin += dt * this.spinSpeed;
    if (this.spin > Math.PI * 2) this.spin -= Math.PI * 2;
    if (this.regroupT > 0) this.regroupT = Math.max(0, this.regroupT - dt);
    for (var i = 0; i < enemies.length; i++) {
      var ai = enemies[i].ai; if (!ai) continue;
      if (ai.retreatV22 > 0) ai.retreatV22 = Math.max(0, ai.retreatV22 - dt);
      if (ai.confuse > 0) ai.confuse = Math.max(0, ai.confuse - dt);
    }
    /* 弓手归位：远程单位切到弓组，绝不抡箭杆近战 */
    for (var j = 0; j < enemies.length; j++) {
      var e = enemies[j];
      if (e.state !== 'shell' || e.permaDead || !this.isRanged(e) || e.ai.rngReadyV22) continue;
      e.ai.rngReadyV22 = true;
      if (typeof weaponIsBow === 'function' && weaponIsBow(e)) continue;
      for (var ss = 0; ss < e.wepSets.length; ss++) {
        var grp = e.wepSets[ss];
        if (grp && grp[0] && (WFORM[grp[0].kind] || {}).form === 'bow') { e.selectWepSet(ss); break; }
      }
    }
  },
  isRanged: function (e) {
    if (!e || !e.weapons) return false;
    for (var i = 0; i < e.weapons.length; i++)
      if ((WFORM[e.weapons[i].kind] || {}).form === 'bow') return true;
    return false;
  },
  isElite: function (e) { return e === enemies[0] || !!(e.spec && e.spec.elite); },
  /* 稳定方位：敌人死亡不重排他人方位，避免目标点跳变引发抖动 */
  stableSlot: function (e, fallback) {
    if (e.ai.slotV22 === undefined) e.ai.slotV22 = (fallback || 0);
    return e.ai.slotV22;
  },
  reslot: function () {
    var list = [];
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.state === 'shell' && !e.permaDead) list.push(e);
    }
    for (var j = 0; j < list.length; j++) list[j].ai.slotV22 = j;
  },
  /* 战术目标点：八方位缓慢旋转 + 近战内圈/远程外圈/精英游走 + 持令牌者压进攻击圈 */
  tacticalPoint: function (e, px, pz, slot, count) {
    var bearing = this.BEARINGS[slot % 8] + this.spin;
    var fyaw = (typeof heroYaw !== 'undefined') ? heroYaw : 0;
    var fx = -Math.sin(fyaw), fz = -Math.cos(fyaw);
    var rx = -fz, rz = fx;
    var ranged = this.isRanged(e), elite = this.isElite(e);
    var radius;
    if (ranged) radius = 10.5 + (slot % 3) * 1.8;        /* 远程外圈 */
    else if (elite) radius = 6.2 + (slot % 2) * 0.9;     /* 精英外圈游走 */
    else radius = (slot % 2 === 0) ? 3.55 : 4.05;        /* 近战内/中圈，均在攻击距离内 */
    if (!ranged && !elite && typeof V20 !== 'undefined' && V20.token === e) radius = 3.0;  /* 持令牌压深 */
    if (this.regroupT > 0) radius += 3.4;                /* 同伴倒下：全体后撤 */
    if (e.ai.retreatV22 > 0) radius += 2.2;              /* 出招后撤回方位 */
    var x = px + fx * Math.cos(bearing) * radius + rx * Math.sin(bearing) * radius;
    var z = pz + fz * Math.cos(bearing) * radius + rz * Math.sin(bearing) * radius;
    return { x: x, z: z, radius: radius, ranged: ranged };
  },
  markRetreat: function (e) { e.ai.retreatV22 = 0.6; },
  /* 同伴阵亡：后撤 + 重排方位找新突破口 */
  onAllyDown: function (dead) {
    if (!dead || dead.side !== 'enemy') return;
    this.regroupT = this.DOWN_REGROUP;
    this.reslot();
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e === dead || e.state !== 'shell' || e.permaDead) continue;
      e.ai.retreatV22 = 1.2; e.ai.detour = 0.7;
      e.ai.t = Math.max(e.ai.t || 0, 0.5);
    }
    logEvent('一名同伴倒下——其余敌人后撤变阵，重新包抄寻找突破口', 'hi');
  },
  /* 敌人之间的小误伤 + 短暂内部混乱（一次挥砍最多误伤一个，不连锁致死） */
  friendlyFire: function (attacker, target, w, M, wp) {
    if (!M || !(M.dmg > 0.18)) return;
    for (var i = 1; i < enemies.length; i++) {
      var e = enemies[i];
      if (e === attacker || e === target || e.state !== 'shell' || e.permaDead || e.invuln > 0) continue;
      var dx = e.pos.x - wp.x, dz = e.pos.z - wp.z;
      if (dx * dx + dz * dz > 9.6) continue;             /* 命中点 3.1 内 */
      if (Math.random() > 0.14) continue;                /* 小概率擦伤 */
      var dmg = (attacker.cfg ? attacker.cfg.atkMax : 8) * 0.055;
      if (e.addCrack) e.addCrack(dmg, wp);
      if (e.takeDamage) e.takeDamage(dmg, wp, attacker);   /* 扣碎块耐久 */
      e.ai.confuse = 0.85; e.ai.t = Math.max(e.ai.t || 0, 0.35);
      logEvent(attacker.name + ' 的' + (w.def ? w.def.label : '攻击') + '误伤了 ' + e.name + '——阵型短暂混乱', 'hi');
      sparkAt(wp, 0xff9a6a, 6);
      break;
    }
  }
};
/* V22 包装：敌人挥砍带小误伤 */
/* V22 包装：同伴阵亡 -> 全员变阵 */


/* ===== V22FEEL：打击感四段时序（预备已有前摇 / 接触同帧爆发 / 结果位移硬直 / 余韵轻慢放） =====
   轻重分级：轻击短顿帧几乎不震、不慢放；重击长顿帧 + 微震 + 0.06s 慢放 + 三层音效。
   受击白闪：命中 1~2 帧把对方 PointLight 拉白拉亮，再平滑回原本颜色——不碰材质，零 GLSL 风险。 */
var V22FEEL = {
  flashes: [],
  tier: function (M) {
    M = M || {};
    if (M.peril || M.heavy || (M.dmg || 0) >= 0.5) return 2;   /* 重 */
    if ((M.dmg || 0) >= 0.30) return 1;                        /* 中 */
    return 0;                                                  /* 轻 */
  },
  hit: function (attacker, target, power, wp, isBlock, color, M) {
    var tier = this.tier(M);
    /* 接触帧：顿帧分级（轻2~3帧 / 中4~6帧 / 重8~12帧，60fps） */
    IMPACT.hit(attacker, target, power, wp, isBlock, color);
    if (!isBlock) {
      var want = tier === 2 ? 0.17 : (tier === 1 ? 0.085 : 0.045);
      if (IMPACT.stop < want) IMPACT.stop = want;
      /* 空间：受击位移夸张 2~3 倍（轻击不动、重击飞出），攻击者前冲一小步 */
      var dx = target.pos.x - attacker.pos.x, dz = target.pos.z - attacker.pos.z;
      var L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
      if (tier >= 1 && target.state === 'shell') {
        var extra = tier === 2 ? 4.6 : 2.0;   /* v23：受击位移再放大，看得见疼 */
        if (target.external) { heroKnock.x += ux * extra; heroKnock.z += uz * extra; }
        else { target.knock.x += ux * extra; target.knock.z += uz * extra; }
        /* v23：重击把人打得后仰踉跄（不是站着平移），短暂失衡旋转 */
        if (tier === 2 && target.impulse !== undefined) target.impulse = Math.max(target.impulse, 0.9);
        if (tier === 2 && target.external && typeof landLag !== 'undefined') {
          landLag = Math.max(landLag, 0.24);   /* 玩家被重击：短暂踉跄 */
        }
        /* 攻击者前冲：玩家 external 走 heroKnock，敌人走自己的 knock */
        if (attacker.external) { heroKnock.x += ux * 0.9; heroKnock.z += uz * 0.9; }
        else if (attacker.knock) { attacker.knock.x += ux * 1.2; attacker.knock.z += uz * 1.2; }
      }
      /* 重击镜头微 zoom 已由 IMPACT.shake 的 fov 处理，这里只补余韵：0.06s 慢放 */
      if (tier === 2 && IMPACT.slowT <= 0) IMPACT.slow(0.06);
      /* 三层打击音（轻1层、中2层、重3层） */
      if (typeof SFX17 !== 'undefined' && SFX17.impact) SFX17.impact(tier === 2, power);
    } else if (typeof SFX17 !== 'undefined') {
      SFX17.guard();
    }
    /* 结果：本体受击白闪 1~2 帧（PointLight 拉白） */
    if (target && target.light && target.state === 'shell') {
      var base = (target.cfg && target.cfg.glow) || 0xffffff;
      target.light.color.setHex(isBlock ? 0xcfe8ff : 0xffffff);
      target.light.intensity = isBlock ? 2.2 : (2.6 + power * 2.2);
      var found = null;
      for (var i = 0; i < this.flashes.length; i++) if (this.flashes[i].a === target) { found = this.flashes[i]; break; }
      if (!found) { found = { a: target, t: 0 }; this.flashes.push(found); }
      found.base = base; found.t = 0;
    }
  },
  update: function (dt) {
    for (var i = this.flashes.length - 1; i >= 0; i--) {
      var f = this.flashes[i]; f.t += dt;
      if (!f.a.light) { this.flashes.splice(i, 1); continue; }
      var k = clamp(f.t / 0.16, 0, 1);
      if (k >= 1) {
        f.a.light.color.setHex(f.base);
        f.a.light.intensity = 1.15;
        this.flashes.splice(i, 1);
      } else {
        f.a.light.intensity = lerp(2.6 + 2.2, 1.15, k);
      }
    }
  }
};
/* 包装战斗命中统一入口：带上当前招式 M 做轻重分级 */





/* ===== V22FX：武器属性命中特效（敌我同一套，火/冰/雷/毒/光/雾/水各不相同） =====
   命中后在受击点挂一簇持续元素粒子：火焰上飘、冰霜凝结、电弧跳、毒雾沉、光斑闪……
   属性由 w.kind 决定，与伤害/状态效果叠加，不改原 burst 的形状判定。 */
var V22FX = {
  parts: [],
  /* kind -> {色, 形状, 运动}: 运动 1上飘 2凝结 3电弧 4毒沉 5光闪 */
  ELEM: {
    blaze: { c: 0xff7a32, m: 1 }, stone: { c: 0xe0a860, m: 2 },
    wedge: { c: 0xffae6a, m: 1 }, tri: { c: 0xffa07c, m: 1 },
    frost: { c: 0x8fd8ff, m: 2 }, volt: { c: 0xd0a8ff, m: 3 },
    wood:  { c: 0x8fe07a, m: 4 }, knot: { c: 0xa8e088, m: 4 },
    ering: { c: 0xffd9a0, m: 5 }, light: { c: 0xffe38a, m: 5 },
    ling:  { c: 0x9fe8ff, m: 2 }, ring: { c: 0xbcd6ff, m: 2 },
    shade: { c: 0xa98fd6, m: 4 }, mist: { c: 0xd6e4f2, m: 4 },
    longsword: { c: 0xcfefff, m: 5 }, blade: { c: 0xeaf6ff, m: 5 }
  },
  spawn: function (kind, p, power) {
    var e = this.ELEM[kind] || { c: 0xcfefff, m: 5 };
    var n = Math.round(5 + power * 6);
    for (var i = 0; i < n; i++) {
      var geo;
      if (e.m === 2) geo = new T.OctahedronGeometry(0.16 + Math.random() * 0.12, 0);
      else if (e.m === 3) geo = new T.BoxGeometry(0.06, 0.32, 0.06);
      else if (e.m === 4) geo = new T.TetrahedronGeometry(0.20, 0);
      else geo = new T.ConeGeometry(0.14, 0.42, 4);
      var mat = new T.MeshBasicMaterial({ color: e.c, transparent: true, opacity: 0.9,
        depthWrite: false, blending: T.AdditiveBlending, fog: false });
      var o = new T.Mesh(geo, mat);
      o.position.copy(p).add(new T.Vector3(irand(-0.7, 0.7), irand(-0.4, 0.8), irand(-0.7, 0.7)));
      o.frustumCulled = false; scene.add(o);
      var v;
      if (e.m === 1) v = new T.Vector3(irand(-0.8, 0.8), irand(2.6, 5.2), irand(-0.8, 0.8));  /* 火焰上升 */
      else if (e.m === 4) v = new T.Vector3(irand(-1.6, 1.6), irand(-0.2, 0.7), irand(-1.6, 1.6)); /* 毒雾飘散 */
      else if (e.m === 3) v = new T.Vector3(irand(-3, 3), irand(-3, 3), irand(-3, 3));  /* 电弧四射 */
      else v = new T.Vector3(irand(-1.2, 1.2), irand(-0.4, 1.2), irand(-1.2, 1.2));
      this.parts.push({ m: o, v: v, t: 0, life: 0.55 + Math.random() * 0.5,
                        mode: e.m, spin: irand(-8, 8) });
    }
  },
  update: function (dt) {
    for (var i = this.parts.length - 1; i >= 0; i--) {
      var o = this.parts[i]; o.t += dt;
      o.m.position.addScaledVector(o.v, dt);
      if (o.mode === 1) o.v.y *= Math.pow(0.25, dt);        /* 火焰上飘减速 */
      else if (o.mode === 2) o.v.multiplyScalar(Math.pow(0.1, dt));  /* 冰晶迅速凝住 */
      else if (o.mode === 4) o.v.multiplyScalar(Math.pow(0.55, dt)); /* 毒雾缓慢 */
      else o.v.y -= 5 * dt;                                  /* 其余受重力 */
      o.m.rotation.x += dt * o.spin; o.m.rotation.y += dt * o.spin * 0.7;
      o.m.material.opacity = Math.max(0, 0.9 * (1 - o.t / o.life));
      o.m.scale.setScalar(1 + o.t * 0.5);
      if (o.t >= o.life) {
        scene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose();
        this.parts.splice(i, 1);
      }
    }
  }
};
/* 命中时挂属性粒子：包在 impactWave 外层，用武器 kind 判定属性 */
