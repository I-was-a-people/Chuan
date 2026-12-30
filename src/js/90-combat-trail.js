/* ====================================================================
   战斗：武器运动轨迹 WTRAIL
   文件：js/90-combat-trail.js    载入顺序：25 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 25 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============ V12_8 武器运动轨迹 ============
   每把在场的武器挥动时留下一条渐隐拖尾，起手阶段画出淡淡的预告弧，
   玩家一眼就能看出这一刀从哪儿挥来、往哪儿去，不再莫名其妙。 */
var WTRAIL = (function () {
  var SEG = 14;   /* V17 短拖尾：只留真实轨迹的一小段，不铺满全屏 */
  function ensure(a, w) {
    if (w._wtrail) return w._wtrail;
    var col = (w.def && w.def.color) || 0xffffff;
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(SEG * 3), 3));
    g.setDrawRange(0, 0);
    var mat = new T.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9,
      depthWrite: false, blending: T.AdditiveBlending, fog: false });
    var line = new T.Line(g, mat); line.frustumCulled = false; line.renderOrder = 6;
    a.root.add(line);
    var ag = new T.BufferGeometry();
    ag.setAttribute('position', new T.BufferAttribute(new Float32Array(24 * 3), 3));
    ag.setDrawRange(0, 0);
    var amat = new T.LineBasicMaterial({ color: col, transparent: true, opacity: 0.18,
      depthWrite: false, blending: T.AdditiveBlending, fog: false });
    var arc = new T.Line(ag, amat); arc.frustumCulled = false; arc.renderOrder = 5;
    a.root.add(arc);
    w._wtrail = { line: line, arc: arc, pts: [], life: 0 };
    return w._wtrail;
  }
  function record(a, w, M, t, e, i, n) {
    var tr = ensure(a, w);
    tr.pts.push(w.swingPos.clone());
    if (tr.pts.length > SEG) tr.pts.shift();
    tr.life = 0.30;   /* V17 命中有水光粒子，平时只是浅淡短光痕 */
    if (M.dmg > 0 && t < M.w) {
      var arr = tr.arc.geometry.attributes.position.array, tmp = new T.Vector3();
      for (var s = 0; s < 24; s++) {
        var u = s / 23;
        swingPosition(M, ease(u), i, n, M.w + u * M.a, tmp);
        arr[s * 3] = tmp.x; arr[s * 3 + 1] = tmp.y; arr[s * 3 + 2] = tmp.z;
      }
      tr.arc.geometry.setDrawRange(0, 24);
      tr.arc.geometry.attributes.position.needsUpdate = true;
      tr.arc.material.opacity = 0.16 + 0.20 * clamp(t / M.w, 0, 1);
    } else tr.arc.geometry.setDrawRange(0, 0);
  }
  function update(dt) {
    var all = [player].concat(enemies);
    for (var ai = 0; ai < all.length; ai++) {
      var ws = all[ai].weapons;
      for (var wi = 0; wi < ws.length; wi++) {
        var tr = ws[wi]._wtrail; if (!tr) continue;
        tr.life -= dt;
        if (tr.life <= 0 || tr.pts.length < 2) {
          tr.pts.length = 0;
          tr.line.geometry.setDrawRange(0, 0);
          tr.arc.geometry.setDrawRange(0, 0);
          continue;
        }
        var arr = tr.line.geometry.attributes.position.array, L = tr.pts.length;
        for (var k = 0; k < L; k++) {
          arr[k * 3] = tr.pts[k].x; arr[k * 3 + 1] = tr.pts[k].y; arr[k * 3 + 2] = tr.pts[k].z;
        }
        tr.line.geometry.setDrawRange(0, L);
        tr.line.geometry.attributes.position.needsUpdate = true;
        tr.line.material.opacity = 0.5 * clamp(tr.life / 0.30, 0, 1);
      }
    }
  }
  return { record: record, update: update, SEG: SEG };
})();
function recordWeaponTrail(a, w, M, t, e, i, n) { WTRAIL.record(a, w, M, t, e, i, n); }

