/* ====================================================================
   战斗：分层格挡 / 完美弹开 / 识破 / RESPAWN 复活体系
   文件：js/89-combat-guard.js    载入顺序：24 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 24 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ===== v10 分层格挡：基础防御 / 完美弹开 / 识破反击 ===== */
/* 基础防御：长按持续耗能，能量空了破防；不按则收势。完美弹开窗口仍由 block.t<0.24 决定。 */
/* 完美弹开：命中判定里已有 block.t<0.24 分支；这里补"回光力 + 架势削满提示" */


/* V11_MARKER =================================================================
   v11：
   A. 碎裂演出按视频参考——白色切面薄板悬浮爆散、圆盘头与方块核心分离（只取视觉）
   B. 按住左键拖动转镜头（已在交互层恢复）
   C. 三类复活：玩家克隆体/无克隆重开、小怪波次刷新且已杀不复活、BOSS 一次性死亡+
      玩家战败回战前存档点满血重打
   ========================================================================= */
var RESPAWN = {
  maxClones: 3, clones: 3, wave: 1, waveKills: 0,
  wavePending: false, waveDelay: 0, checkpoint: null,
  bossAttempt: 0, bossDead: false, run: 1, metaKills: 0,
  clonePending: false, runEndPending: false, bossRetryPending: false
};
RESPAWN.spawns = [];
for (var _si = 0; _si < enemies.length; _si++) {
  var _e0 = enemies[_si];
  RESPAWN.spawns.push({ x: _e0.pos.x, y: _e0.pos.y, z: _e0.pos.z, yaw: _e0.yaw });
}
RESPAWN.spawn = { x: heroPos.x, y: heroPos.y, z: heroPos.z, yaw: heroYaw };