/* V14B_ORBIT_BEGIN */
/* 环绕飞剑：近身自动刮伤。3 柄在 orbit 状态且玩家在 shell 时，周期性检查贴身敌人，
   用极轻的招式自动划一道——不打断玩家出招，也不抢人头，只是"护在身边"。 */
var ORBIT = { cd: 0, period: 0.55, grazes: 0 };
MOVES['自动刮伤'] = { w: 0.01, a: 0.01, r: 0.01, dmg: 0.10, drive: 'gather', r0: 1.6, r1: 1.6, a0: 0, a1: 0, graze: true };
function orbitAutoGraze(dt) {
  ORBIT.cd -= dt;
  if (ORBIT.cd > 0 || !player || player.state !== 'shell' || player.cloning) return;
  var orbiting = 0;
  for (var i = 0; i < player.weapons.length; i++)
    if (player.weapons[i].state === 'orbit' &&
        (player.weapons[i].kind === 'blade' || player.weapons[i].kind === 'cleaver')) orbiting++;
  if (orbiting < 2) return;                  /* 至少有2柄在环绕才刮 */
  var w = null;
  for (var j = 0; j < player.weapons.length; j++)
    if (player.weapons[j].state === 'orbit' &&
        (player.weapons[j].kind === 'blade' || player.weapons[j].kind === 'cleaver')) { w = player.weapons[j]; break; }
  /* 环绕刮伤：敌人（跳过首发首领）+ 额外目标（调试镜像）都在范围内 */
  var targets = (typeof EXTRA_TARGETS !== 'undefined' && EXTRA_TARGETS.length)
    ? enemies.concat(EXTRA_TARGETS) : enemies;
  for (var k = 1; k < targets.length; k++) {
    var e = targets[k];
    if (!e || e === player) continue;
    if (e.state !== 'shell' || e.permaDead || e.invuln > 0 || e.block.active) continue;
    var dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z;
    if (dx * dx + dz * dz > 3.3 * 3.3) continue;   /* 贴身才刮 */
    var wp = e.coreWorld ? e.coreWorld() : new T.Vector3(e.pos.x, e.pos.y + 4.2, e.pos.z);
    applyHit(player, e, w, MOVES['自动刮伤'], wp);
    ORBIT.grazes++;
    ORBIT.cd = ORBIT.period;
    break;                                   /* 一个周期只刮一个，避免群伤失衡 */
  }
}
/* V14B_ORBIT_END */

/* V14D_RITE_BEGIN */
/* 银月归序：一场天象仪式替代瞬间刷怪。只复活普通/精英小怪，BOSS 永不复活。
   三阶段：warn(预警,天空转银白+敌人静止) -> transit(过渡,银月升起+碎片沿光丝聚合)
           -> rebirth(重生,残骸拼回机体原地满状态)。可按 X 跳过。 */
var MOONRITE = {
  phase: 'idle', t: 0, warnT: 1.4, transitT: 3.6,
  moon: null, threads: [], banner: null, sky0: null, fog0: null,
  skip: false,
  begin: function () {
    if (this.phase !== 'idle') return false;
    this.phase = 'warn'; this.t = 0; this.skip = false;
    /* 银白满月：不占命中，纯天象，缓慢升到高空 */
    if (!this.moon) {
      var g = new T.SphereGeometry(9, 24, 16);
      var m = new T.MeshBasicMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.0,
                                        fog: false, depthWrite: false });
      this.moon = new T.Mesh(g, m); this.moon.frustumCulled = false;
      this.moon.position.set(heroPos.x - 120, groundAt(heroPos.x, heroPos.z) - 10, heroPos.z - 320);
      scene.add(this.moon);
    }
    this.banner = document.getElementById('moonrite-banner');
    if (this.banner) { this.banner.style.display = 'block'; this.banner.textContent = '银月升起，残影重聚'; }
    /* 天空 / 雾 记录原色，预警阶段慢慢转银白 */
    if (scene.background && scene.background.getHex) this.sky0 = scene.background.getHex();
    if (scene.fog && scene.fog.color && scene.fog.color.getHex) this.fog0 = scene.fog.color.getHex();
    logEvent('银月升起，残影重聚——场上残敌静止，残骸即将归位', 'cy');
    return true;
  },
  /* 造光丝：从地面散落残骸到其出生点的一条上升光带 */
  spawnThreads: function () {
    this.clearThreads();
    for (var i = 1; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e.permaDead) continue;
      var sp = RESPAWN.spawns[i] || { x: e.pos.x, y: e.pos.y, z: e.pos.z };
      var a = new T.Vector3(sp.x, groundAt(sp.x, sp.z) + 0.2, sp.z);
      var b = new T.Vector3(sp.x, sp.y + 6.5, sp.z);
      var geo = new T.BufferGeometry().setFromPoints([a, b]);
      var mat = new T.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0,
                                          blending: T.AdditiveBlending, depthWrite: false });
      var line = new T.Line(geo, mat); line.frustumCulled = false; scene.add(line);
      this.threads.push(line);
    }
  },
  clearThreads: function () {
    for (var i = 0; i < this.threads.length; i++) {
      scene.remove(this.threads[i]);
      if (this.threads[i].geometry) this.threads[i].geometry.dispose();
      if (this.threads[i].material) this.threads[i].material.dispose();
    }
    this.threads.length = 0;
  },
  /* 让地面残留碎片/板片沿光丝浮起聚合（视觉，不改判定） */
  gatherShards: function (u) {
    for (var i = 1; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e.shards) continue;
      for (var k = 0; k < e.shards.length; k++) {
        var sh = e.shards[k]; if (!sh || !sh.mesh) continue;
        var home = sh.home || (sh.home = sh.mesh.position.clone());
        var up = 2.5 * u * u;
        sh.mesh.position.y = home.y + up;
        sh.mesh.rotation.y += 0.04;
        if (sh.mesh.material && sh.mesh.material.opacity !== undefined)
          sh.mesh.material.opacity = Math.max(0, 1 - u * 0.9);
      }
    }
  },
  update: function (dt) {
    if (this.phase === 'idle') return;
    if (this.skip) { this.finish(); return; }
    this.t += dt;
    var skyMix = 0;
    if (this.phase === 'warn') {
      skyMix = clamp(this.t / this.warnT, 0, 1) * 0.5;
      if (this.t >= this.warnT) {
        this.phase = 'transit'; this.t = 0;
        this.spawnThreads();
        logEvent('银月当空：残骸沿光丝浮起，重新拼回机体轮廓', 'cy');
        if (typeof IMPACT !== 'undefined') IMPACT.flash = Math.max(IMPACT.flash, 0.22);
      }
    } else if (this.phase === 'transit') {
      var u = clamp(this.t / this.transitT, 0, 1);
      skyMix = 0.5 + u * 0.35;
      /* 银月从地平线升起 */
      if (this.moon) {
        this.moon.position.y = lerp(groundAt(heroPos.x, heroPos.z) - 10,
                                     groundAt(heroPos.x, heroPos.z) + 150, u);
        this.moon.material.opacity = Math.sin(Math.PI * u) * 0.85;
      }
      for (var i = 0; i < this.threads.length; i++) {
        this.threads[i].material.opacity = Math.sin(Math.PI * u) * 0.75;
      }
      this.gatherShards(u);
      if (this.t >= this.transitT) {
        this.phase = 'rebirth'; this.finish();
      }
    }
    /* 天空转银白 */
    if (this.sky0 !== null && scene.background && scene.background.setHex)
      scene.background.setHex(this.sky0).lerp(new T.Color(0xe8f2ff), skyMix);
    if (this.fog0 !== null && scene.fog && scene.fog.color && scene.fog.color.setHex)
      scene.fog.color.setHex(this.fog0).lerp(new T.Color(0xdcecff), skyMix);
  },
  finish: function () {
    if (this.phase === 'idle') return;
    this.clearThreads();
    if (this.moon) this.moon.material.opacity = 0;
    if (this.banner) this.banner.style.display = 'none';
    if (this.sky0 !== null && scene.background && scene.background.setHex) scene.background.setHex(this.sky0);
    if (this.fog0 !== null && scene.fog && scene.fog.color && scene.fog.color.setHex) scene.fog.color.setHex(this.fog0);
    var wave = ++RESPAWN.wave;
    /* V15B 银月归序 = 波次间隙仪式：漂流核心随月华寄宿新躯，外观可与旧体不同 */
    for (var m = 0; m < MOB_SPEC.length; m++) RESPAWN.makeMob(Math.random() < 0.35 ? Math.floor(Math.random() * MOB_SPEC.length) : m);
    if (typeof capMobs === 'function') capMobs();
    this.phase = 'idle'; this.t = 0;
    logEvent('第 ' + wave + ' 波：残骸重组完毕，新怪原地满状态恢复战斗', 'cy');
    if (typeof renderStatus === 'function') renderStatus();
  },
  skipRite: function () {
    if (this.phase === 'idle') return false;
    this.skip = true; this.finish();
    logEvent('跳过银月仪式，直接开战', 'cy');
    return true;
  }
};
/* V14D_RITE_END */