/* --- A. 视频式碎裂板片：从被击中的部件真实三角面拆下来，不是通用方块 --- */
Actor.prototype.spawnVideoPlates = function (n) {
  var parts = this.shellParts.slice();
  if (!parts.length) for (var zi = 0; zi < this.zones.length; zi++) parts.push(this.zones[zi].mesh);
  parts = dropPieceParts(parts);
  if (!parts.length) return;
  var center = this.pos.clone(); center.y += 6.4;
  for (var i = 0; i < n; i++) {
    var src = parts[Math.floor(Math.random() * parts.length)];
    if (!src || !src.geometry) continue;
    var pa = src.geometry.getAttribute('position');
    if (!pa) continue;
    var idx = src.geometry.index;
    var tris = idx ? Math.floor(idx.count / 3) : Math.floor(pa.count / 3);
    if (tris < 1) continue;
    var ti = Math.floor(Math.random() * tris), vv = [];
    src.updateWorldMatrix(true, false);
    for (var k = 0; k < 3; k++) {
      var vi = idx ? idx.getX(ti * 3 + k) : ti * 3 + k;
      var p = new T.Vector3().fromBufferAttribute(pa, vi);
      src.localToWorld(p); vv.push(p);
    }
    var c = vv[0].clone().add(vv[1]).add(vv[2]).multiplyScalar(1 / 3);
    /* V17 机甲方块：按被击中部件的真实包围盒取尺寸，沿用本体材质；
       不再生成与机体无关的异形碎片。 */
    var bb = src.geometry.boundingBox;
    if (!bb && src.geometry.computeBoundingBox) {
      try { src.geometry.computeBoundingBox(); bb = src.geometry.boundingBox; } catch (e3) {}
    }
    var sx = 0.54, sy = 0.54, sz = 0.54;
    if (bb && bb.getSize) {
      var bs = bb.getSize(new T.Vector3());
      sx = clamp(bs.x, 0.30, 1.45); sy = clamp(bs.y, 0.30, 1.45); sz = clamp(bs.z, 0.30, 1.45);
    }
    var g = new T.BoxGeometry(sx, sy, sz);
    var mat;
    try { mat = (src.material && src.material.clone) ? src.material.clone() : CMAT.pShell.clone(); }
    catch (e) { mat = new T.MeshStandardMaterial({ color: 0xf4f4f2, metalness: 0.72, roughness: 0.24 }); }
    mat.side = T.DoubleSide; mat.transparent = true; mat.opacity = 1;
    var m = new T.Mesh(g, mat);
    m.position.copy(c);
    m.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    m.frustumCulled = false; scene.add(m);
    var out = c.clone().sub(center); out.y *= 0.68;
    if (out.lengthSq() < 0.02) out.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5);
    out.normalize().multiplyScalar(1.1 + Math.random() * 2.6);
    out.y += 0.2 + Math.random() * 1.0;
    this.shards.push({ mesh: m, pos: c.clone(), vel: out, t: 0, bounce: 0, landed: false,
      restT: 0, fromBody: true, plate: true, spin: 0.24 + Math.random() * 0.72,
      angVel: new T.Vector3(rnd(-2.2, 2.2), rnd(-3.0, 3.0), rnd(-2.2, 2.2)),
      r: Math.max(sx, sy, sz) * 0.34, cols: null, hold: 0 });
  }
  /* 参考图：圆盘头与方块核心脱离主体，各自慢慢飘开 */
  var head = null;
  for (var hi = 0; hi < this.zones.length; hi++)
    if (this.zones[hi].kind === 'head' && this.zones[hi].mesh) { head = this.zones[hi].mesh; break; }
  if (head && head.geometry) {
    try {
      var hm = head.material.clone();                 /* V17 头部方块：仍取本体尺寸 */
      hm.side = T.DoubleSide; hm.transparent = true;
      var hb = head.geometry.boundingBox;
      if (!hb && head.geometry.computeBoundingBox) {
        try { head.geometry.computeBoundingBox(); hb = head.geometry.boundingBox; } catch (e4) {}
      }
      var hx = 1.2, hy = 1.0, hz = 0.9;
      if (hb && hb.getSize) {
        var hs = hb.getSize(new T.Vector3());
        hx = clamp(hs.x, 0.5, 2.4); hy = clamp(hs.y, 0.5, 2.4); hz = clamp(hs.z, 0.5, 2.4);
      }
      var hd = new T.Mesh(new T.BoxGeometry(hx, hy, hz), hm);
      var hp = head.getWorldPosition(new T.Vector3());
      hd.position.copy(hp); hd.frustumCulled = false; scene.add(hd);
      this.shards.push({ mesh: hd, pos: hp.clone(), vel: new T.Vector3(-1.9, 1.5, -0.6),
        t: 0, bounce: 0, landed: false, restT: 0, fromBody: true, plate: true,
        spin: 0.20, angVel: new T.Vector3(0.3, 0.6, 0.2),
        r: Math.max(hx, hy, hz) * 0.34, cols: null, hold: 0 });
    } catch (e2) {}
  }
  var cm = new T.Mesh(new T.BoxGeometry(1.7, 1.7, 1.7),
    new T.MeshStandardMaterial({ color: 0xf6f6f4, metalness: 0.86, roughness: 0.18,
      transparent: true, opacity: 1 }));
  var cp = this.pos.clone().add(new T.Vector3(0, 6.0, 0));
  cm.position.copy(cp); cm.frustumCulled = false; scene.add(cm);
  this.shards.push({ mesh: cm, pos: cp.clone(), vel: new T.Vector3(0.4, 1.1, 0),
    t: 0, bounce: 0, landed: false, restT: 0, fromBody: true, plate: true,
    spin: 0.16, angVel: new T.Vector3(0.2, 0.5, 0.1), r: 0.58, cols: null, hold: 0 });
};