/* V15A_BEGIN 剑刃光刺：从剑尖射出细长剑形光束，中距离穿刺，消耗能量 */
var BEAM = {
  energy: 1, cost: 0.34, regen: 0.16, shots: [],
  reset: function () {
    for (var i = 0; i < this.shots.length; i++) {
      scene.remove(this.shots[i].mesh);
      try { this.shots[i].mesh.geometry.dispose(); this.shots[i].mesh.material.dispose(); } catch (e) {}
    }
    this.shots.length = 0; this.energy = 1;
  },
  fire: function (shooter, other) {
    if (!shooter || shooter.state !== 'shell') return false;
    if (this.energy < this.cost) { logEvent('剑刃光刺能量不足（能量稀缺，需等待回复）', 'hi'); return false; }
    this.energy -= this.cost;
    var fwd = new T.Vector3(-Math.sin(shooter.yaw), 0, -Math.cos(shooter.yaw));
    var start = new T.Vector3(shooter.pos.x, shooter.pos.y + CORE_Y, shooter.pos.z).addScaledVector(fwd, 2.2);
    var geo = scifiBladeGeo(3.0, 0.11, 0.0);
    var col = (shooter.def && shooter.def.color) || (WDEF.longsword && WDEF.longsword.color) || 0xcfefff;
    var mat = mkMat(col, col, 1.4, { roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.92 });
    var m = new T.Mesh(geo, mat);
    m.position.copy(start);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), fwd);  /* 剑尖朝向飞行方向 */
    m.frustumCulled = false; scene.add(m);
    this.shots.push({ mesh: m, pos: start.clone(), dir: fwd, t: 0, life: 1.05,
                      shooter: shooter, hit: false, hitSet: {} });
    sparkAt(start, col, 8);
    logEvent(shooter.name + ' · 剑刃光刺射出（消耗能量，直线穿刺不追踪）', 'cy');
    return true;
  },
  update: function (dt) {
    this.energy = Math.min(1, this.energy + dt * this.regen);
    for (var i = this.shots.length - 1; i >= 0; i--) {
      var b = this.shots[i];
      b.t += dt;
      b.pos.addScaledVector(b.dir, 22 * dt);
      b.mesh.position.copy(b.pos);
      b.mesh.material.opacity = 0.92 * Math.max(0, 1 - b.t / b.life);
      /* 命中判定：光束到敌人身体胶囊 */
      var foes = (b.shooter.side === 'player') ? enemies.slice(1) : [player];
      for (var k = 0; k < foes.length; k++) {
        var t = foes[k];
        if (!t || t.state !== 'shell' || b.hitSet[t.uid || (t.uid = Math.random())]) continue;
        var a = new T.Vector3(t.pos.x, t.pos.y + 1.0, t.pos.z);
        var bb = new T.Vector3(t.pos.x, t.pos.y + BODY_TOP, t.pos.z);
        if (pointSegDist(b.pos, a, bb) < BODY_R + 0.5) {
          b.hitSet[t.uid] = true; b.hit = true;
          var w = { kind: 'longsword', def: WDEF.longsword, index: -1 };
          applyHit(b.shooter, t, w, MOVES['剑刃光刺'], b.pos.clone());
          sparkAt(b.pos.clone(), WDEF.longsword.color, 12);
        }
      }
      if (b.t >= b.life || b.hit) {
        scene.remove(b.mesh);
        try { b.mesh.geometry.dispose(); b.mesh.material.dispose(); } catch (e2) {}
        this.shots.splice(i, 1);
      }
    }
  }
};
/* V15A_END */

/* V15B_BEGIN 水主题核心漂流寻躯：
   小怪肢体碎、核心完好 -> 核心化为发光小球离开原地缓慢漂流，寻找空白机械躯体寄宿，
   寄宿后生成新小怪（不是旧身体复活，外观可能不同）。核心被水摧毁修补后能量衰减。
   BOSS 核心碎 -> 水彻底收束，不生成漂流球，永不复活。 */
var CORE_DRIFT = {
  orbs: [], hosts: [], settled: 0,
  reset: function () {
    for (var i = 0; i < this.orbs.length; i++) {
      scene.remove(this.orbs[i].mesh);
      try { this.orbs[i].mesh.geometry.dispose(); this.orbs[i].mesh.material.dispose(); } catch (e) {}
    }
    this.orbs.length = 0; this.settled = 0;
    this.buildHosts();
  },
  /* 空白机械躯体：地图里几处半透明机体轮廓，漂流核心碰到就寄宿 */
  buildHosts: function () {
    for (var i = 0; i < this.hosts.length; i++) {
      scene.remove(this.hosts[i]);
      try { this.hosts[i].geometry.dispose(); this.hosts[i].material.dispose(); } catch (e) {}
    }
    this.hosts.length = 0;
    for (var h = 0; h < 5; h++) {
      var a = h / 5 * Math.PI * 2 + 0.6, rr = 52 + h * 4;
      var x = heroPos.x + Math.cos(a) * rr, z = heroPos.z + Math.sin(a) * rr;
      var g = new T.OctahedronGeometry(1.5, 0);
      var m = new T.MeshStandardMaterial({ color: 0x8fa6bd, metalness: 0.5, roughness: 0.6,
        transparent: true, opacity: 0.20, emissive: 0x2b4a66, emissiveIntensity: 0.3 });
      var mesh = new T.Mesh(g, m);
      mesh.position.set(x, groundAt(x, z) + 2.2, z);
      mesh.frustumCulled = false; scene.add(mesh);
      this.hosts.push(mesh);
    }
  },
  /* 小怪碎裂且核心完好时调用：生成漂流核心小球 */
  spawn: function (actor, weakened) {
    if (!actor || actor === enemies[0]) return;   // BOSS 不漂流
    var specIdx = MOB_SPEC.indexOf(actor.spec);
    if (specIdx < 0) specIdx = Math.floor(Math.random() * MOB_SPEC.length);
    var col = (actor.spec && actor.spec.coreColor) || 0xbfe8ff;
    var g = new T.SphereGeometry(weakened ? 0.55 : 0.78, 12, 9);
    var m = new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4,
      metalness: 0.3, roughness: 0.25, transparent: true, opacity: 0.95 });
    var mesh = new T.Mesh(g, m);
    var p = actor.pos.clone(); p.y = groundAt(p.x, p.z) + 2.0;
    mesh.position.copy(p); mesh.frustumCulled = false; scene.add(mesh);
    var orb = { mesh: mesh, pos: p, vel: new T.Vector3(), t: 0,
      energy: weakened ? 0.45 : 1.0, weakened: !!weakened, specIdx: specIdx,
      host: null, seed: Math.random() * 6.28 };
    this.orbs.push(orb);
    logEvent(weakened
      ? actor.name + '：核心经水修补后吐出，能量衰减，继续漂流等待载体'
      : actor.name + '：残骸被水流收走融入自然，核心脱离残骸开始漂流寻躯', 'cy');
    return orb;
  },
  update: function (dt, time) {
    time = time || (typeof performance !== 'undefined' ? performance.now() / 1000 : 0);
    for (var i = this.orbs.length - 1; i >= 0; i--) {
      var o = this.orbs[i];
      o.t += dt;
      /* 缓慢漂流：核心像发光小球在地面移动，之字机动 */
      var sp = (0.9 + 0.5 * o.energy) * (1 + 0.15 * Math.sin(time * 0.8));
      o.pos.x += (Math.sin(time * 0.7 + o.seed) * sp + sp * 0.35) * dt;
      o.pos.z += Math.cos(time * 0.6 + o.seed) * sp * dt;
      o.pos.y = groundAt(o.pos.x, o.pos.z) + 1.8 + Math.sin(time * 2 + o.seed) * 0.35;
      o.mesh.position.copy(o.pos);
      o.mesh.rotation.y += dt * 1.4;
      o.mesh.material.opacity = 0.72 + 0.22 * Math.sin(time * 3 + o.seed);
      /* 找最近的空白机体：靠近就寄宿 */
      if (!o.host) {
        var best = -1, bd = 1e9;
        for (var h = 0; h < this.hosts.length; h++) {
          var hp = this.hosts[h].position;
          var d = Math.hypot(hp.x - o.pos.x, hp.z - o.pos.z);
          if (d < bd) { bd = d; best = h; }
        }
        if (best >= 0 && bd < 3.2) o.host = this.hosts[best];
      }
      if (o.host) {
        var hp2 = o.host.position;
        o.pos.x = lerp(o.pos.x, hp2.x, clamp(dt * 2.2, 0, 1));
        o.pos.z = lerp(o.pos.z, hp2.z, clamp(dt * 2.2, 0, 1));
        o.pos.y = lerp(o.pos.y, hp2.y, clamp(dt * 2.2, 0, 1));
        o.mesh.position.copy(o.pos);
        o.host.material.opacity = lerp(o.host.material.opacity, 0.75, clamp(dt * 3, 0, 1));
        o.host.material.emissiveIntensity = 1.2;
        if (Math.hypot(hp2.x - o.pos.x, hp2.z - o.pos.z) < 0.6) {
          /* 寄宿：生成新小怪（外观可换一种），能量衰减则攻击更弱 */
          var idx = Math.random() < 0.4
            ? Math.floor(Math.random() * MOB_SPEC.length) : o.specIdx;
          var nm = (typeof RESPAWN !== 'undefined' && RESPAWN.makeMob) ? RESPAWN.makeMob(idx) : null;
          if (nm) {
            if (o.weakened) { nm.atkMin = Math.max(1, (nm.atkMin || 2) - 1);
                              nm.atkMax = Math.max(3, (nm.atkMax || 18) - 5); }
            nm.name = '寄宿·' + nm.name;
          }
          this.settled++;
          logEvent('漂流核心寄宿空白机体，新躯体成型（' + (nm ? nm.name : '新小怪') + '）', 'cy');
          o.host.material.opacity = 0.20; o.host.material.emissiveIntensity = 0.3;
          scene.remove(o.mesh);
          try { o.mesh.geometry.dispose(); o.mesh.material.dispose(); } catch (e2) {}
          this.orbs.splice(i, 1);
        }
      }
    }
  }
};
/* V15B_END */