/* 薄板物理：先悬浮旋转，之后才慢慢沉降被水吸收 */
/* V17C 碎块物理：只检测出生点附近的障碍物，避免每帧遍历整张地图 */
function v17NearCols(p) {
  var out = [];
  if (typeof allColliders === 'undefined') return out;
  for (var i = 0; i < allColliders.length; i++) {
    var c = allColliders[i];
    if (c.type !== 'cyl' && c.type !== 'sphere') continue;
    var dx = p.x - c.x, dz = p.z - c.z;
    if (dx * dx + dz * dz < 36) out.push(c);
  }
  return out;
}
function v17PushOut(p, s) {
  var cols = s.cols || (s.cols = v17NearCols(p));
  var r = s.r || 0.34;
  for (var i = 0; i < cols.length; i++) {
    var c = cols[i], dx = p.x - c.x, dz = p.z - c.z;
    var cr = (c.type === 'cyl') ? c.r : (c.r || 1);
    var rr = cr + r, d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    var d = Math.sqrt(d2) || 0.0001;
    p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr;
    s.vel.x *= 0.42; s.vel.z *= 0.42;
  }
}
function updateV11Plate(a, s, dt) {
  s.t += dt;
  var r = s.r || 0.34;
  if (!s.landed) {
    /* 不再悬浮：出生即受重力，沿真实剑刃方向甩出后自然翻滚 */
    s.vel.y -= 26 * dt;
    s.pos.addScaledVector(s.vel, dt);
    v17PushOut(s.pos, s);
    var gy = groundAt(s.pos.x, s.pos.z) + r;
    if (s.pos.y < gy) {
      s.pos.y = gy;
      if (Math.abs(s.vel.y) > 2.2 && s.bounce < 3) {
        s.vel.y *= -0.34; s.vel.x *= 0.60; s.vel.z *= 0.60; s.bounce++;
      } else {
        s.landed = true; s.restT = s.t; s.vel.set(0, 0, 0);
      }
    }
    var av = s.angVel;
    s.mesh.rotation.x += dt * (av ? av.x : s.spin * 0.7);
    s.mesh.rotation.y += dt * (av ? av.y : s.spin);
    s.mesh.rotation.z += dt * (av ? av.z : s.spin * 0.43);
  } else {
    /* 落地后只有轻微滑动，很快静止；之后水渗上来溶解，不是悬空慢飘 */
    var fr = Math.exp(-dt * 6.5);
    s.vel.x *= fr; s.vel.z *= fr;
    if (Math.abs(s.vel.x) > 0.02 || Math.abs(s.vel.z) > 0.02) {
      s.pos.x += s.vel.x * dt; s.pos.z += s.vel.z * dt;
      v17PushOut(s.pos, s);
    }
    s.pos.y = groundAt(s.pos.x, s.pos.z) + r;
    var k = clamp((s.t - s.restT - 1.8) / 4.6, 0, 1);
    s.pos.y -= k * 0.28;
    if (s.mesh.material && s.mesh.material.opacity !== undefined) {
      s.mesh.material.transparent = true;
      s.mesh.material.opacity = 1 - k;
    }
    s.mesh.rotation.y += dt * 0.18 * (1 - k);
  }
  s.mesh.position.copy(s.pos);
  return s.t < 7.2;
}
/* --- C. 通用躯体复原（不凭空满血：从储备壳/存档点重建） --- */
RESPAWN.rebuildActor = function (a, spawnIdx) {
  a.clearShards(); a.clearCracks();
  a.shell.visible = true; a.crackRoot.visible = true;
  a.coreGroup.visible = false; a.coreGroup.scale.setScalar(1);
  a.coreGroup.position.set(0, 4.2, 0);
  a.life = 100; a.coreHp = 3; a.state = 'shell'; a.tState = 0; a.coreHits = 0;  // V12_7
  a.block.active = false; a.block.want = false; a.blockMix = 0;
  a.blockEnergy = 1; a.blockLock = 0;
  a.move = null; a.combo = null; a.active = null;
  a.stagger = 0; a.cooldown = 0.6; a.slow = 0;
  a.impulse = 0; a.knock.set(0, 0, 0);
  a.root.rotation.z = 0; a.root.scale.setScalar(1); a.root.visible = true;
  a.permaDead = false; a.cloning = false; a.seekTarget = null; a.defeatStyle = null;
  a.dismember = {}; a.dismemberArmor = false;
  a.water.on = false; a.water.group.visible = false; a.water.fadeStart = undefined;
  a.ai.last.length = 0; a.ai.phase = 0; a.ai.t = 1.0;
  for (var z = 0; z < a.zones.length; z++) {
    a.zones[z].mesh.visible = true; a.zones[z].chopped = false; a.zones[z].hits = 0;
  }
  for (var w = 0; w < a.weapons.length; w++) {
    var ww = a.weapons[w];
    ww.state = 'stowed'; ww.trans = 0; ww.flyT = 0; ww.hitCount = 0; ww.group.visible = false;
  }
  a.held.length = 0;
  if (spawnIdx !== undefined && RESPAWN.spawns[spawnIdx]) {
    var sp = RESPAWN.spawns[spawnIdx];
    a.pos.set(sp.x, sp.y, sp.z); a.yaw = sp.yaw; a.root.position.copy(a.pos);
  }
  a.selectWepSet(0);
  return a;
};
RESPAWN.setHero = function (x, y, z, yaw) {
  heroPos.set(x, y, z); heroYaw = yaw;
  heroGroup.position.copy(heroPos); heroGroup.rotation.y = heroYaw;
  heroKnock.set(0, 0, 0); jumpOff = 0; jumpV = 0;
};
RESPAWN.makeMob = function (specIdx) {
  if (V28.duelMode && !V28.testMobs) return null;   /* 首领战不刷测试小怪 */
  var B = MOB_SPEC[specIdx];
  var ang = Math.random() * Math.PI * 2, rr = 24 + Math.random() * 12;
  var x = heroPos.x + Math.cos(ang) * rr, z = heroPos.z + Math.sin(ang) * rr;
  var m = new Actor({
    name: B.name + '·' + RESPAWN.wave, side: 'enemy', mobShape: B.mobShape, spec: B,
    x: x, z: z, yaw: Math.atan2(heroPos.x - x, heroPos.z - z),
    atkMin: B.atkMin, atkMax: B.atkMax, glow: B.glow, coreColor: B.coreColor, weps: B.weps
  });
  m.pos.y = groundAt(x, z) + 0.35; m.root.position.copy(m.pos);
  m.other = player; m.selectWepSet(0);
  enemies.push(m);
  if (typeof capMobs === 'function') capMobs();   // V14A 屏幕最多4只
  return m;
};

/* 玩家核心被毁：有克隆→消耗一台、意识转移到待机壳；无克隆→本局终结重开 */
RESPAWN.onPlayerDown = function (a) {
  var inBoss = (typeof ARENA !== 'undefined' && ARENA.active && !RESPAWN.bossDead);
  var dest = inBoss && RESPAWN.checkpoint ? RESPAWN.checkpoint
           : { x: a.pos.x, y: a.pos.y, z: a.pos.z, yaw: a.yaw };
  a.cloning = true; a.state = 'clone'; a.tState = 0; a.seekTarget = null;
  a.deathWall = 0;
  var pod = new T.Mesh(heroDiamond(1.45, 2.1, 1.15), CMAT.pShell.clone());
  pod.material.transparent = true; pod.material.opacity = 0.52;
  pod.material.color && pod.material.color.setHex && pod.material.color.setHex(0xbfe8ff);  // V15B 水聚冷色
  pod.position.set(dest.x, dest.y + 5.2, dest.z);
  pod.scale.setScalar(0.25); pod.frustumCulled = false; scene.add(pod);
  a.clonePod = pod; a.cloneDest = dest;
  /* V14D 银白光流柱包裹备份机体：光从地面升起，机体在光里显现 */
  var beam = new T.Mesh(new T.CylinderGeometry(1.0, 1.6, 12, 12, 1, true),
    new T.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.42,  /* V15B 水雾柱 */
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  beam.position.set(dest.x, dest.y + 5.5, dest.z); beam.frustumCulled = false; scene.add(beam);
  a.cloneBeam = beam;
  if (inBoss) {
    RESPAWN.bossRetryPending = true;
    if (RESPAWN.clones > 0) RESPAWN.clones--;
    else RESPAWN.runEndPending = true;
    logEvent('核心被毁：水雾聚拢残骸、长剑归位，于战前安全区重构新机体', 'hi');  // V15 水聚重构
  } else if (RESPAWN.clones > 0) {
    RESPAWN.clones--;
    logEvent('核心被毁：水流卷起碎片拼回机体（备用机体 -1），原地继续战斗', 'hi');  // V15
  } else {
    RESPAWN.runEndPending = true;
    logEvent('备用克隆体已用尽：本局终结，保留击杀印记从初始机体重开', 'hi');
  }
};
RESPAWN.finishClone = function (a) {
  if (a.clonePod) {
    scene.remove(a.clonePod);
    if (a.clonePod.geometry) a.clonePod.geometry.dispose();
    if (a.clonePod.material && a.clonePod.material.dispose) a.clonePod.material.dispose();
    a.clonePod = null;
  }
  if (a.cloneBeam) { scene.remove(a.cloneBeam);
    if (a.cloneBeam.geometry) a.cloneBeam.geometry.dispose();
    if (a.cloneBeam.material && a.cloneBeam.material.dispose) a.cloneBeam.material.dispose();
    a.cloneBeam = null; }
  var d = a.cloneDest || RESPAWN.spawn;
  RESPAWN.rebuildActor(a);
  RESPAWN.setHero(d.x, d.y, d.z, d.yaw || 0);
  a.pos.copy(heroPos); a.root.position.copy(heroPos);
  a.cloning = false;
  IMPACT.burst('ring', a.coreWorld ? a.coreWorld() : a.pos, 0.8, 0xdff3ff);
  logEvent('新机体展开：裂痕清零、核心完好，进度保留', 'cy');
  if (RESPAWN.bossRetryPending) { RESPAWN.bossRetryPending = false; RESPAWN.retryBoss(); }
  if (RESPAWN.runEndPending) { RESPAWN.runEndPending = false; RESPAWN.restartRun(); }
  renderStatus();
};
RESPAWN.retryBoss = function () {
  RESPAWN.bossAttempt++;
  RESPAWN.rebuildActor(enemies[0], 0);
  ARENA.active = false;
  if (ARENA.ring) ARENA.ring.material.opacity = 0;
  lockOverride = 0; lockTarget();
  logEvent('回到首领战前存档点：人马座以初始状态重开第 ' + RESPAWN.bossAttempt +
           ' 次挑战（不变强也不变弱）', 'hi');
};
RESPAWN.restartRun = function () {
  RESPAWN.run++;
  RESPAWN.clones = RESPAWN.maxClones;
  RESPAWN.wave = 1; RESPAWN.waveKills = 0;
  RESPAWN.wavePending = false; RESPAWN.waveDelay = 0;
  RESPAWN.setHero(RESPAWN.spawn.x, RESPAWN.spawn.y, RESPAWN.spawn.z, RESPAWN.spawn.yaw);
  RESPAWN.rebuildActor(enemies[0], 0);
  for (var k = 0; k < MOB_SPEC.length; k++) RESPAWN.makeMob(k);
  logEvent('第 ' + RESPAWN.run + ' 局开始：永久击杀印记 ' + RESPAWN.metaKills +
           ' 点保留（攻击略增），从初始机体重新出发', 'hi');
};
RESPAWN.onBossDown = function (a) {
  if (typeof sealBossArena === 'function') sealBossArena();  // V15C 场地永久锁定
  RESPAWN.bossDead = true;
  RESPAWN.checkpoint = null;
  ARENA.active = false;
  if (ARENA.ring) ARENA.ring.material.opacity = 0;
  logEvent(a.name + ' 核心被摧毁：BOSS 永久死亡、不再复活，关卡推进', 'hi');
};

/* shatter 之后分流三类死亡；保留原有碎裂演出，只换掉“死后怎么办” */
/* 死亡状态机分流：小怪/BOSS 永不重组；玩家走克隆转移；其余保留旧事件链 */
/* 波次刷新：当前波清空 -> 旧怪永久消失 -> 新怪出场；已杀的绝不再站起来 */
/* 永久击杀印记只给下一局玩家一点点攻击加成，不改 BOSS 强度 */