/* V15B shatter 包装：小怪核心完好→漂流球；BOSS→水彻底收束永久消散 */
/* V15B coreBreak 标记：核心被水摧毁→修补后能量衰减 */
if (typeof CORE_DRIFT !== 'undefined') CORE_DRIFT.buildHosts();  // V15B 初始化空白机体
if (typeof TRAPS !== 'undefined') TRAPS.build();                // V15C 初始化陷阱

/* V15C_BEGIN 陷阱系统：旋转刃 + 地面尖刺。
   敌人被击退/引诱进陷阱范围就受伤甚至直接核心击杀；玩家踩到只受伤不秒杀。 */
var TRAPS = {
  list: [], enabled: true,
  reset: function () {
    for (var i = 0; i < this.list.length; i++) {
      var t = this.list[i];
      scene.remove(t.group);
      try { t.group.traverse(function (o) { if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose(); }); } catch (e) {}
    }
    this.list.length = 0; this.build();
  },
  build: function () {
    var self = this;
    var spots = [
      { x: heroPos.x + 16, z: heroPos.z + 14, kind: 'blade' },
      { x: heroPos.x - 20, z: heroPos.z + 10, kind: 'spike' },
      { x: heroPos.x + 8,  z: heroPos.z - 24, kind: 'blade' },
      { x: heroPos.x - 12, z: heroPos.z - 20, kind: 'spike' }
    ];
    for (var i = 0; i < spots.length; i++) {
      var sp = spots[i], g = new T.Group();
      var y = groundAt(sp.x, sp.z);
      if (sp.kind === 'blade') {
        var m = new T.MeshStandardMaterial({ color: 0xd9e6f5, metalness: 0.95, roughness: 0.18,
          emissive: 0x335577, emissiveIntensity: 0.5 });
        for (var b = 0; b < 3; b++) {
          var blade = new T.Mesh(new T.BoxGeometry(3.6, 0.12, 0.5), m);
          blade.rotation.y = b * Math.PI / 3;
          blade.frustumCulled = false; g.add(blade);
        }
        var hub = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 1.2, 10), m);
        g.add(hub);
      } else {
        var mm = new T.MeshStandardMaterial({ color: 0xbcc8d6, metalness: 0.82, roughness: 0.32 });
        for (var k = 0; k < 7; k++) {
          var a2 = k / 7 * Math.PI * 2, rr = k === 6 ? 0 : 1.1;
          var spike = new T.Mesh(new T.ConeGeometry(0.28, 1.6, 5), mm);
          spike.position.set(Math.cos(a2) * rr, 0.5, Math.sin(a2) * rr);
          spike.frustumCulled = false; g.add(spike);
        }
      }
      g.position.set(sp.x, y + (sp.kind === 'blade' ? 1.4 : 0.1), sp.z);
      g.frustumCulled = false; scene.add(g);
      this.list.push({ group: g, x: sp.x, z: sp.z, kind: sp.kind,
                       r: sp.kind === 'blade' ? 2.6 : 2.1, cd: 0 });
    }
  },
  update: function (dt) {
    if (!this.enabled) return;
    for (var i = 0; i < this.list.length; i++) {
      var t = this.list[i];
      if (t.kind === 'blade') t.group.rotation.y += dt * 3.4;  /* 旋转刃持续转动 */
      if (t.cd > 0) { t.cd -= dt; continue; }
      /* 敌人被击退/引诱进陷阱：直接核心击杀 */
      for (var e = 1; e < enemies.length; e++) {
        var en = enemies[e];
        if (en.state !== 'shell' || en.permaDead) continue;
        if (Math.hypot(en.pos.x - t.x, en.pos.z - t.z) < t.r) {
          t.cd = 0.8;
          logEvent(en.name + ' 被引诱撞入' + (t.kind === 'blade' ? '旋转刃' : '尖刺') + '陷阱！', 'hi');
          var _wp = new T.Vector3(en.pos.x, en.pos.y + 4, en.pos.z);
          sparkAt(_wp, 0xff9a6a, 16);
          IMPACT.hit && IMPACT.hit(player, en, 0.9, _wp, false, 0xff9a6a);
          en.addCrack(40, _wp);
          en.life = 0; en.shatter('bisect');   /* 环境击杀：直接碎裂，走完整核心/漂流链 */
          break;
        }
      }
      /* 玩家踩到只受伤、不秒杀 */
      if (typeof player !== 'undefined' && player.state === 'shell' && player.invuln <= 0) {
        if (Math.hypot(player.pos.x - t.x, player.pos.z - t.z) < t.r * 0.7) {
          t.cd = 1.2;
          var trapWp = new T.Vector3(player.pos.x, player.pos.y + 4, player.pos.z);
          player.addCrack(9, trapWp);
          /* 扣碎块耐久：按玩家自己的伤害量级折算，大约等于挨一标准击 */
          if (player.takeDamage) player.takeDamage(9, trapWp, null,
            { ref: (typeof PIECE !== 'undefined' && PIECE.dura) ? PIECE.dura.ref.player : 6.5 });
          player.stagger = Math.max(player.stagger, 0.4);
          player.invuln = 0.8;
          logEvent('你踩中了陷阱，碎了一块外壳', 'hi');
        }
      }
    }
  }
};
/* V15C_END */




/* V17 模块插入点：COMBAT IIFE 末尾，确保所有 startBlock/applyHit 覆盖都已生效 */
